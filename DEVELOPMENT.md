# How this project was created

This is the build guide for the Event Management app. It follows the order the code was written, names the file each step produced, and records the change made after the first pass. Setup commands and demo accounts stay in [README.md](README.md).

The first draft of the routes, schema, and pages was generated with an AI coding assistant from a written spec. The sections below are the review of that draft: what was kept, why it is shaped this way, and what was changed in the source so the app does not depend on a query-per-row loop.

## What the app has to do

| Role | Behavior |
| --- | --- |
| Visitor | Sees only published events that have not started, and can open an event page |
| Attendee | Registers, cancels, and sees "My registrations" |
| Organizer | Creates and edits events, and sees the attendee list for events they own |

Rules that must hold even if two requests arrive together:

- One person can have only one **active** registration for an event. After a cancel, they may register again.
- A registration is refused when the event is a draft, canceled, already started, or full.
- An organizer cannot set capacity below the number of active registrations.
- Only the owning organizer can edit an event or read its attendee list. Other people get 404 for a draft, so unpublished events are not revealed.

## Stack

| Layer | Choice | Why this and not something larger |
| --- | --- | --- |
| Frontend | Next.js 15 App Router, React 19, TypeScript | Pages map to files. Data is loaded in the browser with `fetch`. |
| API | Express 4, TypeScript, `tsx` | No compile step. Each route file is the whole handler. |
| Database | PostgreSQL through `pg` | The last-seat rule needs `SELECT … FOR UPDATE` and a partial unique index. An ORM would hide both. |
| Validation | Zod | One schema per request body. |
| Auth | bcrypt + JWT | Local demo only. The README lists what production would change. |
| Tests | `node --test` via `test.sh`, plus supertest | Hits `event_management_test` only. |

## Step 1. Schema

File: [backend/sql/schema.sql](backend/sql/schema.sql)

Write the tables before any route. Invalid states should fail in Postgres, not only in JavaScript.

- `users.role` is `organizer` or `attendee`. Email is unique.
- `events.starts_at` is `TIMESTAMPTZ`. `timezone` stores the IANA zone the organizer typed, so the form can show the same wall time later. `capacity` must be greater than 0. `status` is `draft`, `published`, or `canceled`.
- `registrations.status` is `active` or `canceled`. A `CHECK` requires `canceled_at` to be null when active and set when canceled.

Two indexes:

1. `UNIQUE (event_id, attendee_id) WHERE status = 'active'` — one active seat per person, and a new row is allowed after cancel.
2. `events (starts_at) WHERE status = 'published'` — the public list.

## Step 2. Process, config, and the database helper

| File | Job |
| --- | --- |
| [backend/src/config.ts](backend/src/config.ts) | Reads `.env`. The process exits if `DATABASE_URL`, `JWT_SECRET`, or `CORS_ORIGIN` is missing. |
| [backend/src/db.ts](backend/src/db.ts) | One `pg` pool. `query()` for single statements. `withTransaction()` begins, commits, and rolls back. |
| [backend/src/http.ts](backend/src/http.ts) | `HttpError` carries the status code. `asyncHandler` forwards rejected promises to Express. |
| [backend/src/index.ts](backend/src/index.ts) | Calls `app.listen`. |
| [backend/src/app.ts](backend/src/app.ts) | CORS, JSON body, routers, 404, and one error middleware. `HttpError` becomes `{ error }`. Bad JSON becomes 400. Anything else becomes 500 and is logged. |

`GET /api/health` returns `{ ok: true }`.

## Step 3. Auth and demo data

| File | Job |
| --- | --- |
| [backend/src/auth.ts](backend/src/auth.ts) | `login` checks bcrypt. Unknown emails are compared against a dummy hash so timing does not reveal which addresses exist. The JWT lasts 12 hours. `requireAuth`, `optionalAuth`, and `requireRole` read `Authorization: Bearer`. |
| [backend/src/routes/auth.ts](backend/src/routes/auth.ts) | `POST /api/auth/login` and `GET /api/auth/me`. |
| [backend/src/seed.ts](backend/src/seed.ts) | Four demo users, password `password123`, plus one published event and one draft for Alex when Alex has no events yet. |
| [backend/src/setup.ts](backend/src/setup.ts) | `npm run db:setup` creates `event_management` and `event_management_test`, applies the schema, and seeds. |

There is no public signup. Accounts come from the seed.

## Step 4. Time zones

File: [backend/src/time.ts](backend/src/time.ts)

The organizer sends a local date-time (`startsAtLocal`) and an IANA zone. `wallTimeToUtc` turns that into a UTC `Date` with `Intl.DateTimeFormat`. If the local time does not exist (the hour a DST change skips), it throws `TimeInputError`, and the route returns 400. `formatWall` turns the stored instant back into the same local string so the edit form round-trips.

The API returns both `startsAt` (UTC ISO) and `startsAtLocal`.

## Step 5. Events

| File | Job |
| --- | --- |
| [backend/src/validation.ts](backend/src/validation.ts) | Zod schema for an event body. `requireUuid` turns a bad id into 404 instead of a database error. |
| [backend/src/events.ts](backend/src/events.ts) | SQL, row mapping, `registrationState()`, and the JSON shape `toEventDto()`. |
| [backend/src/routes/events.ts](backend/src/routes/events.ts) | List, detail, create, update, attendees, and register. |

`registrationState()` returns `open`, `full`, `started`, `draft`, or `canceled`. The frontend displays that value. It does not recompute the rule. The server still checks the same conditions when someone actually registers.

`assertCanViewEvent` returns 404 for a draft or canceled event unless the viewer is the organizer. `assertOwner` returns 403 when another organizer tries to manage the event.

Create and update both run inside `withTransaction`. Update locks the event row, counts active registrations, and refuses a capacity lower than that count.

## Step 6. Registration, including the last seat

Register is `POST /api/events/:id/registrations` in [backend/src/routes/events.ts](backend/src/routes/events.ts), function `registerInTransaction`:

1. `SELECT … FOR UPDATE` locks the event row.
2. Reject draft, canceled, or already started.
3. Count active registrations. Reject when the count is at capacity.
4. Reject if this attendee already has an active row.
5. Insert.

The row lock makes two requests for the last seat run one after the other, so only one insert succeeds. If both slip past the count check, Postgres error `23505` from the partial unique index is returned as 409.

Cancel is `DELETE /api/registrations/:id` in [backend/src/routes/registrations.ts](backend/src/routes/registrations.ts). It locks the registration row, checks the attendee owns it, and sets `status = 'canceled'` and `canceled_at = now()`. That frees the seat. A later registration inserts a new row; the old canceled row stays.

## Step 7. "My registrations" in one query

The first generated version of `GET /api/registrations/mine` loaded registration rows, then called `getEvent` once per row. That is one extra query per registration.

That loop is gone. [listAttendeeRegistrations](backend/src/events.ts) joins `registrations` to `events` and counts active seats with a subquery, still in a single round trip. The JSON shape is unchanged: `{ registrations: [{ id, status, registeredAt, canceledAt, event }] }`. The attendee page did not need a change.

## Step 8. Tests

File: [backend/tests/requirements.test.ts](backend/tests/requirements.test.ts)

[backend/test.sh](backend/test.sh) refuses to start unless `TEST_DATABASE_URL` names a database called `event_management_test`.

```bash
cd backend
npm run db:setup
npm test
```

Covered cases: time-zone storage, validation, the public list, a second active registration, capacity, a seat released on cancel, two requests at once for a capacity of 1, draft / canceled / already started events, organizer ownership, and the capacity floor.

## Step 9. Frontend

| File | Job |
| --- | --- |
| [frontend/src/lib/api.ts](frontend/src/lib/api.ts) | `fetch` wrapper. Attaches the token from `localStorage`. Throws `ApiError` with the server message. |
| [frontend/src/lib/auth.tsx](frontend/src/lib/auth.tsx) | `AuthProvider` and `useAuth()`. On load, calls `/api/auth/me` to restore the session. |
| [frontend/src/lib/types.ts](frontend/src/lib/types.ts) | Types that match the API JSON. |
| [frontend/src/lib/format.ts](frontend/src/lib/format.ts) | Date labels and the short text for each `registrationState`. |
| [frontend/src/components/Nav.tsx](frontend/src/components/Nav.tsx) | Links change with the signed-in role. |
| [frontend/src/components/EventForm.tsx](frontend/src/components/EventForm.tsx) | Shared by create and edit. |
| [frontend/src/components/Status.tsx](frontend/src/components/Status.tsx) | Status badge and notice. |
| [frontend/src/app/page.tsx](frontend/src/app/page.tsx) | Public upcoming list. |
| [frontend/src/app/events/[id]/page.tsx](frontend/src/app/events/[id]/page.tsx) | Detail, register, cancel. |
| [frontend/src/app/login/page.tsx](frontend/src/app/login/page.tsx) | Sign-in. Buttons fill the demo accounts. |
| [frontend/src/app/attendee/page.tsx](frontend/src/app/attendee/page.tsx) | My registrations. |
| [frontend/src/app/organizer/page.tsx](frontend/src/app/organizer/page.tsx) | The organizer's events. |
| [frontend/src/app/organizer/events/new/page.tsx](frontend/src/app/organizer/events/new/page.tsx) | Create. |
| [frontend/src/app/organizer/events/[id]/page.tsx](frontend/src/app/organizer/events/[id]/page.tsx) | Edit and attendee list. |

Pages are client components. They load in `useEffect` and render loading, empty, and error states. The token stays in `localStorage` under `event_management_token`.

## What the generated draft got wrong, and what changed

The assistant's first pass was usable, and the tests already described the business rules. Review changed one behavior in the code:

- **Attendee history no longer queries the database once per registration.** `GET /api/registrations/mine` now uses `listAttendeeRegistrations`. Response fields are the same, so [frontend/src/app/attendee/page.tsx](frontend/src/app/attendee/page.tsx) was left as it was.

Checks that were kept on purpose, because they are easy for a generated UI to skip:

- Capacity, ownership, and "already registered" are enforced in SQL and in the route, not only by hiding a button.
- SQL uses `$1` parameters.
- `.env` is gitignored. Only `.env.example` is shared.

## API

Base path `/api`. Errors are `{ "error": "message" }`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | none | Liveness |
| POST | `/auth/login` | none | `{ token, user }` |
| GET | `/auth/me` | any | Current user |
| GET | `/events` | none | Published upcoming events |
| GET | `/events/:id` | optional | Detail. Includes `myRegistration` for an attendee |
| GET | `/events/mine` | organizer | That organizer's events |
| POST | `/events` | organizer | Create |
| PATCH | `/events/:id` | owner | Edit |
| GET | `/events/:id/attendees` | owner | Active attendees |
| POST | `/events/:id/registrations` | attendee | Register |
| GET | `/registrations/mine` | attendee | This attendee's registrations, one query |
| DELETE | `/registrations/:id` | owner | Cancel and free the place |

## Still out of scope

- No signup, email verification, or password reset.
- The JWT is in `localStorage`. A production version would use short-lived `HttpOnly` cookies, CSRF protection, and login rate limiting.
- The database user is the local Postgres superuser.
- The public list is not paginated and has no search.
- The frontend has no automated browser tests.
