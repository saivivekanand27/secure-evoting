export type BlindCredentialState = {
  token: Uint8Array;
  prepared: Uint8Array;
  publicKey: CryptoKey;
  inverse: Uint8Array;
};

export type StoredVotingCredential = {
  token: string;
  signature: string;
  ownerUserId: string;
  electionId: string;
  version: 1;
};

const SUITE_NAME = 'RSABSSA-SHA384-PSS-Deterministic';

export function randomToken(): Uint8Array {
  const token = new Uint8Array(32);
  crypto.getRandomValues(token);
  return token;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => binary += String.fromCharCode(byte));
  return btoa(binary);
}

export function bytesFromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export async function createBlindCredential(publicKeySpki: string): Promise<{
  state: BlindCredentialState;
  blindedMessage: string;
}> {
  const { RSABSSA } = await import('@cloudflare/blindrsa-ts');
  const suite = RSABSSA.SHA384.PSS.Deterministic();
  const spki = bytesFromBase64(publicKeySpki);
  const spkiCopy = new Uint8Array(spki.length);
  spkiCopy.set(spki);
  const publicKey = await crypto.subtle.importKey(
    'spki',
    spkiCopy,
    { name: 'RSA-PSS', hash: 'SHA-384' },
    true,
    ['verify'],
  );
  const token = randomToken();
  const prepared = suite.prepare(token);
  const { blindedMsg, inv } = await suite.blind(publicKey, prepared);
  return {
    state: { token, prepared, publicKey, inverse: inv },
    blindedMessage: bytesToBase64(blindedMsg),
  };
}

export async function finalizeBlindCredential(
  state: BlindCredentialState,
  blindSignatureBase64: string,
): Promise<Uint8Array> {
  const { RSABSSA } = await import('@cloudflare/blindrsa-ts');
  const suite = RSABSSA.SHA384.PSS.Deterministic();
  const signature = await suite.finalize(
    state.publicKey,
    state.prepared,
    bytesFromBase64(blindSignatureBase64),
    state.inverse,
  );
  const verified = await suite.verify(state.publicKey, signature, state.prepared);
  if (!verified) throw new Error('The election did not return a valid credential');
  return signature;
}

export function credentialStorageKey(ownerUserId: string, electionId: string): string {
  return `evote:v1:${ownerUserId}:${electionId}`;
}

export function storeVotingCredential(ownerUserId: string, electionId: string, token: Uint8Array, signature: Uint8Array) {
  const credential: StoredVotingCredential = {
    token: bytesToBase64(token),
    signature: bytesToBase64(signature),
    ownerUserId,
    electionId,
    version: 1,
  };
  localStorage.setItem(credentialStorageKey(ownerUserId, electionId), JSON.stringify(credential));
}

export function resumeVotingCredential(ownerUserId: string, electionId: string): StoredVotingCredential | null {
  const raw = localStorage.getItem(credentialStorageKey(ownerUserId, electionId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredVotingCredential>;
    if (
      parsed.version !== 1 ||
      parsed.ownerUserId !== ownerUserId ||
      parsed.electionId !== electionId ||
      typeof parsed.token !== 'string' ||
      typeof parsed.signature !== 'string'
    ) {
      localStorage.removeItem(credentialStorageKey(ownerUserId, electionId));
      return null;
    }
    return parsed as StoredVotingCredential;
  } catch {
    localStorage.removeItem(credentialStorageKey(ownerUserId, electionId));
    return null;
  }
}

export function removeVotingCredential(ownerUserId: string, electionId: string) {
  localStorage.removeItem(credentialStorageKey(ownerUserId, electionId));
}

export function suiteIdentifier(): string {
  return SUITE_NAME;
}
