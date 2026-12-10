import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SKIP_PATHS = ['/api/health'];

export function csrfCheck(req: Request, _res: Response, next: NextFunction): void {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    next();
    return;
  }

  if (SKIP_PATHS.some((path) => req.path.startsWith(path))) {
    next();
    return;
  }

  // In development/test, allow requests without Origin header (e.g., Postman, curl, tests)
  if (env.NODE_ENV !== 'production') {
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }
    // If Origin IS present in dev, still validate it
    if (origin === env.CLIENT_URL) {
      next();
      return;
    }
    throw new ForbiddenError('Invalid request origin');
  }

  // Production: strict Origin check
  const origin = req.headers.origin;

  if (origin) {
    if (origin !== env.CLIENT_URL) {
      throw new ForbiddenError('Invalid request origin');
    }
    next();
    return;
  }

  // Fallback: check Referer header
  const referer = req.headers.referer;
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      const clientUrl = new URL(env.CLIENT_URL);
      if (refererUrl.origin === clientUrl.origin) {
        next();
        return;
      }
    } catch {
      // Invalid referer URL — reject
    }
  }

  throw new ForbiddenError('Invalid request origin');
}
