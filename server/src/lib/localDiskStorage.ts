import fs from 'node:fs/promises';
import path from 'node:path';
import type { IStorageService } from './storageService.js';
import { NotFoundError } from '../utils/errors.js';

/**
 * Local filesystem storage implementation.
 * Files are stored under a configurable base directory with UUID-based keys.
 * The extension is encoded in the key itself (e.g. "abc123.jpg"),
 * so no sidecar .meta file is needed.
 *
 * MIME type is derived from the key extension on retrieval.
 */

const EXTENSION_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export function mimeToExtension(mime: string): string {
  const ext = MIME_TO_EXTENSION[mime];
  if (!ext) {
    throw new Error(`Unsupported MIME type: ${mime}`);
  }
  return ext;
}

export class LocalDiskStorage implements IStorageService {
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir ?? path.join(process.cwd(), 'uploads');
  }

  async put(key: string, buffer: Buffer, mime: string): Promise<void> {
    void mime;
    await fs.mkdir(this.baseDir, { recursive: true });
    const filePath = path.join(this.baseDir, key);
    await fs.writeFile(filePath, buffer);
  }

  async get(key: string): Promise<{ buffer: Buffer; mime: string }> {
    const filePath = path.join(this.baseDir, key);
    try {
      const buffer = await fs.readFile(filePath);
      const ext = path.extname(key).toLowerCase();
      const mime = EXTENSION_TO_MIME[ext] ?? 'application/octet-stream';
      return { buffer, mime };
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundError('File not found');
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    const filePath = path.join(this.baseDir, key);
    try {
      await fs.unlink(filePath);
    } catch (err: unknown) {
      // Ignore ENOENT — file already deleted is fine (best effort)
      if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
        return;
      }
      throw err;
    }
  }
}
