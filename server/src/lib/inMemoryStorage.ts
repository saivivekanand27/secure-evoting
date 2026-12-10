import type { IStorageService } from './storageService.js';
import { NotFoundError } from '../utils/errors.js';

/**
 * In-memory storage for tests.
 * Stores files as Map entries. No filesystem I/O.
 */
export class InMemoryStorage implements IStorageService {
  public readonly files = new Map<string, { buffer: Buffer; mime: string }>();

  async put(key: string, buffer: Buffer, mime: string): Promise<void> {
    this.files.set(key, { buffer, mime });
  }

  async get(key: string): Promise<{ buffer: Buffer; mime: string }> {
    const file = this.files.get(key);
    if (!file) {
      throw new NotFoundError('File not found');
    }
    return { buffer: Buffer.from(file.buffer), mime: file.mime };
  }

  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }

  clear(): void {
    this.files.clear();
  }
}
