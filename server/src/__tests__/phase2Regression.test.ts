import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { systemClock } from '../lib/clock.js';
import type { IStorageService } from '../lib/storageService.js';
import { generateToken } from '../services/auth.service.js';
import {
  createCandidate,
  deleteCandidate,
  deleteCandidatePhoto,
  reorderCandidates,
  setCandidatePhoto,
  updateCandidate,
} from '../services/candidate.service.js';
import { createElection, deleteElection, listAdminElections, transitionElection, updateElection } from '../services/election.service.js';
import { addEligibleVoters, removeEligibleVoter } from '../services/eligibility.service.js';

class MemoryStorage implements IStorageService {
  private readonly files = new Map<string, { buffer: Buffer; mime: string }>();

  async put(key: string, buffer: Buffer, mime: string) {
    this.files.set(key, { buffer, mime });
  }

  async get(key: string) {
    const file = this.files.get(key);
    if (!file) throw new Error('Stored photo not found');
    return file;
  }

  async delete(key: string) {
    this.files.delete(key);
  }

  get size() {
    return this.files.size;
  }
}

async function createAdmin(email = 'phase2-admin@example.test') {
  return prisma.adminUser.create({
    data: { fullName: 'Phase 2 Admin', email, passwordHash: 'test-password-hash' },
  });
}

async function createVoter(email = 'phase2-voter@example.test') {
  return prisma.voter.create({
    data: {
      fullName: 'Phase 2 Voter',
      voterId: `P2-${Math.random().toString(36).slice(2, 10)}`,
      email,
      passwordHash: 'test-password-hash',
    },
  });
}

async function createDraftElection(adminId: string, title: string) {
  const now = Date.now();
  return createElection(adminId, {
    title,
    startTime: new Date(now + 60 * 60_000).toISOString(),
    endTime: new Date(now + 2 * 60 * 60_000).toISOString(),
  }, systemClock);
}

describe('Phase 2 election administration regressions', () => {
  it('serializes concurrent edits and writes privacy-safe audit entries', async () => {
    const admin = await createAdmin();
    const voter = await createVoter();
    const election = await createDraftElection(admin.id, 'Phase 2 concurrent edits');

    const [candidate, eligibility] = await Promise.all([
      createCandidate(election.id, admin.id, { name: 'Concurrent Candidate' }),
      addEligibleVoters(election.id, admin.id, [voter.id], systemClock),
    ]);

    expect(candidate.electionId).toBe(election.id);
    expect(eligibility).toMatchObject({ added: 1, skipped: 0, invalid: 0 });
    const auditEntries = await prisma.adminAuditLog.findMany({ where: { electionId: election.id } });
    expect(auditEntries.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['election.create', 'candidate.create', 'eligibility.add']),
    );
    const metadata = JSON.stringify(auditEntries.map((entry) => entry.metadata));
    expect(metadata).not.toContain(voter.email);
    expect(metadata).not.toContain('test-password');
  });

  it('audits election, candidate, photo, eligibility, and lifecycle changes without secrets or voter PII', async () => {
    const admin = await createAdmin();
    const voter = await createVoter();
    const election = await createDraftElection(admin.id, 'Phase 2 audited CRUD');
    const first = await createCandidate(election.id, admin.id, { name: 'Audited Candidate One' });
    const second = await createCandidate(election.id, admin.id, { name: 'Audited Candidate Two' });
    await addEligibleVoters(election.id, admin.id, [voter.id], systemClock);

    await updateElection(election.id, admin.id, {
      title: 'Phase 2 audited CRUD updated',
      startTime: new Date(Date.now() + 60 * 60_000).toISOString(),
      endTime: new Date(Date.now() + 4 * 60 * 60_000).toISOString(),
    }, systemClock);
    await updateCandidate(election.id, first.id, admin.id, { name: 'Audited Candidate Updated' });
    await reorderCandidates(election.id, admin.id, [second.id, first.id]);
    const storage = new MemoryStorage();
    await setCandidatePhoto(
      election.id,
      first.id,
      admin.id,
      Buffer.from('candidate-photo-test'),
      'image/jpeg',
      storage,
    );
    await deleteCandidatePhoto(election.id, first.id, admin.id, storage);
    await removeEligibleVoter(election.id, voter.id, admin.id, systemClock);
    await addEligibleVoters(election.id, admin.id, [voter.id], systemClock);
    await transitionElection(election.id, admin.id, 'publish', systemClock);
    await transitionElection(election.id, admin.id, 'unpublish', systemClock);
    await deleteCandidate(election.id, second.id, admin.id, storage);
    await deleteElection(election.id, admin.id);

    const auditEntries = await prisma.adminAuditLog.findMany({ where: { electionId: election.id } });
    const actions = auditEntries.map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining([
      'election.create',
      'election.update',
      'election.publish',
      'election.unpublish',
      'election.delete',
      'candidate.create',
      'candidate.update',
      'candidate.reorder',
      'candidate.photo.update',
      'candidate.photo.delete',
      'candidate.delete',
      'eligibility.add',
      'eligibility.remove',
    ]));
    const metadata = JSON.stringify(auditEntries.map((entry) => entry.metadata));
    expect(metadata).not.toContain(voter.email);
    expect(metadata).not.toContain('test-password');
  });

  it('allows only one concurrent close and records the transition once', async () => {
    const admin = await createAdmin();
    const now = Date.now();
    const election = await prisma.election.create({
      data: {
        title: 'Phase 2 concurrent close',
        status: 'PUBLISHED',
        startTime: new Date(now - 60_000),
        endTime: new Date(now + 60 * 60_000),
        createdById: admin.id,
      },
    });

    const results = await Promise.allSettled([
      transitionElection(election.id, admin.id, 'close', systemClock),
      transitionElection(election.id, admin.id, 'close', systemClock),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect((await prisma.election.findUniqueOrThrow({ where: { id: election.id } })).status).toBe('CLOSED');
    expect(await prisma.adminAuditLog.count({
      where: { electionId: election.id, action: 'election.close' },
    })).toBe(1);
  });

  it('rejects candidate IDs belonging to another election', async () => {
    const admin = await createAdmin();
    const firstElection = await createDraftElection(admin.id, 'Phase 2 IDOR first');
    const otherElection = await createDraftElection(admin.id, 'Phase 2 IDOR other');
    const otherCandidate = await createCandidate(otherElection.id, admin.id, { name: 'Other election candidate' });

    await expect(updateCandidate(firstElection.id, otherCandidate.id, admin.id, {
      name: 'Attempted cross-election edit',
    })).rejects.toThrow('Candidate not found');

    expect((await prisma.candidate.findUniqueOrThrow({ where: { id: otherCandidate.id } })).name)
      .toBe('Other election candidate');
  });

  it('rejects uploads whose content does not match the claimed image type', async () => {
    const admin = await createAdmin();
    const election = await createDraftElection(admin.id, 'Phase 2 MIME validation');
    const candidate = await createCandidate(election.id, admin.id, { name: 'Upload candidate' });
    const storage = new MemoryStorage();

    const response = await request(createApp({ storage }))
      .put(`/api/admin/elections/${election.id}/candidates/${candidate.id}/photo`)
      .set('Cookie', `token=${generateToken(admin.id, 'ADMIN')}`)
      .attach('photo', Buffer.from('not an image file'), {
        filename: 'claimed.jpg',
        contentType: 'image/jpeg',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/invalid file format/i);
    expect(storage.size).toBe(0);
    expect((await prisma.candidate.findUniqueOrThrow({ where: { id: candidate.id } })).photoKey).toBeNull();
  });

  it('maps Multer file-size errors to a standard 400 validation response', async () => {
    const admin = await createAdmin();
    const election = await createDraftElection(admin.id, 'Phase 2 upload size');
    const candidate = await createCandidate(election.id, admin.id, { name: 'Oversized upload candidate' });
    const storage = new MemoryStorage();

    const response = await request(createApp({ storage }))
      .put(`/api/admin/elections/${election.id}/candidates/${candidate.id}/photo`)
      .set('Cookie', `token=${generateToken(admin.id, 'ADMIN')}`)
      .attach('photo', Buffer.alloc(2 * 1024 * 1024 + 1), {
        filename: 'oversized.jpg',
        contentType: 'image/jpeg',
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error.message).toBe('Photo must be no larger than 2 MB');
    expect(storage.size).toBe(0);
  });

  it('serves candidate photos as non-cacheable and changes the validator when bytes change', async () => {
    const admin = await createAdmin();
    const voter = await createVoter();
    const now = Date.now();
    const election = await prisma.election.create({
      data: {
        title: 'Phase 2 photo caching',
        status: 'PUBLISHED',
        startTime: new Date(now - 60_000),
        endTime: new Date(now + 60 * 60_000),
        createdById: admin.id,
      },
    });
    const candidate = await prisma.candidate.create({
      data: { electionId: election.id, name: 'Photo candidate', nameKey: 'photo candidate' },
    });
    await prisma.electionVoter.create({
      data: { electionId: election.id, voterId: voter.id, addedById: admin.id },
    });
    const storage = new MemoryStorage();
    const photoKey = 'candidate-photo.jpg';
    await prisma.candidate.update({ where: { id: candidate.id }, data: { photoKey } });
    await storage.put(photoKey, Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]), 'image/jpeg');
    const app = createApp({ storage });
    const cookie = `token=${generateToken(voter.id, 'VOTER')}`;

    const first = await request(app).get(`/api/candidates/${candidate.id}/photo`).set('Cookie', cookie);
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('private, no-store');
    const firstEtag = first.headers.etag;

    await storage.put(photoKey, Buffer.from([0xff, 0xd8, 0xff, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18]), 'image/jpeg');
    const second = await request(app).get(`/api/candidates/${candidate.id}/photo`).set('Cookie', cookie);

    expect(second.status).toBe(200);
    expect(second.headers['cache-control']).toBe('private, no-store');
    expect(second.headers.etag).not.toBe(firstEtag);
  });

  it('filters admin elections and returns the requested stable page', async () => {
    const admin = await createAdmin();
    await createDraftElection(admin.id, 'Phase 2 pagination Alpha');
    await createDraftElection(admin.id, 'Phase 2 pagination Beta');
    await createDraftElection(admin.id, 'Unrelated election');

    const page = await listAdminElections({
      status: 'DRAFT',
      search: 'Phase 2 pagination',
      sort: 'title',
      order: 'asc',
      page: 1,
      pageSize: 1,
    }, systemClock);

    expect(page.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(page.items.map((item) => item.title)).toEqual(['Phase 2 pagination Alpha']);
  });
});
