'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Notice, StatusBadge } from '@/components/Status';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatWhen, placesLabel, registrationMessage } from '@/lib/format';
import type { EventItem, MyRegistration } from '@/lib/types';

export default function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { user, loading: authLoading } = useAuth();
  const [event, setEvent] = useState<EventItem | null>(null);
  const [myRegistration, setMyRegistration] = useState<MyRegistration>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError('');
    setNotFound(false);
    api<{ event: EventItem; myRegistration: MyRegistration }>(`/api/events/${id}`)
      .then((data) => {
        setEvent(data.event);
        setMyRegistration(data.myRegistration);
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
          setEvent(null);
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Could not load this event.');
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (authLoading) return;
    load();
  }, [authLoading, load]);

  async function register() {
    setMessage('');
    setActionError('');
    setSubmitting(true);
    try {
      const result = await api<{ message: string }>(`/api/events/${id}/registrations`, { method: 'POST' });
      setMessage(result.message);
      load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not register.');
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelRegistration() {
    if (!myRegistration || !window.confirm('Cancel your registration and release your place?')) return;
    setMessage('');
    setActionError('');
    setSubmitting(true);
    try {
      const result = await api<{ message: string }>(`/api/registrations/${myRegistration.id}`, { method: 'DELETE' });
      setMessage(result.message);
      load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not cancel the registration.');
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || loading) return <p className="muted">Loading event…</p>;
  if (notFound) return <Notice>This event is not available.</Notice>;
  if (error || !event) {
    return (
      <div className="stack">
        <Notice kind="error">{error || 'Could not load this event.'}</Notice>
        <div>
          <button type="button" className="secondary" onClick={load}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const signedInAttendee = user?.role === 'attendee';
  const activeRegistration = myRegistration?.status === 'active';

  return (
    <>
      <p>
        <Link href="/">All events</Link>
      </p>
      <div className="meta">
        <StatusBadge status={event.status} />
      </div>
      <h1>{event.title}</h1>
      <p className="muted">{formatWhen(event.startsAt, event.timezone)}</p>
      <p>{event.location}</p>
      <p>
        Capacity {event.capacity} · {event.activeRegistrations} registered · {placesLabel(event.placesRemaining)}
      </p>
      <p className="prewrap">{event.description}</p>
      {message ? <Notice kind="success">{message}</Notice> : null}
      {actionError ? <Notice kind="error">{actionError}</Notice> : null}
      {user && !signedInAttendee ? <Notice>Only attendees can register for events.</Notice> : null}
      {signedInAttendee && activeRegistration && !message ? (
        <Notice kind="success">You are registered for this event.</Notice>
      ) : null}
      {signedInAttendee && !activeRegistration && event.registrationState !== 'open' ? (
        <Notice>{registrationMessage(event.registrationState)}</Notice>
      ) : null}
      <div className="actions" style={{ marginTop: 16 }}>
        {!user ? <Link className="button" href={`/login?next=/events/${event.id}`}>Sign in to register</Link> : null}
        {signedInAttendee && activeRegistration ? (
          <button type="button" className="danger" onClick={cancelRegistration} disabled={submitting}>
            {submitting ? 'Canceling…' : 'Cancel registration'}
          </button>
        ) : null}
        {signedInAttendee && !activeRegistration && event.registrationState === 'open' ? (
          <button type="button" onClick={register} disabled={submitting}>
            {submitting ? 'Registering…' : myRegistration?.status === 'canceled' ? 'Register again' : 'Register'}
          </button>
        ) : null}
      </div>
    </>
  );
}
