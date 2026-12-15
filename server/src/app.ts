import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import { globalLimiter } from './middleware/rateLimiter.js';
import { csrfCheck } from './middleware/csrfCheck.js';
import { notFoundHandler } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import routes from './routes/index.js';
import type { IClock } from './lib/clock.js';
import { systemClock } from './lib/clock.js';
import type { IStorageService } from './lib/storageService.js';
import { LocalDiskStorage } from './lib/localDiskStorage.js';
import { HttpFaceServiceClient, type IFaceServiceClient } from './lib/faceServiceClient.js';
import { SmtpMailer, type IMailer } from './lib/mailer.js';
import expressRateLimit from 'express-rate-limit';
import anonymousVotingRoutes from './routes/anonymousVoting.routes.js';
import receiptRoutes from './routes/receipt.routes.js';
import { createActiveDeploymentLedger, type IBlockchainLedger } from './blockchain/ledgerClient.js';
import { prisma } from './config/database.js';
import { createAssistantService } from './assistant/assistantService.js';
import type { IAssistantService } from './assistant/assistantProvider.js';
import { createAssistantRouter } from './routes/assistant.routes.js';

export interface AppDependencies {
  clock?: IClock;
  storage?: IStorageService;
  faceClient?: IFaceServiceClient;
  mailer?: IMailer;
  blockchainLedger?: IBlockchainLedger | null;
  assistantService?: IAssistantService;
}

export function createApp(dependencies: AppDependencies = {}) {
  const app = express();
  const clock = dependencies.clock ?? systemClock;
  const storage = dependencies.storage ?? new LocalDiskStorage(env.STORAGE_DIR);
  const faceClient = dependencies.faceClient ?? new HttpFaceServiceClient(env.FACE_SERVICE_URL, env.FACE_SERVICE_KEY, env.FACE_SERVICE_TIMEOUT_MS);
  const mailer = dependencies.mailer ?? new SmtpMailer({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM,
    timeoutMs: env.SMTP_TIMEOUT_MS,
  });
  let blockchainLedger = dependencies.blockchainLedger;
  if (blockchainLedger === undefined) {
    const enabled = env.BLOCKCHAIN_ENABLED === 'true';
    const rpcUrl = env.CHAIN_RPC_URL ?? env.BLOCKCHAIN_RPC_URL;
    const chainId = env.CHAIN_ID ?? env.BLOCKCHAIN_CHAIN_ID;
    const operatorPrivateKey = env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY;
    const config = enabled && operatorPrivateKey
      ? {
          rpcUrl,
          chainId,
          bootstrapContractAddress: env.CHAIN_CONTRACT_ADDRESS,
          operatorPrivateKey,
          maxBatchSize: env.ANCHOR_MAX_BATCH_SIZE,
        }
      : null;
    blockchainLedger = createActiveDeploymentLedger(
      enabled,
      config,
      async () => prisma.chainDeployment.findFirst({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          chainId: true,
          contractAddress: true,
          deploymentBlockNumber: true,
          deploymentBlockHash: true,
        },
      }),
      async (deployment) => prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('secure-evoting-active-chain-deployment'))`;
        const active = await tx.chainDeployment.findFirst({ where: { status: 'ACTIVE' } });
        if (active) return active;
        return tx.chainDeployment.create({
          data: {
            ...deployment,
            deploymentTxHash: `0x${'0'.repeat(64)}`,
            status: 'ACTIVE',
            deployedAt: new Date(),
          },
        });
      }),
    );
  }
  app.locals.mailer = mailer;
  app.locals.blockchainLedger = blockchainLedger;
  app.locals.anchorMaxBatchSize = env.ANCHOR_MAX_BATCH_SIZE;

// Trust proxy hops are intentionally configurable and default to loopback only.
app.set('trust proxy', env.TRUST_PROXY === 'true' ? true : env.TRUST_PROXY === 'false' ? false : env.TRUST_PROXY);

// Security headers
app.use(
  helmet({
    contentSecurityPolicy: env.NODE_ENV === 'production',
  }),
);

// CORS with strict origin
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }),
);

const castLimiter = expressRateLimit({
  windowMs: env.VOTE_CAST_RATE_LIMIT_WINDOW_MS,
  max: env.VOTE_CAST_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many ballot submissions, please try again later' },
  },
});

// The cast route is mounted before cookie parsing, CSRF, request logging, and authenticated routes.
// It is intentionally anonymous and receives no voter/session context.
app.use('/api/voting/cast', express.json({ limit: '8kb' }), castLimiter, anonymousVotingRoutes);
app.use('/api/receipts', receiptRoutes);
app.use('/api/assistant', createAssistantRouter(dependencies.assistantService ?? createAssistantService()));

// Body parsing with size limit
app.use(express.json({ limit: '10kb' }));

// Cookie parsing
app.use(cookieParser());

// Request logging (skip in test)
if (env.NODE_ENV !== 'test') {
  app.use(httpLogger);
}

// CSRF Origin check
app.use(csrfCheck);

// Global rate limiter
app.use(globalLimiter);

app.locals.clock = clock;
app.locals.storage = storage;
app.locals.faceClient = faceClient;

// API routes
app.use(routes);

// 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
