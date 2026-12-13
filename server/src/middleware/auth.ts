
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/database.js';
import { AuthError, ForbiddenError } from '../utils/errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: {
      id: string;
      role: 'VOTER' | 'ADMIN';
    };
  }
}

interface JwtPayload {
  sub: string;
  role: 'VOTER' | 'ADMIN';
}

export function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  // Support both cookie-based and Bearer token authentication
  const authHeader = req.headers.authorization;

  const bearerToken =
    authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;

  const token = req.cookies?.token || bearerToken;

  if (!token) {
    next(new AuthError('Authentication required'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;

    if (!decoded.sub || !['VOTER', 'ADMIN'].includes(decoded.role)) {
      next(new AuthError('Invalid token payload'));
      return;
    }

    req.user = {
      id: decoded.sub,
      role: decoded.role,
    };

    next();
  } catch {
    next(new AuthError('Invalid or expired token'));
  }
}

export function requireRole(...roles: Array<'VOTER' | 'ADMIN'>) {
  return async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user) {
        throw new AuthError('Authentication required');
      }

      if (!roles.includes(req.user.role)) {
        throw new ForbiddenError(
          'You do not have permission to access this resource'
        );
      }

      // Re-check database to ensure account still exists and is active
      if (req.user.role === 'VOTER') {
        const voter = await prisma.voter.findUnique({
          where: { id: req.user.id },
          select: { id: true, status: true },
        });

        if (!voter) {
          throw new AuthError('Account no longer exists');
        }

        if (voter.status !== 'ACTIVE') {
          throw new AuthError('Account is suspended');
        }
      } else if (req.user.role === 'ADMIN') {
        const admin = await prisma.adminUser.findUnique({
          where: { id: req.user.id },
          select: { id: true },
        });

        if (!admin) {
          throw new AuthError('Account no longer exists');
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
