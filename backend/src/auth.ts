import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { query } from './db';
import { HttpError } from './http';
import type { PublicUser, Role } from './types';

type UserRow = PublicUser & { password_hash: string };

const dummyPasswordHash = bcrypt.hashSync('not-a-real-password', 10);

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const result = await query<UserRow>(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
    [email],
  );
  return result.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<PublicUser | null> {
  const result = await query<PublicUser>(
    'SELECT id, name, email, role FROM users WHERE id = $1',
    [id],
  );
  return result.rows[0] ?? null;
}

export function toPublicUser(user: PublicUser): PublicUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export async function verifyPassword(password: string, user: UserRow | null): Promise<boolean> {
  const hash = user?.password_hash ?? dummyPasswordHash;
  const matches = await bcrypt.compare(password, hash);
  return Boolean(user) && matches;
}

export function signToken(user: PublicUser): string {
  return jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '12h' });
}

async function userFromRequest(req: Request): Promise<PublicUser | null> {
  const header = req.header('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  try {
    const payload = jwt.verify(match[1], config.jwtSecret);
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      throw new HttpError(401, 'Sign in required.');
    }
    return await findUserById(payload.sub);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, 'Sign in required.');
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.header('authorization') ?? '';
  if (!header) {
    throw new HttpError(401, 'Sign in required.');
  }
  const user = await userFromRequest(req);
  if (!user) {
    throw new HttpError(401, 'Sign in required.');
  }
  req.user = user;
  next();
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.header('authorization') ?? '';
  if (!header) {
    next();
    return;
  }
  const user = await userFromRequest(req);
  if (!user) {
    throw new HttpError(401, 'Sign in required.');
  }
  req.user = user;
  next();
}

export function requireRole(role: Role) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new HttpError(401, 'Sign in required.'));
      return;
    }
    if (req.user.role !== role) {
      next(new HttpError(403, role === 'organizer' ? 'Only organizers can do that.' : 'Only attendees can do that.'));
      return;
    }
    next();
  };
}
