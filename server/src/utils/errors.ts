export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(message: string, statusCode: number, code: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class AuthError extends AppError {
  constructor(message = 'Authentication failed') {
    super(message, 401, 'AUTH_ERROR');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists', details?: unknown) {
    super(message, 409, 'CONFLICT', details);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(message, 429, 'RATE_LIMITED');
  }
}

export class InvalidTransitionError extends AppError {
  constructor(message = 'This action is not allowed in the current state') {
    super(message, 409, 'INVALID_TRANSITION');
  }
}

export class BlockedError extends AppError {
  constructor(public readonly blockedUntil: Date) {
    super('Account is temporarily blocked', 423, 'ACCOUNT_TEMPORARILY_BLOCKED', { blockedUntil });
  }
}

export class DeliveryError extends AppError {
  constructor() {
    super('OTP delivery failed', 503, 'OTP_DELIVERY_FAILED');
  }
}

export class RiskEvaluationError extends AppError {
  constructor() {
    super('Risk evaluation is unavailable', 503, 'RISK_EVALUATION_FAILED');
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Required service is unavailable') {
    super(message, 503, 'SERVICE_UNAVAILABLE');
  }
}

