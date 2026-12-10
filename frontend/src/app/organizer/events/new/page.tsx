'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { emptyEventForm, EventForm } from '@/components/EventForm';
import { Notice } from '@/components/Status';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { EventInput, EventItem } from '@/lib/types';

export default function NewEventPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  async function onSubmit(values: EventInput) {
    const data = await api<{ event: EventItem }>('/api/events', { method: 'POST', body: values });
    router.push(`/organizer/events/${data.event.id}`);
  }

  if (loading) return <p className="muted">Loading account…</p>;
  if (!user) return <Notice>Sign in as an organizer to create an event. <Link href="/login?next=/organizer/events/new">Sign in</Link></Notice>;
  if (user.role !== 'organizer') return <Notice>This page is for organizers.</Notice>;

  return (
    <>
      <p><Link href="/organizer">Back to my events</Link></p>
      <h1>New event</h1>
      <EventForm initial={emptyEventForm()} submitLabel="Create event" onSubmit={onSubmit} />
    </>
  );
}
