export type Role = 'organizer' | 'attendee';
export type EventStatus = 'draft' | 'published' | 'canceled';
export type RegistrationState = 'open' | 'full' | 'started' | 'draft' | 'canceled';

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type EventItem = {
  id: string;
  organizerId: string;
  title: string;
  description: string;
  startsAt: string;
  startsAtLocal: string;
  timezone: string;
  location: string;
  capacity: number;
  status: EventStatus;
  activeRegistrations: number;
  placesRemaining: number;
  registrationState: RegistrationState;
};

export type MyRegistration = {
  id: string;
  status: 'active' | 'canceled';
} | null;

export type RegistrationRecord = {
  id: string;
  status: 'active' | 'canceled';
  registeredAt: string;
  canceledAt: string | null;
  event: EventItem;
};

export type Attendee = {
  id: string;
  name: string;
  email: string;
  registeredAt: string;
};

export type EventInput = {
  title: string;
  description: string;
  startsAtLocal: string;
  timezone: string;
  location: string;
  capacity: number;
  status: EventStatus;
};
