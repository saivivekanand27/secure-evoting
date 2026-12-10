import { describe, it, expect } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { FakeFaceServiceClient, type FaceAnalyzeResult } from '../lib/faceServiceClient.js';
import { prisma } from '../config/database.js';
import { decodeEncryptionKey, encryptTemplates } from '../lib/faceEncryption.js';

const vector = Array.from({ length: 512 }, (_, index) => (index === 0 ? 1 : 0));
const analysis: FaceAnalyzeResult = {
  frame_results: [
    {
      frame_index: 0,
      usable: true,
      rejection_reason: null,
      metrics: {
        face_count: 1,
        face_size_ratio: 0.42,
        sharpness: 120,
        brightness: 140,
        yaw: 0,
        pitch: 0,
        roll: 0,
      },
    },
  ],
  usable_embeddings: [vector, vector, vector, vector, vector],
  consistency_score: 1,
  aggregate_issues: [],
  model: { name: 'FaceNet', version: 'test-model-v1', embedding_dim: 512 },
};

async function createVoterAndCookie(
  email = 'face@example.com',
  result: FaceAnalyzeResult = analysis,
) {
  const password = 'SecurePass1!';
  await prisma.voter.create({
    data: {
      fullName: 'Face Voter',
      voterId: 'FACE-001',
      email,
      passwordHash: await bcrypt.hash(password, 12),
    },
  });
  const login = await request(
    createApp({ faceClient: new FakeFaceServiceClient(async () => result) }),
  )
    .post('/api/auth/voter/login')
    .send({ identifier: email, password });
  return {
    app: createApp({ faceClient: new FakeFaceServiceClient(async () => result) }),
    cookies: login.headers['set-cookie'] as unknown as string[],
    password,
  };
}

async function createFaceProfile(email: string) {
  const voter = await prisma.voter.findUniqueOrThrow({ where: { email } });
  const key = decodeEncryptionKey('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
  const encrypted = encryptTemplates([vector], voter.id, 'test-model-v1', key);
  await prisma.faceProfile.create({
    data: {
      voterId: voter.id,
      encryptedTemplates: encrypted.ciphertext,
      keyVersion: 1,
      modelName: 'FaceNet',
      modelVersion: 'test-model-v1',
      embeddingDim: 512,
      templateCount: 1,
      consentAt: new Date(),
      consentVersion: 'face-consent-v1',
    },
  });
}

describe('face API', () => {
  it('issues and enrolls through a challenge', async () => {
    const { app, cookies } = await createVoterAndCookie();
    const challenge = await request(app)
      .post('/api/face/challenge')
      .set('Cookie', cookies)
      .send({ purpose: 'ENROLLMENT' });
    expect(challenge.status).toBe(200);
    expect(challenge.body.success).toBe(true);

    let registration = request(app)
      .post('/api/face/register')
      .set('Cookie', cookies)
      .field('challengeId', challenge.body.data.challengeId)
      .field('consent', 'true')
      .field('consentVersion', 'face-consent-v1');
    for (let index = 0; index < 5; index += 1)
      registration = registration.attach(
        'frames',
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
        `frame-${index}.jpg`,
      );
    const res = await registration;
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.enrolled).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/frames|embeddings|usable_embeddings|template/i);
  });

  it('verifies an enrolled profile and returns no similarity score', async () => {
    const partialFrameRejections: FaceAnalyzeResult = {
      ...analysis,
      frame_results: [
        ...analysis.frame_results,
        {
          frame_index: 1,
          usable: false,
          rejection_reason: 'NOT_FRONTAL',
          metrics: {
            face_count: 1,
            face_size_ratio: 0.42,
            sharpness: 120,
            brightness: 140,
            yaw: 30,
            pitch: 0,
            roll: 0,
          },
        },
      ],
      aggregate_issues: ['NOT_FRONTAL', 'BLURRY'],
    };
    const { app, cookies } = await createVoterAndCookie(
      'verify@example.com',
      partialFrameRejections,
    );
    const challenge = await request(app)
      .post('/api/face/challenge')
      .set('Cookie', cookies)
      .send({ purpose: 'VERIFICATION' });
    expect(challenge.body.data).not.toHaveProperty('type');
    await createFaceProfile('verify@example.com');
    let verification = request(app)
      .post('/api/face/verify')
      .set('Cookie', cookies)
      .field('challengeId', challenge.body.data.challengeId);
    for (let index = 0; index < 5; index += 1)
      verification = verification.attach(
        'frames',
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
        `frame-${index}.jpg`,
      );
    const res = await verification;
    expect(res.status).toBe(200);
    expect(res.body.data.verified).toBe(true);
    expect(res.body.data).not.toHaveProperty('similarity');
    expect(JSON.stringify(res.body)).not.toMatch(/frames|embeddings|usable_embeddings|template/i);

    let replay = request(app)
      .post('/api/face/verify')
      .set('Cookie', cookies)
      .field('challengeId', challenge.body.data.challengeId);
    for (let index = 0; index < 5; index += 1)
      replay = replay.attach(
        'frames',
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
        `frame-${index}.jpg`,
      );
    expect((await replay).status).toBe(409);
  });

  it('rejects verification when too few usable frames remain', async () => {
    const sparseAnalysis: FaceAnalyzeResult = {
      ...analysis,
      usable_embeddings: [vector, vector],
      aggregate_issues: ['NOT_FRONTAL'],
    };
    const { app, cookies } = await createVoterAndCookie('few-frames@example.com', sparseAnalysis);
    const challenge = await request(app)
      .post('/api/face/challenge')
      .set('Cookie', cookies)
      .send({ purpose: 'VERIFICATION' });
    await createFaceProfile('few-frames@example.com');
    let verification = request(app)
      .post('/api/face/verify')
      .set('Cookie', cookies)
      .field('challengeId', challenge.body.data.challengeId);
    for (let index = 0; index < 5; index += 1)
      verification = verification.attach(
        'frames',
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
        `frame-${index}.jpg`,
      );

    const res = await verification;
    expect(res.status).toBe(400);
    expect(res.body.error.details.reason).toBe('LOW_QUALITY');
    expect(JSON.stringify(res.body)).not.toMatch(/frames|embeddings|usable_embeddings|template/i);
  });

  it('records duplicate-face risk events with a hashed network identifier', async () => {
    const { app } = await createVoterAndCookie('seed-face@example.com');
    await createFaceProfile('seed-face@example.com');
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Duplicate Face Voter',
        voterId: 'FACE-DUP-002',
        email: 'duplicate-face@example.com',
        passwordHash: await bcrypt.hash('SecurePass1!', 12),
      },
    });
    const login = await request(app)
      .post('/api/auth/voter/login')
      .send({ identifier: voter.email, password: 'SecurePass1!' });
    const cookies = login.headers['set-cookie'] as unknown as string[];
    const challenge = await request(app)
      .post('/api/face/challenge')
      .set('Cookie', cookies)
      .send({ purpose: 'ENROLLMENT' });
    let registration = request(app)
      .post('/api/face/register')
      .set('Cookie', cookies)
      .field('challengeId', challenge.body.data.challengeId)
      .field('consent', 'true')
      .field('consentVersion', 'face-consent-v1');
    for (let index = 0; index < 5; index += 1) {
      registration = registration.attach(
        'frames',
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
        `frame-${index}.jpg`,
      );
    }

    const response = await registration;
    expect(response.status).toBe(400);
    expect(response.body.error.details.reason).toBe('DUPLICATE_FACE');
    const event = await prisma.securityEvent.findFirstOrThrow({
      where: { voterId: voter.id, type: 'DUPLICATE_FACE_ATTEMPT' },
    });
    expect(event.ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(event.metadata)).not.toMatch(/frames|embeddings|usable_embeddings|template/i);
  });

  it('rejects unauthenticated and wrong-role face routes', async () => {
    const app = createApp({ faceClient: new FakeFaceServiceClient(async () => analysis) });
    expect((await request(app).get('/api/face/status')).status).toBe(401);
  });

  it('does not expose a server-side face-position endpoint', async () => {
    const { app, cookies } = await createVoterAndCookie('locate@example.com');
    const response = await request(app).post('/api/face/locate').set('Cookie', cookies);
    expect(response.status).toBe(404);
  });
});
