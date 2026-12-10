import express from 'express';
import request from 'supertest';

process.env.RATE_LIMIT_GLOBAL_MAX = '500';
process.env.RATE_LIMIT_WINDOW_MS = '900000';

const { globalLimiter } = await import('../middleware/rateLimiter.js');

describe('global rate limiter', () => {
  it('uses the configured shared request budget', async () => {
    const app = express();
    app.use(globalLimiter);
    app.get('/probe', (_req, res) => res.sendStatus(200));

    const response = await request(app).get('/probe');

    expect(response.status).toBe(200);
    expect(response.headers['ratelimit-policy']).toBe('500;w=900');
    expect(response.headers['ratelimit-remaining']).toBe('499');
  });
});
