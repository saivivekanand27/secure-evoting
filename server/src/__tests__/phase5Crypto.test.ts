
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import {
  generateElectionKeyMaterial,
  importSigningPrivateKey,
  importSigningPublicKey,
  unsealEncryptionPrivateKey,
} from '../lib/votingKeys.js';

describe('Phase 5 cryptography', () => {
  it('blind-signs, finalizes, and verifies an RFC 9474 credential', async () => {
    const material = await generateElectionKeyMaterial('crypto-election');
    const publicKey = await importSigningPublicKey(material.signingPublicKey);
    const privateKey = await importSigningPrivateKey(
      'crypto-election',
      'ACTIVE',
      material.signingPrivateKeyEnc,
      material.signingPrivateIv,
      material.signingPrivateTag,
    );

    const suite = RSABSSA.SHA384.PSS.Deterministic();
    const token = crypto.randomBytes(32);
    const prepared = suite.prepare(token);
    const { blindedMsg, inv } = await suite.blind(publicKey, prepared);
    const blindSignature = await suite.blindSign(privateKey, blindedMsg);
    const signature = await suite.finalize(publicKey, prepared, blindSignature, inv);

    expect(await suite.verify(publicKey, signature, prepared)).toBe(true);

    const spki = crypto.createPublicKey({
      key: Buffer.from(material.signingPublicKey, 'base64'),
      format: 'der',
      type: 'spki',
    });

    const nodeVerified = crypto.verify(
      'sha384',
      prepared,
      {
        key: spki,
        padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
        saltLength: crypto.constants.RSA_PSS_SALTLEN_MAX_SIGN,
      },
      signature,
    );

    expect(nodeVerified).toBe(true);
  });

  it('seals election private keys and enforces status custody guards', async () => {
    const electionId = '550e8400-e29b-41d4-a716-446655440000';
    const material = await generateElectionKeyMaterial(electionId);

    await expect(
      importSigningPrivateKey(
        electionId,
        'SCHEDULED',
        material.signingPrivateKeyEnc,
        material.signingPrivateIv,
        material.signingPrivateTag,
      ),
    ).rejects.toThrow(/only usable while election is ACTIVE/);

    expect(() =>
      unsealEncryptionPrivateKey(
        electionId,
        'ACTIVE',
        material.encryptionPrivateKeyEnc,
        material.encryptionPrivateIv,
        material.encryptionPrivateTag,
      ),
    ).toThrow(/only usable after election is CLOSED/);

    const privateKey = unsealEncryptionPrivateKey(
      electionId,
      'CLOSED',
      material.encryptionPrivateKeyEnc,
      material.encryptionPrivateIv,
      material.encryptionPrivateTag,
    );

    expect(privateKey.asymmetricKeyType).toBe('rsa');
  });

  it('rejects tampered encrypted private-key ciphertext', async () => {
    const electionId = 'crypto-tamper-ciphertext';
    const material = await generateElectionKeyMaterial(electionId);

    const tamperedCiphertext = Buffer.from(material.signingPrivateKeyEnc);
    tamperedCiphertext[0] ^= 0xff;

    await expect(
      importSigningPrivateKey(
        electionId,
        'ACTIVE',
        tamperedCiphertext,
        material.signingPrivateIv,
        material.signingPrivateTag,
      ),
    ).rejects.toThrow('Election private key corruption or tampering detected');
  });

  it('rejects a tampered authentication tag', async () => {
    const electionId = 'crypto-tamper-tag';
    const material = await generateElectionKeyMaterial(electionId);

    const tamperedTag = Buffer.from(material.encryptionPrivateTag);
    tamperedTag[0] ^= 0xff;

    expect(() =>
      unsealEncryptionPrivateKey(
        electionId,
        'CLOSED',
        material.encryptionPrivateKeyEnc,
        material.encryptionPrivateIv,
        tamperedTag,
      ),
    ).toThrow('Election private key corruption or tampering detected');
  });

  it('rejects using an encrypted private key with another election ID', async () => {
    const electionId = 'crypto-original-election';
    const material = await generateElectionKeyMaterial(electionId);

    await expect(
      importSigningPrivateKey(
        'crypto-different-election',
        'ACTIVE',
        material.signingPrivateKeyEnc,
        material.signingPrivateIv,
        material.signingPrivateTag,
      ),
    ).rejects.toThrow('Election private key corruption or tampering detected');
  });
});
