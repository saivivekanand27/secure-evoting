import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

try {
  const elections = await prisma.election.findMany({
    select: { id: true, title: true, status: true }
  });

  console.table(elections);
} finally {
  await prisma.$disconnect();
}
