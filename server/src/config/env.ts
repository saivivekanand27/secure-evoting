import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid connection string'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters for adequate security'),
  JWT_EXPIRES_IN: z.string().default('24h'),
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL'),
  COOKIE_DOMAIN: z.string().default('localhost'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().positive().default(500),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(20),
  DEMO_PASSWORD: z.string().min(8).optional(),
  STORAGE_DIR: z.string().default('uploads'),
  FACE_SERVICE_URL: z.string().url().default('http://127.0.0.1:8001'),
  FACE_SERVICE_KEY: z.string().min(32),
  FACE_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  FACE_DATA_ENCRYPTION_KEY: z.string(),
  FACE_MATCH_THRESHOLD: z.coerce.number().min(0).max(1).default(0.82),
  FACE_DUPLICATE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.92),
  FACE_CHALLENGE_TTL_SECONDS: z.coerce.number().int().positive().default(180),
  FACE_VERIFICATION_TTL_MINUTES: z.coerce.number().int().positive().default(10),
  FACE_ENROLL_MIN_USABLE_FRAMES: z.coerce.number().int().min(1).max(15).default(5),
  FACE_VERIFY_MIN_USABLE_FRAMES: z.coerce.number().int().min(1).max(15).default(3),
  OTP_HMAC_SECRET: z.string().min(32),
  LOW_RISK_GRANT_TTL_MINUTES: z.coerce.number().int().positive().max(15).default(15),
  RISK_IP_HMAC_SECRET: z.string().min(32),
  SMTP_HOST: z.string().min(1).default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().min(3).default('Secure E-Voting <no-reply@secure-vote.local>'),
  SMTP_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  SECURITY_EVENT_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  TRUST_PROXY: z.string().default('loopback'),
  ELECTION_KEY_ENCRYPTION_KEY: z.string().optional(),
  ELECTION_SIGNING_KEY_BITS: z.coerce.number().int().min(2048).default(3072),
  VOTE_CAST_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  VOTE_CAST_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  BLOCKCHAIN_ENABLED: z.enum(['true', 'false']).default('false'),
  BLOCKCHAIN_RPC_URL: z.string().url().default('http://127.0.0.1:8545'),
  BLOCKCHAIN_CHAIN_ID: z.coerce.number().int().positive().default(31337),
  BLOCKCHAIN_OPERATOR_PRIVATE_KEY: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
  CHAIN_RPC_URL: z.string().url().optional(),
  CHAIN_ID: z.coerce.number().int().positive().optional(),
  CHAIN_CONTRACT_ADDRESS: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  RELAYER_PRIVATE_KEY: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
  ANCHOR_MAX_BATCH_SIZE: z.coerce.number().int().positive().max(50).default(50),
  ANCHOR_CLAIM_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(120),
  ASSISTANT_PROVIDER: z.enum(['local-faq', 'dialogflow']).default('local-faq'),
  ASSISTANT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  ASSISTANT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  DIALOGFLOW_PROJECT_ID: z.string().min(1).optional(),
  DIALOGFLOW_CLIENT_EMAIL: z.string().email().optional(),
  DIALOGFLOW_PRIVATE_KEY: z.string()
    .regex(/-----BEGIN (?:RSA )?PRIVATE KEY-----[\s\S]+-----END (?:RSA )?PRIVATE KEY-----/)
    .optional(),
  DIALOGFLOW_LANGUAGE_CODE: z.string().min(2).default('en'),
}).superRefine((value, ctx) => {
  if (value.ASSISTANT_PROVIDER === 'dialogflow') {
    for (const key of ['DIALOGFLOW_PROJECT_ID', 'DIALOGFLOW_CLIENT_EMAIL', 'DIALOGFLOW_PRIVATE_KEY'] as const) {
      if (!value[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} is required when ASSISTANT_PROVIDER=dialogflow`,
        });
      }
    }
  }
  if (value.NODE_ENV === 'production' && value.BLOCKCHAIN_ENABLED !== 'true') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BLOCKCHAIN_ENABLED'],
      message: 'BLOCKCHAIN_ENABLED must be true in production',
    });
  }
  if (value.NODE_ENV === 'production') {
    const key = value.RELAYER_PRIVATE_KEY ?? value.BLOCKCHAIN_OPERATOR_PRIVATE_KEY;
    if (key === '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['RELAYER_PRIVATE_KEY'], message: 'Hardhat local account #0 private key is forbidden in production' });
    }
    if (value.CHAIN_RPC_URL === 'http://127.0.0.1:8545') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['CHAIN_RPC_URL'], message: 'Local Hardhat chain 31337 is forbidden in production' });
    }
    if (value.CHAIN_ID === 31337 || value.BLOCKCHAIN_CHAIN_ID === 31337) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['CHAIN_ID'], message: 'Local Hardhat chain ID 31337 is forbidden in production' });
    }
  }
  if (value.BLOCKCHAIN_ENABLED === 'true') {
    const relayerKey = value.RELAYER_PRIVATE_KEY ?? value.BLOCKCHAIN_OPERATOR_PRIVATE_KEY;
    if (!relayerKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BLOCKCHAIN_OPERATOR_PRIVATE_KEY'],
        message: 'BLOCKCHAIN_OPERATOR_PRIVATE_KEY is required when blockchain anchoring is enabled',
      });
    }
  }
  if (!value.ELECTION_KEY_ENCRYPTION_KEY) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ELECTION_KEY_ENCRYPTION_KEY'], message: 'ELECTION_KEY_ENCRYPTION_KEY is required' });
  } else {
    try {
      const key = Buffer.from(value.ELECTION_KEY_ENCRYPTION_KEY, 'base64');
      if (key.length !== 32) throw new Error();
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ELECTION_KEY_ENCRYPTION_KEY'], message: 'ELECTION_KEY_ENCRYPTION_KEY must be base64 encoding exactly 32 bytes' });
    }
  }
  if (value.FACE_DUPLICATE_THRESHOLD < value.FACE_MATCH_THRESHOLD) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['FACE_DUPLICATE_THRESHOLD'], message: 'FACE_DUPLICATE_THRESHOLD must be greater than or equal to FACE_MATCH_THRESHOLD' });
  }
  if (value.FACE_DATA_ENCRYPTION_KEY) {
    try {
      const key = Buffer.from(value.FACE_DATA_ENCRYPTION_KEY, 'base64');
      if (key.length !== 32) throw new Error();
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['FACE_DATA_ENCRYPTION_KEY'], message: 'FACE_DATA_ENCRYPTION_KEY must be base64 encoding exactly 32 bytes' });
    }
  }
});

export type Env = z.infer<typeof envSchema>;

function validateEnv(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    // Using process.stderr.write to avoid console.log lint rule
    process.stderr.write(`\n❌ Environment validation failed:\n${formatted}\n\n`);
    process.stderr.write('Please check your .env file against .env.example\n\n');
    process.exit(1);
  }

  return result.data;
}

export const env = validateEnv();
