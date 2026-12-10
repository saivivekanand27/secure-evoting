import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import pino from 'pino';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { redactPaths } from '../config/logger.js';
import { generateToken } from '../services/auth.service.js';
import { getIpHash, recordSecurityEvent } from '../services/security.service.js';

describe('security data privacy', () => {
  it('persists only an HMAC IP hash in the security event network field', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Privacy Test',
        voterId: 'PRIVACY-IP-001',
        email: 'privacy-ip@example.test',
        passwordHash: 'test-hash',
      },
    });
    const rawIp = '198.51.100.27';
    const hash = getIpHash(rawIp);
    await recordSecurityEvent({
      voterId: voter.id,
      type: 'LOGIN_FAILED',
      severity: 'WARNING',
      ipHash: hash,
    });

    const event = await prisma.securityEvent.findFirstOrThrow({ where: { voterId: voter.id } });
    expect(event.ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(event.ipHash).toBe(hash);
    expect(event.ipHash).not.toContain(rawIp);
  });

  it('does not expose risk scores or signal details to voters', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Privacy Assurance',
        voterId: 'PRIVACY-ASSURANCE-001',
        email: 'privacy-assurance@example.test',
        passwordHash: 'test-hash',
      },
    });
    const response = await request(createApp())
      .get('/api/auth/assurance')
      .set('Cookie', `token=${generateToken(voter.id, 'VOTER')}`);

    expect(response.status).toBe(200);
    expect(response.body.data).not.toHaveProperty('score');
    expect(response.body.data).not.toHaveProperty('riskScore');
    expect(response.body.data).not.toHaveProperty('signals');
    expect(JSON.stringify(response.body.data)).not.toMatch(
      /riskScore|risk assessment|contribution/i,
    );
  });

  it('redacts face frames, embeddings, authentication material, and identity fields from logs', async () => {
    const records: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        records.push(chunk.toString());
        callback();
      },
    });
    const testLogger = pino({
      level: 'info',
      redact: { paths: redactPaths, censor: '[REDACTED]' },
    }, destination);

    testLogger.info({
      req: {
        body: {
          frames: ['raw-frame-secret'],
          embeddings: ['raw-embedding-secret'],
          usable_embeddings: ['raw-template-secret'],
          password: 'raw-password-secret',
          code: 'raw-otp-secret',
        },
        headers: { cookie: 'raw-cookie-secret', authorization: 'raw-auth-secret' },
        ip: 'raw-ip-secret',
      },
      body: {
        frames: ['top-level-frame-secret'],
        embeddings: ['top-level-embedding-secret'],
        usable_embeddings: ['top-level-template-secret'],
      },
      email: 'raw-email@example.test',
      embedding: 'raw-single-embedding-secret',
    }, 'privacy regression');
    await new Promise<void>((resolve) => setImmediate(resolve));

    const serialized = records.join('');
    for (const secret of [
      'raw-frame-secret',
      'raw-embedding-secret',
      'raw-template-secret',
      'raw-password-secret',
      'raw-otp-secret',
      'raw-cookie-secret',
      'raw-auth-secret',
      'raw-ip-secret',
      'raw-email@example.test',
      'top-level-frame-secret',
      'top-level-embedding-secret',
      'top-level-template-secret',
      'raw-single-embedding-secret',
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).toContain('[REDACTED]');
    testLogger.flush();
  });
});
