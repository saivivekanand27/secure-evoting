/**
 * Computes effective election status from stored status + time boundaries.
 *
 * Stored status is DRAFT | PUBLISHED | CLOSED.
 * Effective status adds SCHEDULED (published but not yet started) and ACTIVE (published and in progress).
 */

export type EffectiveStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'CLOSED';

interface ElectionForStatus {
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  startTime: Date;
  endTime: Date;
  closedAt: Date | null;
}

export function resolveElectionStatus(
  election: ElectionForStatus,
  now: Date,
): EffectiveStatus {
  if (election.status === 'CLOSED') {
    return 'CLOSED';
  }

  if (election.status === 'DRAFT') {
    return 'DRAFT';
  }

  // status === 'PUBLISHED'
  if (now >= election.endTime) {
    return 'CLOSED';
  }

  if (now < election.startTime) {
    return 'SCHEDULED';
  }

  return 'ACTIVE';
}

export function effectiveStatusWhere(status: EffectiveStatus, now: Date) {
  switch (status) {
    case 'DRAFT':
      return { status: 'DRAFT' as const };
    case 'SCHEDULED':
      return { status: 'PUBLISHED' as const, startTime: { gt: now } };
    case 'ACTIVE':
      return {
        status: 'PUBLISHED' as const,
        startTime: { lte: now },
        endTime: { gt: now },
      };
    case 'CLOSED':
      return {
        OR: [
          { status: 'CLOSED' as const },
          { status: 'PUBLISHED' as const, endTime: { lte: now } },
        ],
      };
  }
}

export function mergeStatusFilter<T extends object>(base: T, status: EffectiveStatus | undefined, now: Date): T & object {
  if (!status) return base;
  return { ...base, ...effectiveStatusWhere(status, now) };
}
