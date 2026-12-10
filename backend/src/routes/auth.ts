import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth, signToken, toPublicUser, verifyPassword, findUserByEmail } from '../auth';
import { asyncHandler } from '../http';
import { loginSchema, parseBody } from '../validation';

export const authRouter = Router();

authRouter.post(
  '/login',
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseBody(loginSchema, req.body);
    const user = await findUserByEmail(input.email);
    const valid = await verifyPassword(input.password, user);
    if (!user || !valid) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }
    const publicUser = toPublicUser(user);
    res.json({ token: signToken(publicUser), user: publicUser });
  }),
);

authRouter.get(
  '/me',
  asyncHandler(requireAuth),
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ user: req.user });
  }),
);
