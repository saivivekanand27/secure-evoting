import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { RSABSSA } from '@cloudflare/blindrsa-ts';

export const BLIND_SIGNATURE_SUITE = 'RSABSSA-SHA384-PSS-Deterministic';

export type ElectionKeyMaterial = {
  signingPublicKey: string;
  signingPrivateKeyEnc: Buffer;
  signingPrivateIv: Buffer;
  signingPrivateTag: Buffer;
  encryptionPublicKey: string;
  encryptionPrivateKeyEnc: Buffer;
  encryptionPrivateIv: Buffer;
  encryptionPrivateTag: Buffer;
  keyVersion: number;
  signingKeyFingerprint: string;
  encryptionKeyFingerprint: string;
};

function masterKey(): Buffer {
  if (!env.ELECTION_KEY_ENCRYPTION_KEY) throw new Error('Election key encryption key is not configured');
  const key = Buffer.from(env.ELECTION_KEY_ENCRYPTION_KEY, 'base64');
  if (key.length !== 32) throw new Error('Election key encryption key must contain exactly 32 bytes');
  return key;
}

function sealPrivateKey(electionId: string, purpose: 'sign' | 'encrypt', privateKeyDer: Buffer) {
  const iv = crypto.randomBytes(12);
  const aad = Buffer.from(`${electionId}:${purpose}`);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey(), iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(privateKeyDer), cipher.final()]);
  return { ciphertext, iv, tag: cipher.getAuthTag() };
}

function unsealPrivateKey(
  electionId: string,
  purpose: 'sign' | 'encrypt',
  ciphertext: Buffer,
  iv: Buffer,
  tag: Buffer,
): Buffer {
  const aad = Buffer.from(`${electionId}:${purpose}`);
  const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey(), iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Election private key corruption or tampering detected');
  }
}

export async function generateElectionKeyMaterial(electionId: string): Promise<ElectionKeyMaterial> {
  const signingSuite = RSABSSA.SHA384.PSS.Deterministic();
  const signing = await signingSuite.generateKey({
    publicExponent: Uint8Array.from([1, 0, 1]),
    modulusLength: env.ELECTION_SIGNING_KEY_BITS,
  });
  const signingPublicDer = Buffer.from(await crypto.subtle.exportKey('spki', signing.publicKey));
  const signingPrivateDer = Buffer.from(await crypto.subtle.exportKey('pkcs8', signing.privateKey));

  const encryption = crypto.generateKeyPairSync('rsa', {
    modulusLength: env.ELECTION_SIGNING_KEY_BITS,
    publicExponent: 0x10001,
  });
  const encryptionPublicDer = encryption.publicKey.export({ type: 'spki', format: 'der' });
  const encryptionPrivateDer = encryption.privateKey.export({ type: 'pkcs8', format: 'der' });

  const signingSealed = sealPrivateKey(electionId, 'sign', signingPrivateDer);
  const encryptionSealed = sealPrivateKey(electionId, 'encrypt', encryptionPrivateDer);

  return {
    signingPublicKey: signingPublicDer.toString('base64'),
    signingPrivateKeyEnc: signingSealed.ciphertext,
    signingPrivateIv: signingSealed.iv,
    signingPrivateTag: signingSealed.tag,
    encryptionPublicKey: encryptionPublicDer.toString('base64'),
    encryptionPrivateKeyEnc: encryptionSealed.ciphertext,
    encryptionPrivateIv: encryptionSealed.iv,
    encryptionPrivateTag: encryptionSealed.tag,
    keyVersion: 1,
    signingKeyFingerprint: crypto.createHash('sha256').update(signingPublicDer).digest('hex'),
    encryptionKeyFingerprint: crypto.createHash('sha256').update(encryptionPublicDer).digest('hex'),
  };
}

export async function importSigningPublicKey(publicKeySpki: string): Promise<CryptoKey> {
  const der = Buffer.from(publicKeySpki, 'base64');
  return crypto.subtle.importKey(
    'spki',
    new Uint8Array(der).buffer,
    { name: 'RSA-PSS', hash: 'SHA-384' },
    true,
    ['verify'],
  ) as Promise<CryptoKey>;
}

export async function importSigningPrivateKey(
  electionId: string,
  effectiveStatus: 'ACTIVE' | 'SCHEDULED' | 'CLOSED' | 'DRAFT',
  privateKeyEnc: Buffer,
  iv: Buffer,
  tag: Buffer,
): Promise<CryptoKey> {
  if (effectiveStatus !== 'ACTIVE') throw new Error('Signing private key is only usable while election is ACTIVE');
  const der = unsealPrivateKey(electionId, 'sign', privateKeyEnc, iv, tag);
  return crypto.subtle.importKey(
    'pkcs8',
    new Uint8Array(der).buffer,
    { name: 'RSA-PSS', hash: 'SHA-384' },
    true,
    ['sign'],
  ) as Promise<CryptoKey>;
}

export function unsealEncryptionPrivateKey(
  electionId: string,
  effectiveStatus: 'ACTIVE' | 'SCHEDULED' | 'CLOSED' | 'DRAFT',
  privateKeyEnc: Buffer,
  iv: Buffer,
  tag: Buffer,
): crypto.KeyObject {
  if (effectiveStatus !== 'CLOSED') throw new Error('Encryption private key is only usable after election is CLOSED');
  const der = unsealPrivateKey(electionId, 'encrypt', privateKeyEnc, iv, tag);
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

export function importEncryptionPublicKey(publicKeySpki: string): crypto.KeyObject {
  return crypto.createPublicKey({
    key: Buffer.from(publicKeySpki, 'base64'),
    format: 'der',
    type: 'spki',
  });
}
