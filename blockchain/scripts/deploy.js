import { ContractFactory, JsonRpcProvider } from "ethers";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const rpcUrl = process.env.BLOCKCHAIN_RPC_URL ?? "http://127.0.0.1:8545";
const provider = new JsonRpcProvider(rpcUrl);

try {
  const network = await provider.getNetwork();
  if (network.chainId !== 31337n) {
    throw new Error("Local deployment is restricted to the Hardhat chain (chain ID 31337)");
  }

  const artifactPath = fileURLToPath(new URL("../artifacts/contracts/EVoteLedger.sol/EVoteLedger.json", import.meta.url));
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
  const signer = await provider.getSigner(0);
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  const ledger = await factory.deploy();
  const receipt = await ledger.deploymentTransaction().wait();
  await ledger.waitForDeployment();

  process.stdout.write(`${JSON.stringify({
    rpcUrl,
    chainId: network.chainId.toString(),
    contractAddress: await ledger.getAddress(),
    deployer: await signer.getAddress(),
    deploymentGas: receipt.gasUsed.toString(),
  }, null, 2)}\n`);
  process.stdout.write("\nAdd these exact lines to server/.env:\n");
  process.stdout.write("BLOCKCHAIN_ENABLED=true\n");
  process.stdout.write("CHAIN_RPC_URL=http://127.0.0.1:8545\n");
  process.stdout.write("CHAIN_ID=31337\n");
  process.stdout.write(`CHAIN_CONTRACT_ADDRESS=${await ledger.getAddress()}\n`);
  process.stdout.write("ANCHOR_MAX_BATCH_SIZE=50\n");
  process.stdout.write("RELAYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80\n");
} finally {
  provider.destroy();
}
