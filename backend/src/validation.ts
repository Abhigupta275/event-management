import { z } from 'zod';
import { HttpError } from './http';

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email.').transform((email) => email.toLowerCase()),
  password: z.string().min(1, 'Password is required.'),
});

export const eventInputSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200, 'Title must be 200 characters or fewer.'),
  description: z.string().trim().min(1, 'Description is required.').max(5000, 'Description must be 5000 characters or fewer.'),
  startsAtLocal: z.string().trim().min(1, 'Start date and time is required.'),
  timezone: z.string().trim().min(1, 'Time zone is required.'),
  location: z.string().trim().min(1, 'Location is required.').max(300, 'Location must be 300 characters or fewer.'),
  capacity: z.coerce
    .number({ invalid_type_error: 'Capacity must be a positive whole number.' })
    .int('Capacity must be a whole number.')
    .positive('Capacity must be a positive number.'),
  status: z.enum(['draft', 'published', 'canceled'], {
    errorMap: () => ({ message: 'Status must be draft, published, or canceled.' }),
  }),
});

export type EventInput = z.infer<typeof eventInputSchema>;

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, result.error.issues.map((issue) => issue.message).join(' '));
  }
  return result.data;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function requireUuid(value: string, notFoundMessage: string): string {
  if (!UUID_PATTERN.test(value)) {
    throw new HttpError(404, notFoundMessage);
  }
  return value;
}
