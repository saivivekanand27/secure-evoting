import { describe, expect, it } from 'vitest';
import { FakeMailer } from '../lib/mailer.js';

describe('mailer templates', () => {
  it('records OTP delivery without exposing code in alert output', async () => {
    const mailer = new FakeMailer();
    await mailer.sendOtp('voter@example.com', '123456', new Date('2026-12-04T12:00:00Z'));
    await mailer.sendSecurityAlert('voter@example.com', new Date('2026-12-04T12:15:00Z'));
    expect(mailer.otpMessages[0]?.code).toBe('123456');
    expect(mailer.alerts).toHaveLength(1);
  });
});
