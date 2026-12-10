import { describe, expect, it } from 'vitest';
import { prisma } from '../config/database.js';
import type { IClock } from '../lib/clock.js';
import { FakeMailer } from '../lib/mailer.js';
import { createSingleBlock } from '../services/riskGate.service.js';

async function createHighAssessment(suffix: string) {
  const voter = await prisma.voter.create({
    data: {
      fullName: `Block ${suffix}`,
      voterId: `BLOCK-${suffix}`,
      email: `block-${suffix.toLowerCase()}@example.test`,
      passwordHash: 'test-hash',
    },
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
  return voter;
}

describe('high-risk account blocks', () => {
  it('creates one active block and sends one alert under concurrent evaluations', async () => {
    const voter = await createHighAssessment('CONCURRENT');
    const mailer = new FakeMailer();

    await Promise.all(
      Array.from({ length: 10 }, () =>
        createSingleBlock(
          voter.id,
          'hashed-ip',
          'OTP_VERIFY',
          { now: () => new Date() },
          mailer,
        ).catch(() => undefined),
      ),
    );

    expect(await prisma.accountBlock.count({ where: { voterId: voter.id, liftedAt: null } })).toBe(
      1,
    );
    expect(
      await prisma.securityEvent.count({ where: { voterId: voter.id, type: 'ACCOUNT_BLOCKED' } }),
    ).toBe(1);
    expect(
      await prisma.securityEvent.count({
        where: { voterId: voter.id, type: 'SECURITY_ALERT_SENT' },
      }),
    ).toBe(1);
    expect(mailer.alerts).toHaveLength(1);
  });

  it('doubles consecutive block duration and caps it at 24 hours', async () => {
    const voter = await createHighAssessment('ESCALATION');
    const mailer = new FakeMailer();
    let instant = new Date();
    const clock: IClock = { now: () => new Date(instant) };
    const expectedMinutes = [15, 30, 60, 120, 240, 480, 960, 1440];

    for (const minutes of expectedMinutes) {
      await createSingleBlock(voter.id, null, 'OTP_VERIFY', clock, mailer).catch(() => undefined);
      const block = await prisma.accountBlock.findFirstOrThrow({
        where: { voterId: voter.id },
        orderBy: { blockedAt: 'desc' },
      });
      expect(block.blockedUntil.getTime() - block.blockedAt.getTime()).toBe(minutes * 60_000);
      instant = new Date(block.blockedUntil.getTime() + 1);
    }

    expect(mailer.alerts).toHaveLength(expectedMinutes.length);
  });
});
