'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth';

export function Nav() {
  const { user, loading, signOut } = useAuth();

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">E</span>
          Event Management
        </Link>
        <nav className="nav">
          <Link href="/">Events</Link>
          {loading ? <span className="muted">Loading account…</span> : null}
          {!loading && user?.role === 'organizer' ? (
            <>
              <Link href="/organizer">My events</Link>
              <Link href="/organizer/events/new">New event</Link>
            </>
          ) : null}
          {!loading && user?.role === 'attendee' ? <Link href="/attendee">My registrations</Link> : null}
          {!loading && user ? (
            <>
              <span className="muted">{user.name}</span>
              <button className="secondary" type="button" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : null}
          {!loading && !user ? <Link href="/login">Sign in</Link> : null}
        </nav>
      </div>
    </header>
  );
}
