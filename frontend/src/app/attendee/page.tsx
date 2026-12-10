'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Notice, StatusBadge } from '@/components/Status';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatWhen, registrationMessage } from '@/lib/format';
import type { RegistrationRecord } from '@/lib/types';

export default function AttendeeDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [cancelingId, setCancelingId] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    api<{ registrations: RegistrationRecord[] }>('/api/registrations/mine')
      .then((data) => setRegistrations(data.registrations))
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not load your registrations.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (authLoading || !user || user.role !== 'attendee') return;
    load();
  }, [authLoading, user, load]);

  async function cancel(id: string) {
    if (!window.confirm('Cancel your registration and release your place?')) return;
    setMessage('');
    setError('');
    setCancelingId(id);
    try {
      const result = await api<{ message: string }>(`/api/registrations/${id}`, { method: 'DELETE' });
      setMessage(result.message);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel the registration.');
    } finally {
      setCancelingId('');
    }
  }

  if (authLoading) return <p className="muted">Loading account…</p>;
  if (!user) return <Notice>Sign in as an attendee to view your registrations. <Link href="/login?next=/attendee">Sign in</Link></Notice>;
  if (user.role !== 'attendee') return <Notice>This page is for attendees.</Notice>;

  const now = Date.now();
  const active = registrations.filter((registration) => registration.status === 'active');
  const upcoming = active.filter((registration) => new Date(registration.event.startsAt).getTime() > now);
  const past = active.filter((registration) => new Date(registration.event.startsAt).getTime() <= now);
  const canceled = registrations.filter((registration) => registration.status === 'canceled');

  function RegistrationCard({ registration, allowCancel }: { registration: RegistrationRecord; allowCancel: boolean }) {
    const event = registration.event;
    return (
      <article className="card">
        <div className="meta">
          <StatusBadge status={event.status} />
          {registration.status === 'canceled' ? <span className="badge canceled">Registration canceled</span> : null}
        </div>
        <h2>{event.title}</h2>
        <p className="muted">{formatWhen(event.startsAt, event.timezone)}</p>
        <p>{event.location}</p>
        <p className="prewrap clamp">{event.description}</p>
        {registration.status === 'active' ? <p>You are registered.</p> : null}
        {event.registrationState !== 'open' ? <p className="muted">{registrationMessage(event.registrationState)}</p> : null}
        <div className="actions">
          {event.status === 'published' ? <Link href={`/events/${event.id}`}>View event</Link> : null}
          {allowCancel ? (
            <button type="button" className="danger" onClick={() => cancel(registration.id)} disabled={cancelingId === registration.id}>
              {cancelingId === registration.id ? 'Canceling…' : 'Cancel registration'}
            </button>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <>
      <h1>My registrations</h1>
      <p className="lead">Upcoming events you are registered for. Canceling releases your place.</p>
      {message ? <Notice kind="success">{message}</Notice> : null}
      {loading ? <p className="muted">Loading your registrations…</p> : null}
      {!loading && error ? (
        <div className="stack">
          <Notice kind="error">{error}</Notice>
          <div>
            <button type="button" className="secondary" onClick={load}>Try again</button>
          </div>
        </div>
      ) : null}
      {!loading && !error && upcoming.length === 0 ? <Notice>You have no upcoming registrations.</Notice> : null}
      {!loading && !error ? (
        <div className="grid">
          {upcoming.map((registration) => (
            <RegistrationCard key={registration.id} registration={registration} allowCancel />
          ))}
        </div>
      ) : null}
      {!loading && !error && past.length > 0 ? (
        <>
          <h2>Started events</h2>
          <div className="grid">
            {past.map((registration) => (
              <RegistrationCard key={registration.id} registration={registration} allowCancel />
            ))}
          </div>
        </>
      ) : null}
      {!loading && !error && canceled.length > 0 ? (
        <>
          <h2>Canceled registrations</h2>
          <div className="grid">
            {canceled.map((registration) => (
              <RegistrationCard key={registration.id} registration={registration} allowCancel={false} />
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
