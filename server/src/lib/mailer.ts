import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface IMailer {
  sendOtp(to: string, code: string, expiresAt: Date): Promise<void>;
  sendSecurityAlert(to: string, blockedUntil: Date): Promise<void>;
  health(): Promise<boolean>;
}

export class SmtpMailer implements IMailer {
  private readonly transporter: Transporter;

  constructor(private readonly config: {
    host: string;
    port: number;
    secure: boolean;
    user?: string;
    pass?: string;
    from: string;
    timeoutMs: number;
  }) {
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
      connectionTimeout: config.timeoutMs,
      greetingTimeout: config.timeoutMs,
      socketTimeout: config.timeoutMs,
    });
  }

  async sendOtp(to: string, code: string, expiresAt: Date): Promise<void> {
    const validUntil = expiresAt.toLocaleString();
    await this.transporter.sendMail({
      from: this.config.from,
      to,
      subject: 'Your secure authentication code',
      text: `Your verification code is ${code}. It is valid until ${validUntil}. If this wasn't you, ignore this message and secure your account.`,
      html: `<p>Your verification code is <strong>${code}</strong>.</p><p>It is valid until ${validUntil}.</p><p>If this wasn't you, ignore this message and secure your account.</p>`,
    });
  }

  async sendSecurityAlert(to: string, blockedUntil: Date): Promise<void> {
    await this.transporter.sendMail({
      from: this.config.from,
      to,
      subject: 'Security alert: your account is temporarily blocked',
      text: `A security block was created for your account until ${blockedUntil.toLocaleString()}. If this wasn't you, contact support. You can use the login password session while blocked.`,
      html: `<p>A security block was created for your account until ${blockedUntil.toLocaleString()}.</p><p>If this wasn't you, contact support.</p><p>You can use the login password session while blocked.</p>`,
    });
  }
  async health(): Promise<boolean> {
    try {
      await this.transporter.verify();
      return true;
    } catch {
      return false;
    }
  }
}

export class FakeMailer implements IMailer {
  public readonly otpMessages: Array<{ to: string; code: string; expiresAt: Date }> = [];
  public readonly alerts: Array<{ to: string; blockedUntil: Date }> = [];
  constructor(private readonly failure: 'none' | 'otp' | 'alert' = 'none') {}
  async sendOtp(to: string, code: string, expiresAt: Date): Promise<void> {
    if (this.failure === 'otp') throw new Error('SMTP unavailable');
    this.otpMessages.push({ to, code, expiresAt });
  }
  async sendSecurityAlert(to: string, blockedUntil: Date): Promise<void> {
    if (this.failure === 'alert') throw new Error('SMTP unavailable');
    this.alerts.push({ to, blockedUntil });
  }
  async health(): Promise<boolean> {
    return this.failure === 'none' || this.failure === 'alert';
  }
}
