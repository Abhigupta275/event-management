import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import request from 'supertest';
import { app } from '../src/app';
import { closePool, getPool } from '../src/db';
import { applySchema, DEMO_PASSWORD, resetAndSeedUsers } from '../src/seed';

function assertTestDatabase(): void {
  const url = process.env.DATABASE_URL ?? '';
  if (!url.includes('event_management_test')) {
    throw new Error(`Refusing to run tests against ${url || 'an unset database'}`);
  }
}

assertTestDatabase();

const futureEvent = {
  title: 'Test Event',
  description: 'A test event description.',
  startsAtLocal: '2027-06-15T18:00',
  timezone: 'America/New_York',
  location: 'Test Hall',
  capacity: 2,
  status: 'published' as const,
};

async function login(email: string) {
  const response = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });
  assert.equal(response.status, 200);
  return response.body as { token: string; user: { id: string; role: string } };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function createEvent(token: string, overrides: Record<string, unknown> = {}) {
  const response = await request(app)
    .post('/api/events')
    .set(auth(token))
    .send({ ...futureEvent, ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.event as {
    id: string;
    startsAt: string;
    startsAtLocal: string;
    capacity: number;
    activeRegistrations: number;
    placesRemaining: number;
    status: string;
    title: string;
  };
}

before(async () => {
  assertTestDatabase();
  await applySchema(getPool());
  await resetAndSeedUsers(getPool());
});

after(async () => {
  await closePool();
});

test('stores the start instant for the event time zone', async () => {
  const alex = await login('alex@example.com');
  const summer = await createEvent(alex.token, {
    title: 'Summer',
    startsAtLocal: '2026-07-15T12:00',
    timezone: 'America/New_York',
  });
  assert.equal(summer.startsAt, '2026-07-15T16:00:00.000Z');
  assert.equal(summer.startsAtLocal, '2026-07-15T12:00');

  const winter = await createEvent(alex.token, {
    title: 'Winter',
    startsAtLocal: '2026-01-15T00:00',
    timezone: 'America/New_York',
  });
  assert.equal(winter.startsAt, '2026-01-15T05:00:00.000Z');
  assert.equal(winter.startsAtLocal, '2026-01-15T00:00');

  const invalid = await request(app).post('/api/events').set(auth(alex.token)).send({
    ...futureEvent,
    timezone: 'Not/AZone',
  });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error, /time zone/i);
});

test('rejects missing required fields and a non-positive capacity', async () => {
  const alex = await login('alex@example.com');
  const missing = await request(app)
    .post('/api/events')
    .set(auth(alex.token))
    .send({ ...futureEvent, title: '   ', location: '' });
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /Title is required/);
  assert.match(missing.body.error, /Location is required/);

  const capacity = await request(app)
    .post('/api/events')
    .set(auth(alex.token))
    .send({ ...futureEvent, capacity: 0 });
  assert.equal(capacity.status, 400);
  assert.match(capacity.body.error, /positive/i);
});

test('lists only published upcoming events and their remaining places', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const upcoming = await createEvent(alex.token, { title: 'Upcoming Public', capacity: 3 });
  await createEvent(alex.token, { title: 'Still a draft', status: 'draft' });
  await createEvent(alex.token, { title: 'Called off', status: 'canceled' });
  await createEvent(alex.token, {
    title: 'Already started',
    startsAtLocal: '2024-01-15T12:00',
    status: 'published',
  });

  const registered = await request(app).post(`/api/events/${upcoming.id}/registrations`).set(auth(casey.token));
  assert.equal(registered.status, 201);

  const listing = await request(app).get('/api/events');
  assert.equal(listing.status, 200);
  const titles = listing.body.events.map((event: { title: string }) => event.title);
  assert.equal(titles.includes('Upcoming Public'), true);
  assert.equal(titles.includes('Still a draft'), false);
  assert.equal(titles.includes('Called off'), false);
  assert.equal(titles.includes('Already started'), false);
  const listed = listing.body.events.find((event: { title: string }) => event.title === 'Upcoming Public');
  assert.equal(listed.placesRemaining, 2);
  assert.equal(listed.activeRegistrations, 1);

  const hidden = await request(app).get(`/api/events/${(await createEvent(alex.token, { title: 'Hidden draft', status: 'draft' })).id}`);
  assert.equal(hidden.status, 404);
});

test('prevents a second active registration for the same attendee', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const event = await createEvent(alex.token, { title: 'No doubles', capacity: 5 });

  const first = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(first.status, 201);

  const second = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(second.status, 409);
  assert.match(second.body.error, /already have an active registration/i);

  const detail = await request(app).get(`/api/events/${event.id}`).set(auth(casey.token));
  assert.equal(detail.body.event.activeRegistrations, 1);
  assert.equal(detail.body.myRegistration.status, 'active');
});

test('does not register more people than the event capacity', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const dana = await login('dana@example.com');
  const event = await createEvent(alex.token, { title: 'Tiny room', capacity: 1 });

  const first = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(first.status, 201);
  const second = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(dana.token));
  assert.equal(second.status, 409);
  assert.match(second.body.error, /full/i);

  const detail = await request(app).get(`/api/events/${event.id}`);
  assert.equal(detail.body.event.activeRegistrations, 1);
  assert.equal(detail.body.event.placesRemaining, 0);
  assert.equal(detail.body.event.registrationState, 'full');
});

test('releases a place when a registration is canceled', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const dana = await login('dana@example.com');
  const event = await createEvent(alex.token, { title: 'One seat', capacity: 1 });

  const first = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(first.status, 201);
  const blocked = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(dana.token));
  assert.equal(blocked.status, 409);

  const canceled = await request(app).delete(`/api/registrations/${first.body.registration.id}`).set(auth(casey.token));
  assert.equal(canceled.status, 200);
  assert.match(canceled.body.message, /released/i);

  const afterCancel = await request(app).get(`/api/events/${event.id}`);
  assert.equal(afterCancel.body.event.placesRemaining, 1);

  const taken = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(dana.token));
  assert.equal(taken.status, 201);

  const again = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(again.status, 409);

  const danaCancels = await request(app).delete(`/api/registrations/${taken.body.registration.id}`).set(auth(dana.token));
  assert.equal(danaCancels.status, 200);
  const caseyReturns = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(caseyReturns.status, 201);
});

test('gives the last place to only one of two simultaneous registrations', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const dana = await login('dana@example.com');
  const event = await createEvent(alex.token, { title: 'Last place', capacity: 1 });

  const [left, right] = await Promise.all([
    request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token)),
    request(app).post(`/api/events/${event.id}/registrations`).set(auth(dana.token)),
  ]);

  const statuses = [left.status, right.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);
  const failure = left.status === 409 ? left : right;
  assert.match(failure.body.error, /full|already/i);

  const detail = await request(app).get(`/api/events/${event.id}`);
  assert.equal(detail.body.event.activeRegistrations, 1);
  assert.equal(detail.body.event.placesRemaining, 0);
});

test('rejects registration when the event is draft, canceled, or already started', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const draft = await createEvent(alex.token, { title: 'Draft only', status: 'draft' });
  const canceled = await createEvent(alex.token, { title: 'Canceled show', status: 'canceled' });
  const started = await createEvent(alex.token, {
    title: 'Past show',
    startsAtLocal: '2024-05-01T09:00',
    status: 'published',
  });

  const draftResponse = await request(app).post(`/api/events/${draft.id}/registrations`).set(auth(casey.token));
  const canceledResponse = await request(app).post(`/api/events/${canceled.id}/registrations`).set(auth(casey.token));
  const startedResponse = await request(app).post(`/api/events/${started.id}/registrations`).set(auth(casey.token));

  assert.equal(draftResponse.status, 409);
  assert.match(draftResponse.body.error, /not open/i);
  assert.equal(canceledResponse.status, 409);
  assert.match(canceledResponse.body.error, /canceled/i);
  assert.equal(startedResponse.status, 409);
  assert.match(startedResponse.body.error, /started/i);
});

test('enforces organizer ownership for edits and attendee lists', async () => {
  const alex = await login('alex@example.com');
  const blake = await login('blake@example.com');
  const casey = await login('casey@example.com');
  const event = await createEvent(alex.token, { title: 'Alex owns this', capacity: 4 });
  const registered = await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token));
  assert.equal(registered.status, 201);

  const edited = await request(app)
    .patch(`/api/events/${event.id}`)
    .set(auth(blake.token))
    .send({ ...futureEvent, title: 'Blake takes over', capacity: 4 });
  assert.equal(edited.status, 403);
  assert.match(edited.body.error, /your own events/i);

  const unchanged = await request(app).get(`/api/events/${event.id}`).set(auth(alex.token));
  assert.equal(unchanged.body.event.title, 'Alex owns this');

  const stolenList = await request(app).get(`/api/events/${event.id}/attendees`).set(auth(blake.token));
  assert.equal(stolenList.status, 403);

  const attendeeList = await request(app).get(`/api/events/${event.id}/attendees`).set(auth(casey.token));
  assert.equal(attendeeList.status, 403);

  const ownerList = await request(app).get(`/api/events/${event.id}/attendees`).set(auth(alex.token));
  assert.equal(ownerList.status, 200);
  assert.equal(ownerList.body.attendees.length, 1);
  assert.equal(ownerList.body.attendees[0].name, 'Casey Nguyen');
  assert.equal(ownerList.body.attendees[0].email, 'casey@example.com');
  assert.equal(typeof ownerList.body.attendees[0].registeredAt, 'string');

  const otherAttendee = await request(app)
    .delete(`/api/registrations/${registered.body.registration.id}`)
    .set(auth((await login('dana@example.com')).token));
  assert.equal(otherAttendee.status, 403);

  const draft = await createEvent(alex.token, { title: 'Private draft', status: 'draft' });
  const hiddenFromBlake = await request(app).get(`/api/events/${draft.id}`).set(auth(blake.token));
  assert.equal(hiddenFromBlake.status, 404);
  const visibleToAlex = await request(app).get(`/api/events/${draft.id}`).set(auth(alex.token));
  assert.equal(visibleToAlex.status, 200);
  assert.equal(visibleToAlex.body.event.status, 'draft');
});

test('rejects a capacity below the number of active registrations', async () => {
  const alex = await login('alex@example.com');
  const casey = await login('casey@example.com');
  const dana = await login('dana@example.com');
  const event = await createEvent(alex.token, { title: 'Capacity lock', capacity: 2 });
  assert.equal((await request(app).post(`/api/events/${event.id}/registrations`).set(auth(casey.token))).status, 201);
  assert.equal((await request(app).post(`/api/events/${event.id}/registrations`).set(auth(dana.token))).status, 201);

  const tooSmall = await request(app)
    .patch(`/api/events/${event.id}`)
    .set(auth(alex.token))
    .send({ ...futureEvent, title: 'Capacity lock', capacity: 1 });
  assert.equal(tooSmall.status, 409);
  assert.match(tooSmall.body.error, /cannot be lower than the number of active registrations \(2\)/i);

  const sameSize = await request(app)
    .patch(`/api/events/${event.id}`)
    .set(auth(alex.token))
    .send({ ...futureEvent, title: 'Capacity lock', capacity: 2, location: 'Updated Hall' });
  assert.equal(sameSize.status, 200);
  assert.equal(sameSize.body.event.location, 'Updated Hall');

  const mine = await request(app).get('/api/registrations/mine').set(auth(casey.token));
  const registration = mine.body.registrations.find((item: { event: { id: string } }) => item.event.id === event.id);
  assert.equal((await request(app).delete(`/api/registrations/${registration.id}`).set(auth(casey.token))).status, 200);

  const reduced = await request(app)
    .patch(`/api/events/${event.id}`)
    .set(auth(alex.token))
    .send({ ...futureEvent, title: 'Capacity lock', capacity: 1, location: 'Updated Hall' });
  assert.equal(reduced.status, 200);
  assert.equal(reduced.body.event.capacity, 1);
  assert.equal(reduced.body.event.activeRegistrations, 1);
  assert.equal(reduced.body.event.placesRemaining, 0);
});
