import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_RULES = [
  { label: 'At least one uppercase letter', test: (pw: string) => /[A-Z]/.test(pw) },
  { label: 'At least one lowercase letter', test: (pw: string) => /[a-z]/.test(pw) },
  { label: 'At least one digit', test: (pw: string) => /[0-9]/.test(pw) },
  { label: 'At least one special character', test: (pw: string) => /[^A-Za-z0-9]/.test(pw) },
] as const;

export const VOTER_ID_PATTERN = /^[A-Za-z0-9-]{6,20}$/;

export function getPasswordStrength(password: string): number {
  if (password.length < PASSWORD_MIN_LENGTH) return 0;
  return PASSWORD_RULES.reduce((score, rule) => score + (rule.test(password) ? 1 : 0), 0);
}

export function getPasswordStrengthLabel(strength: number): {
  label: string;
  color: string;
} {
  switch (strength) {
    case 0:
      return { label: 'Too short', color: 'bg-slate-200' };
    case 1:
      return { label: 'Weak', color: 'bg-danger-500' };
    case 2:
      return { label: 'Fair', color: 'bg-highlight-500' };
    case 3:
      return { label: 'Good', color: 'bg-primary-500' };
    case 4:
      return { label: 'Strong', color: 'bg-accent-500' };
    default:
      return { label: '', color: 'bg-slate-200' };
  }
}

export function validateVoterId(id: string): boolean {
  return VOTER_ID_PATTERN.test(id);
}

const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine((val) => /[A-Z]/.test(val), 'Must contain an uppercase letter')
  .refine((val) => /[a-z]/.test(val), 'Must contain a lowercase letter')
  .refine((val) => /[0-9]/.test(val), 'Must contain a digit')
  .refine((val) => /[^A-Za-z0-9]/.test(val), 'Must contain a special character');

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must not exceed 100 characters'),
    voterId: z
      .string()
      .trim()
      .regex(VOTER_ID_PATTERN, 'Voter ID must be 6-20 characters (letters, numbers, hyphens)'),
    email: z.string().email('Invalid email address'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;

export const voterLoginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or Voter ID is required'),
  password: z.string().min(1, 'Password is required'),
});

export type VoterLoginFormData = z.infer<typeof voterLoginSchema>;

export const adminLoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export type AdminLoginFormData = z.infer<typeof adminLoginSchema>;
