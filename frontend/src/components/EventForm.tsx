'use client';

import { FormEvent, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import type { EventInput, EventStatus } from '@/lib/types';

type FormValues = {
  title: string;
  description: string;
  startsAtLocal: string;
  timezone: string;
  location: string;
  capacity: string;
  status: EventStatus;
};

export function EventForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: FormValues;
  submitLabel: string;
  onSubmit: (values: EventInput) => Promise<void>;
}) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const timeZones = useMemo(() => {
    const supported = Intl.supportedValuesOf?.('timeZone') ?? ['UTC'];
    return supported.includes(values.timezone) ? supported : [values.timezone, ...supported];
  }, [values.timezone]);

  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const capacity = Number(values.capacity);
    if (!values.title.trim() || !values.description.trim() || !values.location.trim() || !values.startsAtLocal) {
      setError('Title, description, start date and time, and location are required.');
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      setError('Capacity must be a positive whole number.');
      return;
    }
    if (values.status === 'canceled' && initial.status !== 'canceled') {
      const confirmed = window.confirm('Cancel this event? People will no longer be able to register.');
      if (!confirmed) return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        title: values.title.trim(),
        description: values.description.trim(),
        startsAtLocal: values.startsAtLocal,
        timezone: values.timezone,
        location: values.location.trim(),
        capacity,
        status: values.status,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the event.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      {error ? <div className="notice error" role="alert">{error}</div> : null}
      <label>
        Title
        <input value={values.title} onChange={(event) => update('title', event.target.value)} required />
      </label>
      <label>
        Description
        <textarea value={values.description} onChange={(event) => update('description', event.target.value)} required />
      </label>
      <div className="form-row">
        <label>
          Start date and time
          <input
            type="datetime-local"
            value={values.startsAtLocal}
            onChange={(event) => update('startsAtLocal', event.target.value)}
            required
          />
        </label>
        <label>
          Time zone
          <select value={values.timezone} onChange={(event) => update('timezone', event.target.value)} required>
            {timeZones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          Location
          <input value={values.location} onChange={(event) => update('location', event.target.value)} required />
        </label>
        <label>
          Capacity
          <input
            type="number"
            min={1}
            step={1}
            value={values.capacity}
            onChange={(event) => update('capacity', event.target.value)}
            required
          />
        </label>
      </div>
      <label>
        Status
        <select value={values.status} onChange={(event) => update('status', event.target.value as EventStatus)}>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="canceled">Canceled</option>
        </select>
      </label>
      <p className="muted">Draft and canceled events are hidden from the public list and cannot accept registrations.</p>
      <div className="actions">
        <button type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function emptyEventForm(): FormValues {
  return {
    title: '',
    description: '',
    startsAtLocal: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    location: '',
    capacity: '',
    status: 'draft',
  };
}

export function eventToForm(event: {
  title: string;
  description: string;
  startsAtLocal: string;
  timezone: string;
  location: string;
  capacity: number;
  status: EventStatus;
}): FormValues {
  return {
    title: event.title,
    description: event.description,
    startsAtLocal: event.startsAtLocal,
    timezone: event.timezone,
    location: event.location,
    capacity: String(event.capacity),
    status: event.status,
  };
}
