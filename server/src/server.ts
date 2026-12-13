import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectDatabase } from './config/database.js';
import { processAnchorWorkerOnce } from './services/anchorWorker.service.js';
import type { IBlockchainLedger } from './blockchain/ledgerClient.js';
import { systemClock } from './lib/clock.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info(`Server running on port ${env.PORT} in ${env.NODE_ENV} mode`);
  logger.info(`Client URL: ${env.CLIENT_URL}`);
});

const anchorWorkerTimer = setInterval(() => {
  void runAnchorWorker('anchor-worker');
}, 15_000);

void runAnchorWorker('anchor-worker-startup');

async function runAnchorWorker(workerId: string): Promise<void> {
  try {
    await processAnchorWorkerOnce(
      app.locals.blockchainLedger as IBlockchainLedger | null,
      app.locals.anchorMaxBatchSize as number,
      systemClock,
      workerId,
      env.ANCHOR_CLAIM_TIMEOUT_SECONDS,
    );
  } catch (error) {
    logger.error({ err: error, workerId }, 'Anchor worker pass failed');
  }
}

function gracefulShutdown(signal: string): void {
  logger.info(`${signal} received. Shutting down gracefully...`);
  clearInterval(anchorWorkerTimer);
  server.close(async () => {
    logger.info('HTTP server closed');
    await disconnectDatabase();
    logger.info('Database connection closed');
    process.exit(0);
  });

  // Force exit after 10 seconds
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection');
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  process.exit(1);
});

export default server;
