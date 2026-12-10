/**
 * Abstract storage interface for file storage (photos, etc.)
 * Key-based API: keys are opaque strings (UUID + extension).
 * No user-supplied filenames reach the filesystem.
 */
export interface IStorageService {
  put(key: string, buffer: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<{ buffer: Buffer; mime: string }>;
  delete(key: string): Promise<void>;
}
