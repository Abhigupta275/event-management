export type Role = 'organizer' | 'attendee';
export type EventStatus = 'draft' | 'published' | 'canceled';
export type RegistrationStatus = 'active' | 'canceled';
export type RegistrationState = 'open' | 'full' | 'started' | 'draft' | 'canceled';

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type EventRecord = {
  id: string;
  organizerId: string;
  title: string;
  description: string;
  startsAt: Date;
  timezone: string;
  location: string;
  capacity: number;
  status: EventStatus;
  activeRegistrations: number;
};

export type EventDto = {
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
  status: RegistrationStatus;
};
