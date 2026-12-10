import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth, requireRole } from '../auth';
import { withTransaction } from '../db';
import { listAttendeeRegistrations, toEventDto } from '../events';
import { asyncHandler, HttpError } from '../http';
import { requireUuid } from '../validation';

export const registrationsRouter = Router();

registrationsRouter.get(
  '/mine',
  asyncHandler(requireAuth),
  requireRole('attendee'),
  asyncHandler(async (req: Request, res: Response) => {
    const rows = await listAttendeeRegistrations(req.user!.id);
    res.json({
      registrations: rows.map((row) => ({
        id: row.id,
        status: row.status,
        registeredAt: row.registeredAt.toISOString(),
        canceledAt: row.canceledAt ? row.canceledAt.toISOString() : null,
        event: toEventDto(row.event),
      })),
    });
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
