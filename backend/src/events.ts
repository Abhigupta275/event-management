import type { PoolClient, QueryResultRow } from 'pg';
import { query } from './db';
import { HttpError } from './http';
import { formatWall } from './time';
import type { EventDto, EventRecord, EventStatus, MyRegistration, RegistrationState } from './types';

type EventRow = {
  id: string;
  organizer_id: string;
  title: string;
  description: string;
  starts_at: Date;
  timezone: string;
  location: string;
  capacity: number;
  status: EventStatus;
  active_registrations: number | string;
};

const EVENT_SELECT = `
  SELECT e.id, e.organizer_id, e.title, e.description, e.starts_at, e.timezone,
         e.location, e.capacity, e.status,
         COALESCE(COUNT(r.id) FILTER (WHERE r.status = 'active'), 0)::int AS active_registrations
  FROM events e
  LEFT JOIN registrations r ON r.event_id = e.id
`;

function mapRow(row: EventRow): EventRecord {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    description: row.description,
    startsAt: new Date(row.starts_at),
    timezone: row.timezone,
    location: row.location,
    capacity: row.capacity,
    status: row.status,
    activeRegistrations: Number(row.active_registrations),
  };
}

export function registrationState(event: Pick<EventRecord, 'status' | 'startsAt' | 'capacity' | 'activeRegistrations'>): RegistrationState {
  if (event.status === 'draft') return 'draft';
  if (event.status === 'canceled') return 'canceled';
  if (event.startsAt.getTime() <= Date.now()) return 'started';
  if (event.activeRegistrations >= event.capacity) return 'full';
  return 'open';
}

export function toEventDto(event: EventRecord): EventDto {
  return {
    id: event.id,
    organizerId: event.organizerId,
    title: event.title,
    description: event.description,
    startsAt: event.startsAt.toISOString(),
    startsAtLocal: formatWall(event.startsAt, event.timezone),
    timezone: event.timezone,
    location: event.location,
    capacity: event.capacity,
    status: event.status,
    activeRegistrations: event.activeRegistrations,
    placesRemaining: Math.max(0, event.capacity - event.activeRegistrations),
    registrationState: registrationState(event),
  };
}

async function loadRows(sql: string, params: unknown[], client?: PoolClient): Promise<EventRecord[]> {
  const result = client ? await client.query<EventRow>(sql, params) : await query<EventRow>(sql, params);
  return result.rows.map(mapRow);
}

export async function listPublishedUpcoming(): Promise<EventRecord[]> {
  return loadRows(
    `${EVENT_SELECT}
     WHERE e.status = 'published' AND e.starts_at > now()
     GROUP BY e.id
     ORDER BY e.starts_at ASC`,
    [],
  );
}

export async function listOrganizerEvents(organizerId: string): Promise<EventRecord[]> {
  return loadRows(
    `${EVENT_SELECT}
     WHERE e.organizer_id = $1
     GROUP BY e.id
     ORDER BY e.starts_at ASC`,
    [organizerId],
  );
}

export async function getEvent(id: string, client?: PoolClient): Promise<EventRecord | null> {
  const rows = await loadRows(
    `${EVENT_SELECT} WHERE e.id = $1 GROUP BY e.id`,
    [id],
    client,
  );
  return rows[0] ?? null;
}

export async function getMyRegistration(eventId: string, attendeeId: string): Promise<MyRegistration | null> {
  const result = await query<{ id: string; status: 'active' | 'canceled' }>(
    `SELECT id, status
     FROM registrations
     WHERE event_id = $1 AND attendee_id = $2
     ORDER BY registered_at DESC
     LIMIT 1`,
    [eventId, attendeeId],
  );
  return result.rows[0] ?? null;
}

export function assertCanViewEvent(event: EventRecord | null, viewerId: string | undefined): EventRecord {
  if (!event) {
    throw new HttpError(404, 'Event not found.');
  }
  if (event.status !== 'published' && event.organizerId !== viewerId) {
    throw new HttpError(404, 'Event not found.');
  }
  return event;
}

export function assertOwner(event: EventRecord | null, organizerId: string): EventRecord {
  if (!event) {
    throw new HttpError(404, 'Event not found.');
  }
  if (event.organizerId !== organizerId) {
    throw new HttpError(403, 'You can only manage your own events.');
  }
  return event;
}

export type AttendeeRow = QueryResultRow & {
  id: string;
  name: string;
  email: string;
  registered_at: Date;
};

export async function listActiveAttendees(eventId: string): Promise<AttendeeRow[]> {
  const result = await query<AttendeeRow>(
    `SELECT r.id, u.name, u.email, r.registered_at
     FROM registrations r
     JOIN users u ON u.id = r.attendee_id
     WHERE r.event_id = $1 AND r.status = 'active'
     ORDER BY r.registered_at ASC`,
    [eventId],
  );
  return result.rows;
}
