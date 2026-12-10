import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BlockchainLedgerView } from '@/components/admin/BlockchainLedgerView';
import type { BlockchainView } from '@/services/voting';

const verifiedView: BlockchainView = {
  configured: true,
  status: 'VERIFIED',
  checks: {
    databaseElectionClosed: true,
    electionClosed: true,
    ballotCounts: true,
    sequentialIndexes: true,
    ciphertextBytes: true,
    ballotHashes: true,
    nullifiers: true,
    linkedHashes: true,
    finalChainHead: true,
    tallyHash: true,
  },
  databaseBallotCount: 1,
  onChainExpectedBallotCount: 1,
  onChainBallotCount: 1,
  chainHead: `0x${'a'.repeat(64)}`,
  tallyHash: `0x${'b'.repeat(64)}`,
  blocks: [{
    index: 0,
    ballotHash: `0x${'c'.repeat(64)}`,
    previousChainHead: `0x${'0'.repeat(64)}`,
    chainHead: `0x${'a'.repeat(64)}`,
    transactionHash: `0x${'d'.repeat(64)}`,
    blockNumber: 12,
    blockHash: `0x${'e'.repeat(64)}`,
    parentHash: `0x${'f'.repeat(64)}`,
    timestamp: 1_700_000_000,
  }],
};

describe('BlockchainLedgerView', () => {
  it('shows linked block metadata without exposing ciphertext', () => {
    render(<BlockchainLedgerView data={verifiedView} isLoading={false} isError={false} />);

    expect(screen.getByText('VERIFIED')).toBeInTheDocument();
    expect(screen.getByText('Parent hash')).toBeInTheDocument();
    expect(screen.getByText('Block time')).toBeInTheDocument();
    expect(screen.queryByText(/ciphertext bytes/i)).not.toBeNull();
    expect(document.body.textContent).not.toContain('ciphertext:');
  });

  it('clearly warns when ledger integrity checks fail', () => {
    const mismatch = {
      ...verifiedView,
      status: 'MISMATCH',
      checks: { ...verifiedView.checks, ciphertextBytes: false },
    } satisfies BlockchainView;
    render(<BlockchainLedgerView data={mismatch} isLoading={false} isError={false} />);

    expect(screen.getByText('MISMATCH')).toBeInTheDocument();
    expect(screen.getByText(/Do not rely on this tally/i)).toBeInTheDocument();
  });
});
