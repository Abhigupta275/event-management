CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('organizer', 'attendee')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id UUID NOT NULL REFERENCES users (id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL,
  location TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'canceled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events (id),
  attendee_id UUID NOT NULL REFERENCES users (id),
  status TEXT NOT NULL CHECK (status IN ('active', 'canceled')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  canceled_at TIMESTAMPTZ,
  CHECK (
    (status = 'active' AND canceled_at IS NULL)
    OR (status = 'canceled' AND canceled_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS registrations_one_active_per_attendee
  ON registrations (event_id, attendee_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS events_public_listing_idx
  ON events (starts_at)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS registrations_event_status_idx
  ON registrations (event_id, status);
