import crypto from 'node:crypto';

export interface EncryptedTemplates {
  keyVersion: number;
  ciphertext: Buffer;
}

export function decodeEncryptionKey(base64Key: string): Buffer {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) throw new Error('FACE_DATA_ENCRYPTION_KEY must encode exactly 32 bytes');
  if (!/^[-A-Za-z0-9+/]*={0,2}$/.test(base64Key)) throw new Error('FACE_DATA_ENCRYPTION_KEY must be valid base64');
  return key;
}

export function encryptTemplates(templates: number[][], voterId: string, modelVersion: string, key: Buffer, keyVersion = 1): EncryptedTemplates {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${voterId}|${modelVersion}`, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(templates), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { keyVersion, ciphertext: Buffer.concat([iv, encrypted, tag]) };
}

export function decryptTemplates(blob: Buffer, voterId: string, modelVersion: string, key: Buffer): number[][] {
  if (blob.length < 28) throw new Error('Encrypted face template is corrupted');
  const iv = blob.subarray(0, 12);
  const tag = blob.subarray(blob.length - 16);
  const encrypted = blob.subarray(12, blob.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`${voterId}|${modelVersion}`, 'utf8'));
  decipher.setAuthTag(tag);
  try {
    const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const templates = JSON.parse(plaintext) as unknown;
    if (!Array.isArray(templates) || !templates.every((item) => Array.isArray(item) && item.every((value) => typeof value === 'number'))) {
      throw new Error('Invalid decrypted template shape');
    }
    return templates as number[][];
  } catch {
    throw new Error('Encrypted face template could not be authenticated');
  }
}
