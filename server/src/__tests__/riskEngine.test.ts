import { describe, expect, it } from 'vitest';
import { scoreSignals } from '../lib/risk/engine.js';

describe('risk engine boundaries', () => {
  it.each([
    [29, 'LOW', 'ALLOW'],
    [30, 'MEDIUM', 'STEP_UP'],
    [59, 'MEDIUM', 'STEP_UP'],
    [60, 'HIGH', 'BLOCK'],
    [100, 'HIGH', 'BLOCK'],
  ] as const)('classifies score %i correctly', (score, level, action) => {
    const result = scoreSignals([{ name: 'test', value: score, points: score }]);
    expect(result.score).toBe(score);
    expect(result.level).toBe(level);
    expect(result.action).toBe(action);
  });

  it('caps aggregate scores at 100', () => {
    const result = scoreSignals([
      { name: 'one', value: 1, points: 70 },
      { name: 'two', value: 1, points: 70 },
    ]);
    expect(result.score).toBe(100);
  });

  it('provides explainable contributions', () => {
    const result = scoreSignals([{ name: 'failed_face', value: 3, points: 25 }]);
    expect(result.contributions).toEqual([{ name: 'failed_face', value: 3, points: 25 }]);
  });
});
