import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

try {
  const tally = await prisma.electionTally.findUnique({
    where: {
      electionId: "7f988e66-168a-45ae-8f8e-f7ad063e9fb2"
    }
  });

  console.log(JSON.stringify(tally, null, 2));
} finally {
  await prisma.$disconnect();
}
