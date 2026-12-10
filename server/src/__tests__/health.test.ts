import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';

describe('Health API', () => {
  it('should return healthy status with database connected', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.database).toBe('connected');
    expect(res.body.data).toHaveProperty('timestamp');
  });
});
