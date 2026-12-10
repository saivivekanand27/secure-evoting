import { describe, expect, it } from 'vitest';
import { decodeEncryptionKey, decryptTemplates, encryptTemplates } from '../lib/faceEncryption.js';

describe('face template encryption', () => {
  const key = decodeEncryptionKey('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');

  it('round trips encrypted templates', () => {
    const templates = [[1, 0, 0], [0.8, 0.2, 0]];
    const encrypted = encryptTemplates(templates, 'voter-a', 'model-v1', key);
    expect(decryptTemplates(encrypted.ciphertext, 'voter-a', 'model-v1', key)).toEqual(templates);
  });

  it('fails closed on tampering', () => {
    const encrypted = encryptTemplates([[1, 0]], 'voter-a', 'model-v1', key);
    encrypted.ciphertext[encrypted.ciphertext.length - 1] ^= 1;
    expect(() => decryptTemplates(encrypted.ciphertext, 'voter-a', 'model-v1', key)).toThrow();
  });

  it('binds templates to voter and model AAD', () => {
    const encrypted = encryptTemplates([[1, 0]], 'voter-a', 'model-v1', key);
    expect(() => decryptTemplates(encrypted.ciphertext, 'voter-b', 'model-v1', key)).toThrow();
    expect(() => decryptTemplates(encrypted.ciphertext, 'voter-a', 'model-v2', key)).toThrow();
  });
});
