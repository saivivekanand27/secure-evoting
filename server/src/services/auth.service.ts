import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Response } from 'express';
import type { Voter, AdminUser } from '@prisma/client';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { AuthError, ConflictError } from '../utils/errors.js';
import type { VoterRegisterInput } from '../validators/auth.js';
import { recordSecurityEvent } from './security.service.js';

const BCRYPT_ROUNDS = 12;
// Precomputed dummy hash for timing-safe comparison when user not found
const DUMMY_HASH = bcrypt.hashSync('timing-safe-dummy-value-never-used', BCRYPT_ROUNDS);

type SafeVoter = Omit<Voter, 'passwordHash'>;
type SafeAdmin = Omit<AdminUser, 'passwordHash'>;

function omitHash(voter: Voter): SafeVoter;
function omitHash(admin: AdminUser): SafeAdmin;
function omitHash(entity: Voter | AdminUser): SafeVoter | SafeAdmin {
  const safe = Object.fromEntries(
    Object.entries(entity).filter(([key]) => key !== 'passwordHash'),
  );
  return safe as SafeVoter | SafeAdmin;
}

export async function registerVoter(data: VoterRegisterInput): Promise<SafeVoter> {
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  try {
    const voter = await prisma.voter.create({
      data: {
        fullName: data.fullName,
        voterId: data.voterId,
        email: data.email,
        passwordHash,
      },
    });

    return omitHash(voter);
  } catch (error: unknown) {
    // Catch Prisma unique constraint violation — don't reveal which field
    if (isPrismaUniqueError(error)) {
      throw new ConflictError('An account with these credentials already exists');
    }
    throw error;
  }
}

export async function loginVoter(
  identifier: string,
  password: string,
  ipHash: string | null = null,
): Promise<{ voter: SafeVoter; token: string }> {
  const voter = await prisma.voter.findFirst({
    where: {
      OR: [{ email: identifier.toLowerCase() }, { voterId: identifier }],
    },
  });

  if (!voter) {
    // Timing-safe: always perform bcrypt comparison even when user doesn't exist
    await bcrypt.compare(password, DUMMY_HASH);
    await recordSecurityEvent({ type: 'LOGIN_FAILED', severity: 'WARNING', ipHash, metadata: { reason: 'invalid_credentials' } });
    throw new AuthError('Invalid credentials');
  }

  const passwordValid = await bcrypt.compare(password, voter.passwordHash);
  if (!passwordValid) {
    await recordSecurityEvent({ voterId: voter.id, type: 'LOGIN_FAILED', severity: 'WARNING', ipHash, metadata: { reason: 'invalid_credentials' } });
    throw new AuthError('Invalid credentials');
  }

  if (voter.status !== 'ACTIVE') {
    await recordSecurityEvent({ voterId: voter.id, type: 'LOGIN_FAILED', severity: 'WARNING', ipHash, metadata: { reason: 'account_suspended' } });
    throw new AuthError('Account is suspended');
  }

  const token = generateToken(voter.id, 'VOTER');
  await recordSecurityEvent({ voterId: voter.id, type: 'LOGIN_SUCCESS', severity: 'INFO', ipHash });
  return { voter: omitHash(voter), token };
}

export async function loginAdmin(
  email: string,
  password: string,
  ipHash: string | null = null,
): Promise<{ admin: SafeAdmin; token: string }> {
  const admin = await prisma.adminUser.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!admin) {
    await bcrypt.compare(password, DUMMY_HASH);
    await recordSecurityEvent({ type: 'ADMIN_LOGIN_FAILED', severity: 'WARNING', ipHash, metadata: { reason: 'invalid_credentials' } });
    throw new AuthError('Invalid credentials');
  }

  const passwordValid = await bcrypt.compare(password, admin.passwordHash);
  if (!passwordValid) {
    await recordSecurityEvent({ type: 'ADMIN_LOGIN_FAILED', severity: 'WARNING', ipHash, metadata: { reason: 'invalid_credentials' } });
    throw new AuthError('Invalid credentials');
  }

  const token = generateToken(admin.id, 'ADMIN');
  return { admin: omitHash(admin), token };
}

export function generateToken(userId: string, role: 'VOTER' | 'ADMIN'): string {
  return jwt.sign({ sub: userId, role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as unknown as number,
  });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie('token', token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    domain: env.NODE_ENV === 'production' ? env.COOKIE_DOMAIN : undefined,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie('token', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
}

export async function getVoterById(id: string): Promise<SafeVoter | null> {
  const voter = await prisma.voter.findUnique({ where: { id } });
  return voter ? omitHash(voter) : null;
}

export async function getAdminById(id: string): Promise<SafeAdmin | null> {
  const admin = await prisma.adminUser.findUnique({ where: { id } });
  return admin ? omitHash(admin) : null;
}

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === 'P2002'
  );
}
