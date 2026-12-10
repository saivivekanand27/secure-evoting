import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { IClock } from '../lib/clock.js';
import { riskGate } from '../services/riskGate.service.js';

export type RiskGateContext =
  'FACE_CHALLENGE' | 'FACE_VERIFY' | 'OTP_SEND' | 'OTP_VERIFY' | 'GRANT';
export type RiskGateHandler = RequestHandler & { riskGateContext: RiskGateContext };

export function riskGateMiddleware(context: RiskGateContext): RiskGateHandler {
  const middleware: RequestHandler = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      await riskGate(req, context, req.app.locals.clock as IClock);
      next();
    } catch (error) {
      next(error);
    }
  };
  Object.defineProperty(middleware, 'riskGateContext', { value: context });
  return middleware as RiskGateHandler;
}
