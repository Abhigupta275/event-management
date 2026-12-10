'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Notice, StatusBadge } from '@/components/Status';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatWhen, placesLabel } from '@/lib/format';
import type { EventItem } from '@/lib/types';

export default function OrganizerDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  function load() {
    setLoading(true);
    setError('');
    api<{ events: EventItem[] }>('/api/events/mine')
      .then((data) => setEvents(data.events))
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not load your events.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (authLoading || !user || user.role !== 'organizer') return;
    load();
  }, [authLoading, user]);

  if (authLoading) return <p className="muted">Loading account…</p>;
  if (!user) return <Notice>Sign in as an organizer to view this dashboard. <Link href="/login?next=/organizer">Sign in</Link></Notice>;
  if (user.role !== 'organizer') return <Notice>This page is for organizers.</Notice>;

  return (
    <>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>My events</h1>
        <Link className="button" href="/organizer/events/new">New event</Link>
      </div>
      <p className="lead">Capacity, active registrations, and places left for each event you organize.</p>
      {loading ? <p className="muted">Loading your events…</p> : null}
      {!loading && error ? (
        <div className="stack">
          <Notice kind="error">{error}</Notice>
          <div>
            <button type="button" className="secondary" onClick={load}>Try again</button>
          </div>
        </div>
      ) : null}
      {!loading && !error && events.length === 0 ? (
        <Notice>You have not created any events yet.</Notice>
      ) : null}
      {!loading && !error ? (
        <div className="grid">
          {events.map((event) => (
            <article className="card" key={event.id}>
              <div className="meta">
                <StatusBadge status={event.status} />
              </div>
              <h2>{event.title}</h2>
              <p className="muted">{formatWhen(event.startsAt, event.timezone)}</p>
              <p>{event.location}</p>
              <p>
                Capacity {event.capacity} · {event.activeRegistrations} active registrations · {placesLabel(event.placesRemaining)}
              </p>
              <Link href={`/organizer/events/${event.id}`}>Manage event</Link>
            </article>
          ))}
        </div>
      ) : null}
    </>
  );
}
