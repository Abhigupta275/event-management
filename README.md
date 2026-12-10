# Event Management

Organizers create and manage events. Attendees browse published upcoming events and register for them. The frontend is Next.js and the API is Node.js with TypeScript. Both use PostgreSQL. Docker is not used.

## Prerequisites

- Node.js 20 or newer
- PostgreSQL already running locally

This project was set up against PostgreSQL on `127.0.0.1:5433` with user `postgres` and password `postgres`. If your database uses a different port or password, change `backend/.env` before setup.

## Run it

From the project root, in one terminal:

```bash
cd backend
cp .env.example .env   # skip if .env is already present
npm install
npm run db:setup
npm run dev
```

The API listens on http://localhost:4000.

In a second terminal:

```bash
cd frontend
cp .env.example .env.local   # skip if .env.local is already present
npm install
npm run dev
```

Open http://localhost:3000.

How the project was put together, file by file, is in [DEVELOPMENT.md](DEVELOPMENT.md).

`npm run db:setup` creates `event_management` and `event_management_test`, applies the schema, and inserts the demo accounts. It also adds one published event and one draft event for Alex when Alex has no events yet.

## Demo accounts

Every demo password is `password123`.

| Name | Email | Role |
| --- | --- | --- |
| Alex Rivera | alex@example.com | Organizer |
| Blake Chen | blake@example.com | Organizer |
| Casey Nguyen | casey@example.com | Attendee |
| Dana Patel | dana@example.com | Attendee |

The sign-in page can fill these in. There is no public signup.

## What to try

- As a visitor, open the event list and an event page. Draft and canceled events are not listed and cannot be registered for.
- Sign in as Casey, register, then cancel from the event page or My registrations. Registering again is allowed after a cancel. A second active registration for the same event is rejected.
- Sign in as Alex, edit an event, and open its attendee list. Capacity cannot be saved below the number of active registrations.
- Sign in as Blake and open Alex's manage URL. The API returns an error instead of the attendee list.

## Tests

From `backend`, after `npm run db:setup`:

```bash
npm test
```

The tests run against `event_management_test` only. They cover:

- duplicate active registrations
- capacity, including a refusal to shrink capacity below active registrations
- a place being released on cancel
- two simultaneous requests for the last place
- draft, canceled, and already started events
- organizer ownership for edits and attendee lists

The simultaneous-registration test sends two registration requests at once for a capacity of 1. The database locks the event row (`SELECT … FOR UPDATE`) before counting active registrations and inserting, so only one request can take the last place. A unique index on active `(event_id, attendee_id)` also stops a duplicate if two requests for the same person overlap.

## Shortcuts and production hardening

These choices keep the app local and small. They are enforced on the server, not only in the UI.

- Authentication is a signed JWT kept in `localStorage`, valid for 12 hours. The signing secret in `.env` is for local development. In production, use a long random secret, short-lived tokens in `HttpOnly` `Secure` `SameSite` cookies, and refresh rotation. Add login rate limiting. Do not ship seeded passwords.
- Passwords are hashed with bcrypt. There is still no signup, email verification, or password reset.
- The app connects as the local PostgreSQL superuser. In production, use a dedicated role that can only use this schema, and connect over TLS.
- The API allows the local frontend origin. Serve the site and API over HTTPS. If auth moves to cookies, add CSRF protection.
- Queries use parameters. Registration and capacity updates run in transactions so a concurrent request cannot exceed capacity.
