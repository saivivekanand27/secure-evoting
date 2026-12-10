import { describe, expect, it } from 'vitest';
import { cosineSimilarity, meanProbe, maxTemplateSimilarity } from '../lib/faceMatching.js';

describe('face matching', () => {
  it('normalizes and renormalizes mean probes', () => {
    const mean = meanProbe([[1, 0], [0.8, 0.2]]);
    expect(mean).toHaveLength(2);
    expect(Math.sqrt(mean[0]! ** 2 + mean[1]! ** 2)).toBeCloseTo(1, 6);
  });

  it('returns threshold boundaries correctly', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(maxTemplateSimilarity([1, 0], [[0, 1], [0.8, 0.2]])).toBeGreaterThan(0.8);
  });

  it('rejects dimension mismatches', () => {
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBe(-1);
  });
});
