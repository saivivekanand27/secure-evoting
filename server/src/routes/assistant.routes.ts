import express, { Router, type ErrorRequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import type { IAssistantService } from '../assistant/assistantProvider.js';

const assistantMessageSchema = z.object({
  message: z.string().trim().min(1).max(500),
  sessionId: z.string().uuid().optional(),
}).strict();

interface AssistantRateLimitOptions {
  windowMs?: number;
  max?: number;
}

export function createAssistantRouter(
  assistantService: IAssistantService,
  options: AssistantRateLimitOptions = {},
) {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const assistantLimiter = rateLimit({
    windowMs: options.windowMs ?? env.ASSISTANT_RATE_LIMIT_WINDOW_MS,
    limit: options.max ?? env.ASSISTANT_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many assistant requests. Please try again later.' },
    },
  });

  router.post('/message', assistantLimiter, express.json({ limit: '8kb' }), async (req, res) => {
    const parsed = assistantMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Provide a message of up to 500 characters and an optional UUID sessionId.',
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
      return;
    }

    try {
      const data = await assistantService.respond(parsed.data.message, parsed.data.sessionId);
      res.status(200).json({ success: true, data });
    } catch {
      res.status(503).json({
        success: false,
        error: { code: 'ASSISTANT_UNAVAILABLE', message: 'The help assistant is temporarily unavailable.' },
      });
    }
  });

  const safeParserErrorHandler: ErrorRequestHandler = (_error, _req, res, next) => {
    void next;
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_JSON', message: 'The assistant request body must be valid JSON.' },
    });
  };
  router.use(safeParserErrorHandler);

  return router;
}
