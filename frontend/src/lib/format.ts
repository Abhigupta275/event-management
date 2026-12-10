import type { EventItem } from './types';

export function formatWhen(iso: string, timeZone: string): string {
  const formatted = new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
  return `${formatted} (${timeZone})`;
}

export function formatRegisteredAt(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function placesLabel(count: number): string {
  if (count === 0) return 'No places remaining';
  if (count === 1) return '1 place remaining';
  return `${count} places remaining`;
}

export function registrationMessage(state: EventItem['registrationState']): string {
  switch (state) {
    case 'open':
      return 'Registration is open.';
    case 'full':
      return 'This event is full.';
    case 'started':
      return 'This event has already started.';
    case 'draft':
      return 'This event is a draft and is not open for registration.';
    case 'canceled':
      return 'This event is canceled.';
  }
}
