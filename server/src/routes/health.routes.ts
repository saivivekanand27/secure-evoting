import { Router } from 'express';
import { prisma } from '../config/database.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const checked = await (req.app.locals.faceClient?.health?.() ?? Promise.resolve(false));
    const mailChecked = await (req.app.locals.mailer?.health?.() ?? Promise.resolve(false));
    let chain: unknown = { status: 'not-configured', checked: false };
    const ledger = req.app.locals.blockchainLedger as { getChainStatus?: () => Promise<{ chainId: number; contractAddress: string }> } | null;
    if (ledger?.getChainStatus) {
      try {
        chain = { status: 'connected', checked: true, ...(await ledger.getChainStatus()) };
      } catch {
        chain = { status: 'degraded', checked: false };
      }
    }
    res.json({
      success: true,
      data: {
        status: 'healthy',
        faceService: { status: checked ? 'ready' : 'degraded', checked },
        mailService: { status: mailChecked ? 'ready' : 'degraded', checked: mailChecked },
        database: 'connected',
        blockchain: chain,
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    res.status(503).json({
      success: true,
      data: {
        status: 'unhealthy',
        faceService: { status: 'not-ready', checked: false },
        mailService: { status: 'not-ready', checked: false },
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

export default router;
