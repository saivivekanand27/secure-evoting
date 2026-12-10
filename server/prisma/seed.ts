import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

const seedEnvSchema = z.object({
  ADMIN_EMAIL: z.string().email('ADMIN_EMAIL must be a valid email'),
  ADMIN_PASSWORD: z.string().min(8, 'ADMIN_PASSWORD must be at least 8 characters'),
  ADMIN_FULL_NAME: z.string().min(2).default('System Administrator'),
});

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const result = seedEnvSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    process.stderr.write(`\n❌ Seed environment validation failed:\n${formatted}\n`);
    process.stderr.write('\nSet ADMIN_EMAIL, ADMIN_PASSWORD, and optionally ADMIN_FULL_NAME in your .env file.\n\n');
    process.exit(1);
  }

  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_FULL_NAME } = result.data;
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

  const admin = await prisma.adminUser.upsert({
    where: { email: ADMIN_EMAIL.toLowerCase() },
    update: {},
    create: {
      fullName: ADMIN_FULL_NAME,
      email: ADMIN_EMAIL.toLowerCase(),
      passwordHash,
    },
  });

  process.stdout.write(`\n✅ Admin seeded successfully: ${admin.email} (ID: ${admin.id})\n\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`\n❌ Seed failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
