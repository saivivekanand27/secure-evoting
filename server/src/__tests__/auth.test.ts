import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../app.js';
import { prisma } from '../config/database.js';

const VALID_VOTER = {
  fullName: 'John Doe',
  voterId: 'VOT-123456',
  email: 'john@example.com',
  password: 'SecurePass1!',
};

const ADMIN_DATA = {
  fullName: 'System Administrator',
  email: 'admin@evoting.com',
  password: 'Admin@123456',
};

async function seedAdmin() {
  const passwordHash = await bcrypt.hash(ADMIN_DATA.password, 12);
  return prisma.adminUser.create({
    data: {
      fullName: ADMIN_DATA.fullName,
      email: ADMIN_DATA.email,
      passwordHash,
    },
  });
}

async function registerAndLoginVoter() {
  const registration = await request(app).post('/api/auth/voter/register').send(VALID_VOTER);
  expect(registration.status, JSON.stringify(registration.body)).toBe(201);
  const res = await request(app)
    .post('/api/auth/voter/login')
    .send({ identifier: VALID_VOTER.email, password: VALID_VOTER.password });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res;
}

describe('Auth API', () => {
  describe('POST /api/auth/voter/register', () => {
    it('should register a voter successfully', async () => {
      const res = await request(app).post('/api/auth/voter/register').send(VALID_VOTER);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.fullName).toBe(VALID_VOTER.fullName);
      expect(res.body.data.voterId).toBe(VALID_VOTER.voterId);
      expect(res.body.data.email).toBe(VALID_VOTER.email);
      expect(res.body.data).not.toHaveProperty('passwordHash');
    });

    it('should return 409 for duplicate registration', async () => {
      await request(app).post('/api/auth/voter/register').send(VALID_VOTER);
      const res = await request(app).post('/api/auth/voter/register').send(VALID_VOTER);

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('should return 400 for weak password', async () => {
      const res = await request(app)
        .post('/api/auth/voter/register')
        .send({ ...VALID_VOTER, password: 'weak' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for invalid voter ID format', async () => {
      const res = await request(app)
        .post('/api/auth/voter/register')
        .send({ ...VALID_VOTER, voterId: 'ab' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/auth/voter/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/voter/register').send(VALID_VOTER);
    });

    it('should login successfully and set httpOnly cookie', async () => {
      const res = await request(app)
        .post('/api/auth/voter/login')
        .send({ identifier: VALID_VOTER.email, password: VALID_VOTER.password });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.role).toBe('VOTER');
      expect(res.body.data).not.toHaveProperty('passwordHash');

      // Verify cookie flags
      const setCookie = res.headers['set-cookie'];
      expect(setCookie).toBeDefined();
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      expect(cookieStr).toContain('HttpOnly');
      expect(cookieStr).toContain('SameSite=Lax');
    });

    it('should login with voter ID as identifier', async () => {
      const res = await request(app)
        .post('/api/auth/voter/login')
        .send({ identifier: VALID_VOTER.voterId, password: VALID_VOTER.password });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should return 401 with generic message for wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/voter/login')
        .send({ identifier: VALID_VOTER.email, password: 'WrongPass1!' });

      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid credentials');
    });

    it('should return 401 with same generic message for non-existent user', async () => {
      const res = await request(app)
        .post('/api/auth/voter/login')
        .send({ identifier: 'nonexistent@example.com', password: 'SomePass1!' });

      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid credentials');
    });

    it('uses the same cost-12 bcrypt comparison path for existing and missing voters', async () => {
      const compare = vi.spyOn(bcrypt, 'compare');
      try {
        await request(app)
          .post('/api/auth/voter/login')
          .send({ identifier: VALID_VOTER.email, password: 'WrongPass1!' });
        await request(app)
          .post('/api/auth/voter/login')
          .send({ identifier: 'absent@example.com', password: 'WrongPass1!' });

        expect(compare).toHaveBeenCalledTimes(2);
        expect(compare.mock.calls.map((call) => bcrypt.getRounds(call[1]))).toEqual([12, 12]);
      } finally {
        compare.mockRestore();
      }
    });
  });

  describe('POST /api/auth/admin/login', () => {
    beforeEach(async () => {
      await seedAdmin();
    });

    it('should login admin successfully', async () => {
      const res = await request(app)
        .post('/api/auth/admin/login')
        .send({ email: ADMIN_DATA.email, password: ADMIN_DATA.password });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.role).toBe('ADMIN');
      expect(res.body.data).not.toHaveProperty('passwordHash');
    });
  });

  describe('POST /api/auth/logout', () => {
    it('should clear auth cookie on logout', async () => {
      const loginRes = await registerAndLoginVoter();
      const cookies = loginRes.headers['set-cookie'];
      const cookie = Array.isArray(cookies) ? cookies[0] : cookies;
      expect(cookie).toBeDefined();

      const res = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', cookie!.split(';', 1)[0]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return current user when authenticated', async () => {
      const loginRes = await registerAndLoginVoter();
      const cookies = loginRes.headers['set-cookie'];
      const cookie = Array.isArray(cookies) ? cookies[0] : cookies;
      expect(cookie).toBeDefined();

      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', cookie!.split(';', 1)[0]);

      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.email).toBe(VALID_VOTER.email);
      expect(res.body.data.role).toBe('VOTER');
    });

    it('should return 401 when not authenticated', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });
});
