import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

try {
  const job = await prisma.chainAnchorJob.findUnique({
    where: {
      electionId: "7f988e66-168a-45ae-8f8e-f7ad063e9fb2"
    },
    include: { batches: true }
  });

  console.log(JSON.stringify(job, null, 2));
} finally {
  await prisma.$disconnect();
}
