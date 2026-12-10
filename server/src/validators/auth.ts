import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine((val) => /[A-Z]/.test(val), 'Password must contain at least one uppercase letter')
  .refine((val) => /[a-z]/.test(val), 'Password must contain at least one lowercase letter')
  .refine((val) => /[0-9]/.test(val), 'Password must contain at least one digit')
  .refine(
    (val) => /[^A-Za-z0-9]/.test(val),
    'Password must contain at least one special character',
  );

export const voterRegisterSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must not exceed 100 characters'),
  voterId: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9-]{6,20}$/,
      'Voter ID must be 6-20 characters and contain only letters, numbers, and hyphens',
    ),
  email: z.string().email('Invalid email address').transform((val) => val.toLowerCase()),
  password: passwordSchema,
});

export type VoterRegisterInput = z.infer<typeof voterRegisterSchema>;

export const voterLoginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or Voter ID is required'),
  password: z.string().min(1, 'Password is required'),
});

export type VoterLoginInput = z.infer<typeof voterLoginSchema>;

export const adminLoginSchema = z.object({
  email: z.string().email('Invalid email address').transform((val) => val.toLowerCase()),
  password: z.string().min(1, 'Password is required'),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
