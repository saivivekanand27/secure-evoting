import { createHash, randomInt } from 'node:crypto';
import {
  keccak256,
  solidityPackedKeccak256,
  toUtf8Bytes,
} from 'ethers';

export type AnchorableBallot = {
  ciphertextHash: string;
  nullifier: string;
  ciphertext: Buffer;
};

export function sortedBallotSetHash(hashes: string[]): string {
  const sorted = [...new Set(hashes)].sort();
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}

export function electionChainId(electionId: string): string {
  return keccak256(toUtf8Bytes(electionId));
}

export function asBytes32(hash: string): string {
  const normalized = hash.startsWith('0x') ? hash : `0x${hash}`;
  if (!/^0x[a-fA-F0-9]{64}$/.test(normalized)) {
    throw new Error('Expected a 32-byte hexadecimal hash');
  }
  return normalized.toLowerCase();
}

export function createAnchorOrder<T extends AnchorableBallot>(
  ballots: T[],
  electionId: string,
  ballotSetHash: string,
  persistedSeed?: string,
): T[] {
  const ordered = [...ballots].sort((left, right) => left.ciphertextHash.localeCompare(right.ciphertextHash));
  if (persistedSeed) {
    let counter = 0;
    for (let index = ordered.length - 1; index > 0; index--) {
      const randomBytes = createHash('sha256').update(`${persistedSeed}:${counter++}`).digest();
      const swapIndex = randomBytes.readUInt32BE(0) % (index + 1);
      [ordered[index], ordered[swapIndex]] = [ordered[swapIndex]!, ordered[index]!];
    }
    return ordered;
  }
  if (process.env.NODE_ENV !== 'test') {
    for (let index = ordered.length - 1; index > 0; index--) {
      const swapIndex = randomInt(index + 1);
      [ordered[index], ordered[swapIndex]] = [ordered[swapIndex]!, ordered[index]!];
    }
    return ordered;
  }
  let counter = 0;
  for (let index = ordered.length - 1; index > 0; index--) {
    const randomBytes = createHash('sha256')
      .update(`${electionId}:${ballotSetHash}:${counter++}`)
      .digest();
    const swapIndex = randomBytes.readUInt32BE(0) % (index + 1);
    [ordered[index], ordered[swapIndex]] = [ordered[swapIndex]!, ordered[index]!];
  }
  return ordered;
}

export function computeBallotChainHead(
  previousHead: string,
  electionId: string,
  index: number,
  ballotHash: string,
  nullifier: string,
  ciphertext: Buffer,
): string {
  return solidityPackedKeccak256(
    ['bytes32', 'bytes32', 'uint256', 'bytes32', 'bytes32', 'bytes32'],
    [
      asBytes32(previousHead),
      asBytes32(electionId),
      BigInt(index),
      asBytes32(ballotHash),
      asBytes32(nullifier),
      keccak256(`0x${ciphertext.toString('hex')}`),
    ],
  );
}
