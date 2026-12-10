import { afterEach, describe, expect, it } from 'vitest';
import {
  credentialStorageKey,
  removeVotingCredential,
  resumeVotingCredential,
  storeVotingCredential,
} from '@/lib/votingCrypto';

describe('voting crypto credential storage', () => {
  afterEach(() => localStorage.clear());

  it('persists and resumes only the matching owner and election', () => {
    const token = new Uint8Array([1, 2, 3, 4]);
    const signature = new Uint8Array([5, 6, 7, 8]);
    storeVotingCredential('voter-1', 'election-1', token, signature);
    expect(resumeVotingCredential('voter-1', 'election-1')).toMatchObject({
      ownerUserId: 'voter-1',
      electionId: 'election-1',
      version: 1,
    });
    expect(resumeVotingCredential('voter-2', 'election-1')).toBeNull();
  });

  it('removes stored credentials after confirmed casting', () => {
    storeVotingCredential('voter-1', 'election-1', new Uint8Array([1]), new Uint8Array([2]));
    removeVotingCredential('voter-1', 'election-1');
    expect(localStorage.getItem(credentialStorageKey('voter-1', 'election-1'))).toBeNull();
  });
});
