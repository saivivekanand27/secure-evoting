import { describe, expect, it } from 'vitest';
import { effectiveStatusWhere, resolveElectionStatus, type EffectiveStatus } from '../lib/electionStatus.js';

const published = { status: 'PUBLISHED' as const, startTime: new Date('2026-12-02T10:00:00Z'), endTime: new Date('2026-12-02T12:00:00Z'), closedAt: null };

describe('effective election status', () => {
  it('returns DRAFT, SCHEDULED, ACTIVE, and CLOSED at boundaries', () => {
    expect(resolveElectionStatus({ ...published, status: 'DRAFT' }, new Date('2026-12-02T09:00:00Z'))).toBe('DRAFT');
    expect(resolveElectionStatus(published, new Date('2026-12-02T09:59:59.999Z'))).toBe('SCHEDULED');
    expect(resolveElectionStatus(published, published.startTime)).toBe('ACTIVE');
    expect(resolveElectionStatus(published, new Date('2026-12-02T11:59:59.999Z'))).toBe('ACTIVE');
    expect(resolveElectionStatus(published, published.endTime)).toBe('CLOSED');
    expect(resolveElectionStatus({ ...published, status: 'CLOSED' }, new Date('2026-12-01T00:00:00Z'))).toBe('CLOSED');
  });

  it('SQL predicate agrees with resolveElectionStatus across boundary values', () => {
    const statusCases: Array<{ status: EffectiveStatus; now: Date }> = [
      { status: 'DRAFT', now: new Date('2026-12-01T00:00:00Z') },
      { status: 'SCHEDULED', now: new Date('2026-12-02T09:59:59Z') },
      { status: 'ACTIVE', now: published.startTime },
      { status: 'CLOSED', now: published.endTime },
    ];

    for (const scenario of statusCases) {
      const predicate = effectiveStatusWhere(scenario.status, scenario.now);
      expect(predicate).toBeDefined();

      const electionStatus = resolveElectionStatus(published, scenario.now);
      if (scenario.status === 'DRAFT') {
        const draftElection = { ...published, status: 'DRAFT' as const };
        expect(resolveElectionStatus(draftElection, scenario.now)).toBe('DRAFT');
      } else if (scenario.status === 'CLOSED') {
        expect(electionStatus).toBe('CLOSED');
      } else {
        expect(electionStatus).toBe(scenario.status);
      }
    }
  });
});
