import 'dotenv/config';
import { prisma } from '../src/config/database.js';

const days = Number(process.env.SECURITY_EVENT_RETENTION_DAYS ?? '90');
if (!Number.isInteger(days) || days < 1) throw new Error('SECURITY_EVENT_RETENTION_DAYS must be a positive integer');
const cutoff = new Date(Date.now() - days * 24 * 60 * 60_000);
const result = await prisma.securityEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
console.log(`Pruned ${result.count} security events older than ${days} days`);
await prisma.$disconnect();
