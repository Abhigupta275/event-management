'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { eventToForm, EventForm } from '@/components/EventForm';
import { Notice, StatusBadge } from '@/components/Status';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatRegisteredAt, formatWhen, placesLabel } from '@/lib/format';
import type { Attendee, EventInput, EventItem } from '@/lib/types';

export default function ManageEventPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { user, loading: authLoading } = useAuth();
  const [event, setEvent] = useState<EventItem | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError('');
    Promise.all([
      api<{ event: EventItem }>(`/api/events/${id}`),
      api<{ attendees: Attendee[] }>(`/api/events/${id}/attendees`),
    ])
      .then(([eventData, attendeeData]) => {
        setEvent(eventData.event);
        setAttendees(attendeeData.attendees);
      })
      .catch((err: unknown) => {
        setEvent(null);
        setError(err instanceof ApiError ? err.message : 'Could not load this event.');
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (authLoading || !user || user.role !== 'organizer') return;
    load();
  }, [authLoading, user, load]);

  async function onSubmit(values: EventInput) {
    const data = await api<{ event: EventItem }>(`/api/events/${id}`, { method: 'PATCH', body: values });
    setEvent(data.event);
    setMessage('Event saved.');
    const attendeeData = await api<{ attendees: Attendee[] }>(`/api/events/${id}/attendees`);
    setAttendees(attendeeData.attendees);
  }

  if (authLoading) return <p className="muted">Loading account…</p>;
  if (!user) return <Notice>Sign in as an organizer to manage events. <Link href={`/login?next=/organizer/events/${id}`}>Sign in</Link></Notice>;
  if (user.role !== 'organizer') return <Notice>This page is for organizers.</Notice>;
  if (loading) return <p className="muted">Loading event…</p>;
  if (error || !event) {
    return (
      <div className="stack">
        <Notice kind="error">{error || 'Could not load this event.'}</Notice>
        <div>
          <button type="button" className="secondary" onClick={load}>Try again</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <p><Link href="/organizer">Back to my events</Link></p>
      <div className="meta">
        <StatusBadge status={event.status} />
        {event.status === 'published' ? <Link href={`/events/${event.id}`}>View public page</Link> : null}
      </div>
      <h1>{event.title}</h1>
      <p className="muted">{formatWhen(event.startsAt, event.timezone)}</p>
      <p>
        Capacity {event.capacity} · {event.activeRegistrations} active registrations · {placesLabel(event.placesRemaining)}
      </p>
      <p className="muted">Capacity cannot be set below the number of active registrations.</p>
      {message ? <Notice kind="success">{message}</Notice> : null}
      <h2>Edit event</h2>
      <EventForm key={`${event.id}-${event.capacity}-${event.status}-${event.startsAt}`} initial={eventToForm(event)} submitLabel="Save changes" onSubmit={onSubmit} />
      <h2>Attendees</h2>
      {attendees.length === 0 ? <Notice>No one has registered yet.</Notice> : null}
      {attendees.length > 0 ? (
        <ul className="people">
          {attendees.map((attendee) => (
            <li key={attendee.id}>
              <strong>{attendee.name}</strong>
              <span>{attendee.email}</span>
              <span className="muted">Registered {formatRegisteredAt(attendee.registeredAt)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
