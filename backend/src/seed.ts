import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';

export const DEMO_PASSWORD = 'password123';

export const demoUsers = [
  { name: 'Alex Rivera', email: 'alex@example.com', role: 'organizer' as const },
  { name: 'Blake Chen', email: 'blake@example.com', role: 'organizer' as const },
  { name: 'Casey Nguyen', email: 'casey@example.com', role: 'attendee' as const },
  { name: 'Dana Patel', email: 'dana@example.com', role: 'attendee' as const },
];

export async function applySchema(pool: Pool): Promise<void> {
  const sql = fs.readFileSync(path.join(__dirname, '../sql/schema.sql'), 'utf8');
  await pool.query(sql);
}

export async function seedUsers(pool: Pool): Promise<void> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const user of demoUsers) {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
      [user.name, user.email, passwordHash, user.role],
    );
  }
}

export async function seedSampleEvents(pool: Pool): Promise<void> {
  const organizer = await pool.query<{ id: string }>("SELECT id FROM users WHERE email = 'alex@example.com'");
  const organizerId = organizer.rows[0]?.id;
  if (!organizerId) return;

  const existing = await pool.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM events WHERE organizer_id = $1', [
    organizerId,
  ]);
  if (Number(existing.rows[0].n) > 0) return;

  await pool.query(
    `INSERT INTO events (organizer_id, title, description, starts_at, timezone, location, capacity, status)
     VALUES
       ($1, 'Community Jazz Night',
        'An evening of live jazz. Doors open 30 minutes before the start.',
        ((now() + interval '14 days')::date + time '19:00') AT TIME ZONE 'America/New_York',
        'America/New_York', 'Riverside Hall', 25, 'published'),
       ($1, 'City Writing Workshop',
        'A draft workshop. Attendees cannot see or join it until it is published.',
        ((now() + interval '21 days')::date + time '10:00') AT TIME ZONE 'America/New_York',
        'America/New_York', 'Library Room 2', 12, 'draft')`,
    [organizerId],
  );
}

export async function resetAndSeedUsers(pool: Pool): Promise<void> {
  await pool.query('TRUNCATE TABLE registrations, events, users CASCADE');
  await seedUsers(pool);
}
