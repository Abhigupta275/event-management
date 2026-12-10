'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Notice } from '@/components/Status';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { User } from '@/lib/types';

const accounts = [
  { name: 'Alex Rivera', email: 'alex@example.com', role: 'Organizer' },
  { name: 'Blake Chen', email: 'blake@example.com', role: 'Organizer' },
  { name: 'Casey Nguyen', email: 'casey@example.com', role: 'Attendee' },
  { name: 'Dana Patel', email: 'dana@example.com', role: 'Attendee' },
];

function safeNext(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { setSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await api<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setSession(data.token, data.user);
      const next = safeNext(params.get('next'));
      router.push(next ?? (data.user.role === 'organizer' ? '/organizer' : '/attendee'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="panel">
      <p className="eyebrow">Demo access</p>
      <h1>Sign in</h1>
      <p className="lead">Use a seeded demo account. Every demo password is password123.</p>
      <form className="form" onSubmit={onSubmit}>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <label>
          Email
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <div className="actions">
          <button type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
      </form>
      <div className="accounts">
        {accounts.map((account) => (
          <div className="account" key={account.email}>
            <div>
              <strong>{account.name}</strong>
              <div className="muted">
                {account.role} · {account.email}
              </div>
            </div>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setEmail(account.email);
                setPassword('password123');
              }}
            >
              Use account
            </button>
          </div>
        ))}
      </div>
      <p style={{ marginTop: 16 }}>
        <Link href="/">Back to events</Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="muted">Loading sign in…</p>}>
      <LoginForm />
    </Suspense>
  );
}
