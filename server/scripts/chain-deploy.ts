import 'dotenv/config';
import { ContractFactory, JsonRpcProvider, Wallet, type InterfaceAbi } from 'ethers';
import { readFileSync } from 'node:fs';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';

if (env.NODE_ENV === 'production') {
  throw new Error('Local chain deployment is forbidden in production');
}
const databaseName = decodeURIComponent(new URL(env.DATABASE_URL).pathname.replace(/^\/+/, ''));
if (databaseName.toLowerCase() === 'evoting_db') {
  throw new Error('Local deployment refuses the verified evoting_db; use a separate disposable database');
}
if (env.BLOCKCHAIN_ENABLED !== 'true') {
  throw new Error('Set BLOCKCHAIN_ENABLED=true before deploying the local chain');
}
const privateKey = env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY;
if (!privateKey) throw new Error('RELAYER_PRIVATE_KEY is required for local deployment');

const active = await prisma.chainDeployment.findFirst({ where: { status: 'ACTIVE' } });
if (active) {
  throw new Error('An ACTIVE deployment already exists; use chain:resync to replace it');
}

const rpcUrl = env.CHAIN_RPC_URL ?? env.BLOCKCHAIN_RPC_URL;
const expectedChainId = env.CHAIN_ID ?? env.BLOCKCHAIN_CHAIN_ID;
const provider = new JsonRpcProvider(rpcUrl);
try {
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== expectedChainId || expectedChainId !== 31337) {
    throw new Error(`Local deployment requires Hardhat chain 31337; received ${network.chainId}`);
  }

  const artifact = JSON.parse(readFileSync(
    new URL('../../blockchain/artifacts/contracts/EVoteLedger.sol/EVoteLedger.json', import.meta.url),
    'utf8',
  )) as { abi: InterfaceAbi; bytecode: string };
  const signer = new Wallet(privateKey, provider);
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, signer).deploy();
  const transaction = contract.deploymentTransaction();
  if (!transaction) throw new Error('Contract deployment transaction is unavailable');
  const receipt = await transaction.wait();
  if (!receipt || receipt.status !== 1 || !receipt.blockHash) {
    throw new Error('Contract deployment transaction did not complete successfully');
  }
  await contract.waitForDeployment();

  const deployment = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('secure-evoting-active-chain-deployment'))`;
    const activeDeployment = await tx.chainDeployment.findFirst({ where: { status: 'ACTIVE' } });
    if (activeDeployment) throw new Error('Another ACTIVE deployment was recorded during deployment');
    return tx.chainDeployment.create({
      data: {
        chainId: Number(network.chainId),
        contractAddress: await contract.getAddress(),
        deploymentTxHash: transaction.hash,
        deploymentBlockNumber: receipt.blockNumber,
        deploymentBlockHash: receipt.blockHash,
        status: 'ACTIVE',
        deployedAt: new Date(),
      },
    });
  });

  process.stdout.write(
    `Deployment recorded: ${deployment.contractAddress} (chain ${deployment.chainId}, ` +
    `block ${deployment.deploymentBlockNumber}, id ${deployment.id})\n`,
  );
  process.stdout.write('\nRequired non-secret server/.env settings:\n');
  process.stdout.write('BLOCKCHAIN_ENABLED=true\n');
  process.stdout.write(`CHAIN_RPC_URL=${rpcUrl}\n`);
  process.stdout.write(`CHAIN_ID=${network.chainId}\n`);
} finally {
  provider.destroy();
  await prisma.$disconnect();
}
