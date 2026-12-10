import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

interface ErrorResponseBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    stack?: string;
  };
}

export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction): void {
  void req;
  void next;
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let details: unknown = undefined;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Validation failed';
    details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
  } else if (isPrismaUniqueConstraintError(err)) {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'A resource with these credentials already exists';
  }

  if (statusCode >= 500) {
    logger.error({ err, statusCode, code }, 'Server error');
  } else {
    logger.warn({ statusCode, code, message }, 'Client error');
  }

  const body: ErrorResponseBody = {
    success: false,
    error: {
      code,
      message,
      details,
    },
  };

  if (env.NODE_ENV === 'development' && err.stack) {
    body.error.stack = err.stack;
  }

  res.status(statusCode).json(body);
}

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: string }).code === 'P2002'
  );
}
