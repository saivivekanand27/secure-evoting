import { describe, it, expect } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../app.js';
import { prisma } from '../config/database.js';

const VOTER_DATA = {
  fullName: 'Jane Smith',
  voterId: 'VOT-RBAC01',
  email: 'jane@example.com',
  password: 'SecurePass1!',
};

const ADMIN_DATA = {
  fullName: 'Admin User',
  email: 'admin@evoting.com',
  password: 'Admin@123456',
};

async function getVoterCookies() {
  await request(app).post('/api/auth/voter/register').send(VOTER_DATA);
  const res = await request(app)
    .post('/api/auth/voter/login')
    .send({ identifier: VOTER_DATA.email, password: VOTER_DATA.password });
  const cookies = res.headers['set-cookie'];
  return Array.isArray(cookies) ? cookies : [cookies!];
}

async function getAdminCookies() {
  const passwordHash = await bcrypt.hash(ADMIN_DATA.password, 12);
  await prisma.adminUser.create({
    data: { fullName: ADMIN_DATA.fullName, email: ADMIN_DATA.email, passwordHash },
  });
  const res = await request(app)
    .post('/api/auth/admin/login')
    .send({ email: ADMIN_DATA.email, password: ADMIN_DATA.password });
  const cookies = res.headers['set-cookie'];
  return Array.isArray(cookies) ? cookies : [cookies!];
}

describe('RBAC', () => {
  describe('Role isolation', () => {
    it('should deny voter access to admin dashboard', async () => {
      const cookies = await getVoterCookies();
      const res = await request(app).get('/api/admin/dashboard-summary').set('Cookie', cookies);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should deny admin access to voter dashboard', async () => {
      const cookies = await getAdminCookies();
      const res = await request(app).get('/api/voter/dashboard-summary').set('Cookie', cookies);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('Unauthenticated access', () => {
    it('should deny unauthenticated access to voter dashboard', async () => {
      const res = await request(app).get('/api/voter/dashboard-summary');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_ERROR');
    });

    it('should deny unauthenticated access to admin dashboard', async () => {
      const res = await request(app).get('/api/admin/dashboard-summary');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_ERROR');
    });
  });

  describe('Suspended voter', () => {
    it('should reject suspended voter on protected route access', async () => {
      // Register and login voter
      const cookies = await getVoterCookies();

      // Suspend the voter directly in DB
      await prisma.voter.update({
        where: { email: VOTER_DATA.email },
        data: { status: 'SUSPENDED' },
      });

      // Try to access protected route with existing token
      const res = await request(app).get('/api/voter/dashboard-summary').set('Cookie', cookies);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_ERROR');
    });
  });

  describe('Valid access', () => {
    it('should allow voter to access voter dashboard', async () => {
      const cookies = await getVoterCookies();
      const res = await request(app).get('/api/voter/dashboard-summary').set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(VOTER_DATA.email);
    });

    it('should allow admin to access admin dashboard with real data', async () => {
      // Register some voters first
      await request(app).post('/api/auth/voter/register').send(VOTER_DATA);

      const cookies = await getAdminCookies();
      const res = await request(app).get('/api/admin/dashboard-summary').set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalVoters).toBeGreaterThanOrEqual(1);
      expect(res.body.data).toHaveProperty('activeVoters');
      expect(res.body.data).toHaveProperty('suspendedVoters');
    });
  });
});
