import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { riskGate } from '../services/riskGate.service.js';
import { systemClock } from '../lib/clock.js';

const securityMocks = vi.hoisted(() => ({
  getIpHash: vi.fn(),
  hasActiveBlock: vi.fn(),
  evaluateRisk: vi.fn(),
  recordSecurityEvent: vi.fn(),
}));

vi.mock('../services/security.service.js', () => securityMocks);

function requestStub(): Request {
  return {
    user: { id: 'voter-id', role: 'VOTER' },
    ip: '127.0.0.1',
    app: { locals: { mailer: {} } },
  } as unknown as Request;
}

describe('risk gate fail-closed behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    securityMocks.getIpHash.mockReturnValue('hashed-ip');
    securityMocks.hasActiveBlock.mockResolvedValue(null);
  });

  it('rejects if active-block evaluation fails', async () => {
    securityMocks.hasActiveBlock.mockRejectedValue(new Error('database unavailable'));

    await expect(riskGate(requestStub(), 'OTP_SEND', systemClock)).rejects.toMatchObject({
      code: 'RISK_EVALUATION_FAILED',
    });
    expect(securityMocks.evaluateRisk).not.toHaveBeenCalled();
  });

  it('rejects if risk scoring fails instead of allowing the route', async () => {
    securityMocks.evaluateRisk.mockRejectedValue(new Error('database unavailable'));

    await expect(riskGate(requestStub(), 'OTP_SEND', systemClock)).rejects.toMatchObject({
      statusCode: 503,
      code: 'RISK_EVALUATION_FAILED',
    });
  });
});
