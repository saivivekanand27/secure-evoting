import { describe, it, expect } from 'vitest';
import {
  getPasswordStrength,
  getPasswordStrengthLabel,
  validateVoterId,
  registerSchema,
  voterLoginSchema,
  adminLoginSchema,
} from '@/lib/validation';

describe('Password Strength', () => {
  it('returns 0 for too-short password', () => {
    expect(getPasswordStrength('Ab1!')).toBe(0);
  });

  it('returns 4 for a fully strong password', () => {
    expect(getPasswordStrength('SecurePass1!')).toBe(4);
  });

  it('returns correct label for each strength level', () => {
    expect(getPasswordStrengthLabel(0).label).toBe('Too short');
    expect(getPasswordStrengthLabel(1).label).toBe('Weak');
    expect(getPasswordStrengthLabel(2).label).toBe('Fair');
    expect(getPasswordStrengthLabel(3).label).toBe('Good');
    expect(getPasswordStrengthLabel(4).label).toBe('Strong');
  });
});

describe('Voter ID Validation', () => {
  it('accepts valid voter IDs', () => {
    expect(validateVoterId('VOT-123456')).toBe(true);
    expect(validateVoterId('ABCDEF')).toBe(true);
    expect(validateVoterId('123456')).toBe(true);
    expect(validateVoterId('voter-id-20-chars!')).toBe(false);
  });

  it('rejects invalid voter IDs', () => {
    expect(validateVoterId('AB')).toBe(false);
    expect(validateVoterId('AB CD')).toBe(false);
    expect(validateVoterId('AB@CD')).toBe(false);
  });
});

describe('Register Schema', () => {
  const validData = {
    fullName: 'John Doe',
    voterId: 'VOT-123456',
    email: 'john@example.com',
    password: 'SecurePass1!',
    confirmPassword: 'SecurePass1!',
  };

  it('accepts valid registration data', () => {
    const result = registerSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it('rejects mismatched passwords', () => {
    const result = registerSchema.safeParse({ ...validData, confirmPassword: 'Different1!' });
    expect(result.success).toBe(false);
  });

  it('rejects weak passwords', () => {
    const result = registerSchema.safeParse({ ...validData, password: 'weak', confirmPassword: 'weak' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid email', () => {
    const result = registerSchema.safeParse({ ...validData, email: 'not-an-email' });
    expect(result.success).toBe(false);
  });
});

describe('Login Schemas', () => {
  it('voterLoginSchema accepts valid data', () => {
    expect(voterLoginSchema.safeParse({ identifier: 'john@example.com', password: 'pass' }).success).toBe(true);
  });

  it('voterLoginSchema rejects empty identifier', () => {
    expect(voterLoginSchema.safeParse({ identifier: '', password: 'pass' }).success).toBe(false);
  });

  it('adminLoginSchema accepts valid data', () => {
    expect(adminLoginSchema.safeParse({ email: 'admin@evoting.com', password: 'pass' }).success).toBe(true);
  });

  it('adminLoginSchema rejects invalid email', () => {
    expect(adminLoginSchema.safeParse({ email: 'not-email', password: 'pass' }).success).toBe(false);
  });
});
