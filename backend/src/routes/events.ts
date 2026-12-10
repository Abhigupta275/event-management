import type { Request, Response } from 'express';
import { Router } from 'express';
import type { PoolClient } from 'pg';
import { optionalAuth, requireAuth, requireRole } from '../auth';
import { withTransaction } from '../db';
import {
  assertCanViewEvent,
  assertOwner,
  getEvent,
  getMyRegistration,
  listActiveAttendees,
  listOrganizerEvents,
  listPublishedUpcoming,
  toEventDto,
} from '../events';
import { asyncHandler, HttpError } from '../http';
import { TimeInputError, wallTimeToUtc } from '../time';
import { eventInputSchema, parseBody, requireUuid } from '../validation';

export const eventsRouter = Router();

function startsAtFromInput(input: { startsAtLocal: string; timezone: string }): Date {
  try {
    return wallTimeToUtc(input.startsAtLocal, input.timezone);
  } catch (error) {
    if (error instanceof TimeInputError) {
      throw new HttpError(400, error.message);
    }
    throw error;
  }
}

eventsRouter.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const events = await listPublishedUpcoming();
    res.json({ events: events.map(toEventDto) });
  }),
);

eventsRouter.get(
  '/mine',
  asyncHandler(requireAuth),
  requireRole('organizer'),
  asyncHandler(async (req: Request, res: Response) => {
    const events = await listOrganizerEvents(req.user!.id);
    res.json({ events: events.map(toEventDto) });
  }),
);

eventsRouter.post(
  '/',
  asyncHandler(requireAuth),
  requireRole('organizer'),
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseBody(eventInputSchema, req.body);
    const startsAt = startsAtFromInput(input);
    const event = await withTransaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO events (organizer_id, title, description, starts_at, timezone, location, capacity, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [req.user!.id, input.title, input.description, startsAt, input.timezone, input.location, input.capacity, input.status],
      );
      return getEvent(inserted.rows[0].id, client);
    });
    res.status(201).json({ event: toEventDto(event!) });
  }),
);

eventsRouter.get(
  '/:id',
  asyncHandler(optionalAuth),
  asyncHandler(async (req: Request, res: Response) => {
    const id = requireUuid(req.params.id, 'Event not found.');
    const event = assertCanViewEvent(await getEvent(id), req.user?.id);
    const myRegistration = req.user?.role === 'attendee' ? await getMyRegistration(event.id, req.user.id) : null;
    res.json({ event: toEventDto(event), myRegistration });
  }),
);

eventsRouter.patch(
  '/:id',
  asyncHandler(requireAuth),
  requireRole('organizer'),
  asyncHandler(async (req: Request, res: Response) => {
    const id = requireUuid(req.params.id, 'Event not found.');
    const input = parseBody(eventInputSchema, req.body);
    const startsAt = startsAtFromInput(input);
    const event = await withTransaction(async (client) => {
      const locked = await client.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [id]);
      if (locked.rowCount === 0) {
        throw new HttpError(404, 'Event not found.');
      }
      assertOwner(await getEvent(id, client), req.user!.id);
      const activeResult = await client.query<{ active: number }>(
        `SELECT COUNT(*)::int AS active FROM registrations WHERE event_id = $1 AND status = 'active'`,
        [id],
      );
      const active = Number(activeResult.rows[0].active);
      if (input.capacity < active) {
        throw new HttpError(
          409,
          `Capacity cannot be lower than the number of active registrations (${active}).`,
        );
      }
      await client.query(
        `UPDATE events
         SET title = $2, description = $3, starts_at = $4, timezone = $5, location = $6,
             capacity = $7, status = $8, updated_at = now()
         WHERE id = $1`,
        [id, input.title, input.description, startsAt, input.timezone, input.location, input.capacity, input.status],
      );
      return getEvent(id, client);
    });
    res.json({ event: toEventDto(event!) });
  }),
);

eventsRouter.get(
  '/:id/attendees',
  asyncHandler(requireAuth),
  requireRole('organizer'),
  asyncHandler(async (req: Request, res: Response) => {
    const id = requireUuid(req.params.id, 'Event not found.');
    assertOwner(await getEvent(id), req.user!.id);
    const attendees = await listActiveAttendees(id);
    res.json({
      attendees: attendees.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        registeredAt: new Date(row.registered_at).toISOString(),
      })),
    });
  }),
);

eventsRouter.post(
  '/:id/registrations',
  asyncHandler(requireAuth),
  requireRole('attendee'),
  asyncHandler(async (req: Request, res: Response) => {
    const eventId = requireUuid(req.params.id, 'Event not found.');
    const attendeeId = req.user!.id;
    try {
      const registration = await withTransaction((client) => registerInTransaction(client, eventId, attendeeId));
      const event = await getEvent(eventId);
      res.status(201).json({
        message: 'You are registered.',
        registration,
        event: event ? toEventDto(event) : null,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, 'You already have an active registration for this event.');
      }
      throw error;
    }
  }),
);

async function registerInTransaction(client: PoolClient, eventId: string, attendeeId: string) {
  // Lock the event so simultaneous requests for the last place are applied one at a time.
  const locked = await client.query<{
    capacity: number;
    status: 'draft' | 'published' | 'canceled';
    started: boolean;
  }>(
    `SELECT capacity, status, (starts_at <= now()) AS started
     FROM events
     WHERE id = $1
     FOR UPDATE`,
    [eventId],
  );
  if (locked.rowCount === 0) {
    throw new HttpError(404, 'Event not found.');
  }
  const event = locked.rows[0];
  if (event.status === 'draft') {
    throw new HttpError(409, 'This event is not open for registration.');
  }
  if (event.status === 'canceled') {
    throw new HttpError(409, 'This event is canceled.');
  }
  if (event.started) {
    throw new HttpError(409, 'This event has already started.');
  }

  const countResult = await client.query<{ active: number }>(
    `SELECT COUNT(*)::int AS active FROM registrations WHERE event_id = $1 AND status = 'active'`,
    [eventId],
  );
  if (Number(countResult.rows[0].active) >= event.capacity) {
    throw new HttpError(409, 'This event is full.');
  }

  const existing = await client.query(
    `SELECT id FROM registrations WHERE event_id = $1 AND attendee_id = $2 AND status = 'active'`,
    [eventId, attendeeId],
  );
  if ((existing.rowCount ?? 0) > 0) {
    throw new HttpError(409, 'You already have an active registration for this event.');
  }

  const inserted = await client.query<{ id: string; status: 'active'; registered_at: Date }>(
    `INSERT INTO registrations (event_id, attendee_id, status)
     VALUES ($1, $2, 'active')
     RETURNING id, status, registered_at`,
    [eventId, attendeeId],
  );
  const row = inserted.rows[0];
  return {
    id: row.id,
    eventId,
    status: row.status,
    registeredAt: new Date(row.registered_at).toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}
