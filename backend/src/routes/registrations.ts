import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth, requireRole } from '../auth';
import { query, withTransaction } from '../db';
import { getEvent, toEventDto } from '../events';
import { asyncHandler, HttpError } from '../http';
import { requireUuid } from '../validation';

export const registrationsRouter = Router();

registrationsRouter.get(
  '/mine',
  asyncHandler(requireAuth),
  requireRole('attendee'),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await query<{
      id: string;
      status: 'active' | 'canceled';
      registered_at: Date;
      canceled_at: Date | null;
      event_id: string;
    }>(
      `SELECT id, status, registered_at, canceled_at, event_id
       FROM registrations
       WHERE attendee_id = $1
       ORDER BY registered_at DESC`,
      [req.user!.id],
    );

    const registrations = [];
    for (const row of result.rows) {
      const event = await getEvent(row.event_id);
      if (!event) continue;
      registrations.push({
        id: row.id,
        status: row.status,
        registeredAt: new Date(row.registered_at).toISOString(),
        canceledAt: row.canceled_at ? new Date(row.canceled_at).toISOString() : null,
        event: toEventDto(event),
      });
    }
    res.json({ registrations });
  }),
);

registrationsRouter.delete(
  '/:id',
  asyncHandler(requireAuth),
  requireRole('attendee'),
  asyncHandler(async (req: Request, res: Response) => {
    const id = requireUuid(req.params.id, 'Registration not found.');
    await withTransaction(async (client) => {
      const result = await client.query<{ attendee_id: string; status: 'active' | 'canceled' }>(
        `SELECT attendee_id, status FROM registrations WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (result.rowCount === 0) {
        throw new HttpError(404, 'Registration not found.');
      }
      const registration = result.rows[0];
      if (registration.attendee_id !== req.user!.id) {
        throw new HttpError(403, 'You can only cancel your own registration.');
      }
      if (registration.status === 'canceled') {
        throw new HttpError(409, 'This registration is already canceled.');
      }
      await client.query(
        `UPDATE registrations SET status = 'canceled', canceled_at = now() WHERE id = $1`,
        [id],
      );
    });
    res.json({ message: 'Registration canceled. Your place has been released.' });
  }),
);
