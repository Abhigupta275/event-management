'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Notice } from '@/components/Status';
import { ApiError, api } from '@/lib/api';
import { formatWhen, placesLabel } from '@/lib/format';
import type { EventItem } from '@/lib/types';

export default function HomePage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  function load() {
    setLoading(true);
    setError('');
    api<{ events: EventItem[] }>('/api/events')
      .then((data) => setEvents(data.events))
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : 'Could not load events.');
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <>
      <section className="hero">
        <p className="eyebrow">This week and beyond</p>
        <h1>Upcoming events</h1>
        <p className="lead">Published events that have not started. Drafts and canceled events stay off this list.</p>
      </section>
      {loading ? <p className="muted">Loading events…</p> : null}
      {!loading && error ? (
        <div className="stack">
          <Notice kind="error">{error}</Notice>
          <div>
            <button type="button" className="secondary" onClick={load}>
              Try again
            </button>
          </div>
        </div>
      ) : null}
      {!loading && !error && events.length === 0 ? <Notice>No upcoming events are published right now.</Notice> : null}
      {!loading && !error ? (
        <div className="grid">
          {events.map((event) => (
            <article className="card" key={event.id}>
              <h2>{event.title}</h2>
              <p className="muted">{formatWhen(event.startsAt, event.timezone)}</p>
              <p>{event.location}</p>
              <p>
                {placesLabel(event.placesRemaining)} · Capacity {event.capacity}
              </p>
              <Link href={`/events/${event.id}`}>View event</Link>
            </article>
          ))}
        </div>
      ) : null}
    </>
  );
}
