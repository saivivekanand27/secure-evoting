import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { generateToken } from '../services/auth.service.js';
import { getExtendedDashboard } from '../services/adminPhase2.service.js';
import { systemClock } from '../lib/clock.js';

async function adminCookie() {
  const admin = await prisma.adminUser.create({
    data: {
      fullName: 'Security Admin',
      email: 'security-admin@example.test',
      passwordHash: 'test-hash',
    },
  });
  return `token=${generateToken(admin.id, 'ADMIN')}`;
}

describe('admin security monitoring', () => {
  it('feeds suspicious-event and risk KPI cards from database aggregates', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Dashboard Risk Voter',
        voterId: 'DASHBOARD-RISK-001',
        email: 'dashboard-risk@example.test',
        passwordHash: 'test-hash',
      },
    });
    await prisma.securityEvent.create({
      data: { voterId: voter.id, type: 'RISK_ELEVATED', severity: 'WARNING' },
    });
    await prisma.riskAssessment.create({
      data: {
        voterId: voter.id,
        context: 'OTP_VERIFY',
        score: 60,
        level: 'HIGH',
        action: 'BLOCK',
        signals: [],
      },
    });

    const dashboard = await getExtendedDashboard(systemClock);
    expect(dashboard.suspiciousEvents24h).toBe(1);
    expect(dashboard.riskDistribution24h).toEqual({ LOW: 0, MEDIUM: 0, HIGH: 1 });
  });

  it('lists security events, account blocks, and risk assessments', async () => {
    const cookie = await adminCookie();
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Security Voter',
        voterId: 'SECURITY-VOTER-001',
        email: 'security-voter@example.test',
        passwordHash: 'test-hash',
      },
    });
    const assessment = await prisma.riskAssessment.create({
      data: {
        voterId: voter.id,
        context: 'OTP_VERIFY',
        score: 60,
        level: 'HIGH',
        action: 'BLOCK',
        signals: [],
      },
    });
    await prisma.accountBlock.create({
      data: {
        voterId: voter.id,
        reason: 'high risk',
        riskAssessmentId: assessment.id,
        blockedAt: new Date(),
        blockedUntil: new Date(Date.now() + 60_000),
      },
    });
    await prisma.securityEvent.create({
      data: {
        voterId: voter.id,
        type: 'ACCOUNT_BLOCKED',
        severity: 'CRITICAL',
        ipHash: 'a'.repeat(64),
      },
    });

    const events = await request(createApp())
      .get('/api/admin/security-events')
      .set('Cookie', cookie);
    const blocks = await request(createApp())
      .get('/api/admin/security/blocks')
      .set('Cookie', cookie);
    const assessments = await request(createApp())
      .get('/api/admin/risk-assessments')
      .set('Cookie', cookie);

    expect(events.status).toBe(200);
    expect(events.body.data.items[0].ipHash).toBe('a'.repeat(64));
    expect(blocks.status).toBe(200);
    expect(blocks.body.data.items[0].active).toBe(true);
    expect(assessments.status).toBe(200);
    expect(assessments.body.data.items[0]).toMatchObject({ score: 60, level: 'HIGH' });
  });

  it('requires an unblock note and persists the audited note', async () => {
    const cookie = await adminCookie();
    const adminId = await prisma.adminUser.findFirstOrThrow({
      where: { email: 'security-admin@example.test' },
    });
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Blocked Voter',
        voterId: 'SECURITY-UNBLOCK-001',
        email: 'security-unblock@example.test',
        passwordHash: 'test-hash',
      },
    });
    const assessment = await prisma.riskAssessment.create({
      data: {
        voterId: voter.id,
        context: 'OTP_VERIFY',
        score: 60,
        level: 'HIGH',
        action: 'BLOCK',
        signals: [],
      },
    });
    const block = await prisma.accountBlock.create({
      data: {
        voterId: voter.id,
        reason: 'high risk',
        riskAssessmentId: assessment.id,
        blockedAt: new Date(),
        blockedUntil: new Date(Date.now() + 60_000),
      },
    });

    const missingNote = await request(createApp())
      .post(`/api/admin/voters/${voter.id}/unblock`)
      .set('Cookie', cookie)
      .send({});
    expect(missingNote.status).toBe(400);

    const response = await request(createApp())
      .post(`/api/admin/voters/${voter.id}/unblock`)
      .set('Cookie', cookie)
      .send({ note: 'Verified identity with support' });

    expect(response.status).toBe(200);
    const updated = await prisma.accountBlock.findUniqueOrThrow({ where: { id: block.id } });
    expect(updated).toMatchObject({
      liftedById: adminId.id,
      liftNote: 'Verified identity with support',
    });
    expect(
      await prisma.adminAuditLog.count({
        where: { adminId: adminId.id, action: 'voter.unblock', entityId: voter.id },
      }),
    ).toBe(1);
    expect(
      await prisma.securityEvent.count({ where: { voterId: voter.id, type: 'ACCOUNT_UNBLOCKED' } }),
    ).toBe(1);
  });
});
