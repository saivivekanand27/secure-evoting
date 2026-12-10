import { z } from 'zod';

export const faceAnalyzeSchema = z.object({
  frame_results: z.array(z.object({
    frame_index: z.number().int().nonnegative(),
    usable: z.boolean(),
    rejection_reason: z.string().nullable(),
    metrics: z.object({
      face_count: z.number().int().nonnegative(),
      face_size_ratio: z.number().nullable(),
      sharpness: z.number().nullable(),
      brightness: z.number().nullable(),
      yaw: z.number().nullable(),
      pitch: z.number().nullable(),
      roll: z.number().nullable(),
    }).strict(),
  }).strict()),
  usable_embeddings: z.array(z.array(z.number()).length(512)),
  consistency_score: z.number().min(-1).max(1),
  aggregate_issues: z.array(z.string()),
  model: z.object({
    name: z.string().min(1),
    version: z.string().min(1),
    embedding_dim: z.literal(512),
  }).strict(),
}).strict();

export type FaceAnalyzeResult = z.infer<typeof faceAnalyzeSchema>;

export interface IFaceServiceClient {
  analyze(frames: Buffer[]): Promise<FaceAnalyzeResult>;
  health(): Promise<boolean>;
}

export class HttpFaceServiceClient implements IFaceServiceClient {
  constructor(private readonly baseUrl: string, private readonly serviceKey: string, private readonly timeoutMs: number) {}

  async analyze(frames: Buffer[]): Promise<FaceAnalyzeResult> {
    const form = new FormData();
    frames.forEach((frame, index) => {
      form.append('frames', new Blob([new Uint8Array(frame)], { type: 'image/jpeg' }), `frame-${index}.jpg`);
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/v1/analyze`, {
        method: 'POST',
        headers: { 'X-Service-Key': this.serviceKey },
        body: form,
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status === 401) throw new FaceServiceUnavailableError('Face service authentication failed');
        throw new FaceServiceUnavailableError('Face service could not process the frames');
      }
      const json: unknown = await response.json();
      const parsed = faceAnalyzeSchema.safeParse(json);
      if (!parsed.success) throw new FaceServiceUnavailableError('Face service returned an invalid response');
      return parsed.data;
    } catch (error) {
      if (error instanceof FaceServiceUnavailableError) throw error;
      throw new FaceServiceUnavailableError('Face service is unavailable');
    } finally {
      clearTimeout(timeout);
    }
  }

  async health(): Promise<boolean> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/health`, { headers: { 'X-Service-Key': this.serviceKey }, signal: controller.signal });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export class FakeFaceServiceClient implements IFaceServiceClient {
  constructor(private readonly analyzer: (frames: Buffer[]) => Promise<FaceAnalyzeResult>, private healthy = true) {}
  analyze(frames: Buffer[]) { return this.analyzer(frames); }
  health() { return Promise.resolve(this.healthy); }
}

export class FaceServiceUnavailableError extends Error {
  constructor(message: string) { super(message); this.name = 'FaceServiceUnavailableError'; }
}
