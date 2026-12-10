import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './env.js';

export const redactPaths = [
  'req.body',
  'body',
  'res.body',
  'req.headers.cookie',
  'req.headers.authorization',
  'body.password',
  'body.passwordHash',
  'body.frames',
  'body.embeddings',
  'body.usable_embeddings',
  'body.templates',
  'req.body.frames',
  'req.body.embeddings',
  'req.body.usable_embeddings',
  'req.body.templates',
  'similarity',
  'body.code',
  'body.otp',
  'body.codeHash',
  'code',
  'otp',
  'codeHash',
  'email',
  'ip',
  'req.ip',
  'embedding',
  'usable_embeddings',
  'frames',
  'embeddings',
  'templates',
];

function getLogLevel(): string {
  if (env.NODE_ENV === 'test') return 'silent';
  if (env.NODE_ENV === 'development') return 'debug';
  return 'info';
}

const transport =
  env.NODE_ENV === 'development'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined;

export const logger = pino({
  level: getLogLevel(),
  transport,
  redact: {
    paths: redactPaths,
    censor: '[REDACTED]',
  },
});

export const httpLogger = pinoHttp({
  logger,
  redact: {
    paths: redactPaths,
    censor: '[REDACTED]',
  },
  customLogLevel: (_req, res, err) => {
    if (res.statusCode >= 500 || err) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  customSuccessMessage: (req, res) => {
    return `${req.method} ${req.url} ${res.statusCode}`;
  },
  customErrorMessage: (req, _res, err) => {
    return `${req.method} ${req.url} failed: ${err.message}`;
  },
});
