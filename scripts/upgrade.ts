import { ethers, upgrades, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

interface DeploymentInfo {
  network: string;
  chainId: number;
  proxyAddress: string;
  implementationAddress: string;
}

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  console.log("=".repeat(60));
  console.log("LuckyLooper Upgrade");
  console.log("=".repeat(60));
  console.log(`Network: ${network.name}`);
  console.log(`Chain ID: ${chainId}`);
  console.log(`Upgrader: ${deployer.address}`);
  console.log("=".repeat(60));

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(
      `No deployment found for ${network.name} (chainId: ${chainId}). ` +
      `Run deploy.ts first.`
    );
  }

  console.log(`\nExisting Deployment:`);
  console.log(`  Proxy: ${deployment.proxyAddress}`);
  console.log(`  Current Implementation: ${deployment.implementationAddress}`);

  const proxyAddress = process.env.PROXY_ADDRESS || deployment.proxyAddress;

  console.log("\nPre-upgrade state check...");
  const currentContract = await ethers.getContractAt("LuckyLooper", proxyAddress);

  const currentRoundId = await currentContract.currentRoundId();
  const ticketPrice = await currentContract.ticketPrice();
  const owner = await currentContract.owner();
  const prizePool = await currentContract.prizePool();

  console.log(`  Current Round: ${currentRoundId}`);
  console.log(`  Ticket Price: ${ethers.formatEther(ticketPrice)} ETH`);
  console.log(`  Prize Pool: ${ethers.formatEther(prizePool)} ETH`);
  console.log(`  Owner: ${owner}`);

  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error(
      `Only owner can upgrade. Owner: ${owner}, Deployer: ${deployer.address}`
    );
  }

  // NOTE: Replace "LuckyLooper" with "LuckyLooperV2" when upgrading
  const newContractName = process.env.NEW_CONTRACT_NAME || "LuckyLooper";
  console.log(`\nUpgrading to: ${newContractName}`);

  const LuckyLooperV2 = await ethers.getContractFactory(newContractName);

  console.log("Performing upgrade...");
  const upgraded = await upgrades.upgradeProxy(proxyAddress, LuckyLooperV2, {
    kind: "uups",
  });

  await upgraded.waitForDeployment();

  const newImplementationAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);

  console.log("\nUpgrade Successful!");
  console.log("=".repeat(60));
  console.log(`Proxy Address: ${proxyAddress} (unchanged)`);
  console.log(`Old Implementation: ${deployment.implementationAddress}`);
  console.log(`New Implementation: ${newImplementationAddress}`);
  console.log("=".repeat(60));

  console.log("\nPost-upgrade state verification...");
  const upgradedContract = await ethers.getContractAt(newContractName, proxyAddress);

  const newRoundId = await upgradedContract.currentRoundId();
  const newTicketPrice = await upgradedContract.ticketPrice();
  const newOwner = await upgradedContract.owner();
  const newPrizePool = await upgradedContract.prizePool();

  console.log(`  Current Round: ${newRoundId}`);
  console.log(`  Ticket Price: ${ethers.formatEther(newTicketPrice)} ETH`);
  console.log(`  Prize Pool: ${ethers.formatEther(newPrizePool)} ETH`);
  console.log(`  Owner: ${newOwner}`);

  if (newRoundId !== currentRoundId) {
    throw new Error("State corrupted: Round ID changed");
  }
  if (newTicketPrice !== ticketPrice) {
    throw new Error("State corrupted: Ticket price changed");
  }
  if (newOwner.toLowerCase() !== owner.toLowerCase()) {
    throw new Error("State corrupted: Owner changed");
  }
  if (newPrizePool !== prizePool) {
    throw new Error("State corrupted: Prize pool changed");
  }

  console.log("\nAll state verifications passed!");

  updateDeployment(network.name, chainId, newImplementationAddress);

  if (network.name !== "hardhat" && network.name !== "localhost") {
    console.log("\nTo verify new implementation on Etherscan, run:");
    console.log(`  npx hardhat verify --network ${network.name} ${newImplementationAddress}`);
  }
}

function loadDeployment(networkName: string, chainId: number): DeploymentInfo | null {
  const deploymentsDir = path.join(__dirname, "..", "deployments");
  const filename = `${networkName}-${chainId}.json`;
  const filepath = path.join(deploymentsDir, filename);

  if (!fs.existsSync(filepath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(filepath, "utf-8"));
}

function updateDeployment(networkName: string, chainId: number, newImplementation: string) {
  const deploymentsDir = path.join(__dirname, "..", "deployments");
  const filename = `${networkName}-${chainId}.json`;
  const filepath = path.join(deploymentsDir, filename);

  if (!fs.existsSync(filepath)) {
    console.warn("Warning: Could not update deployment file - not found");
    return;
  }

  const deployment = JSON.parse(fs.readFileSync(filepath, "utf-8"));
  deployment.previousImplementation = deployment.implementationAddress;
  deployment.implementationAddress = newImplementation;
  deployment.upgradedAt = new Date().toISOString();

  fs.writeFileSync(filepath, JSON.stringify(deployment, null, 2));
  console.log(`\nDeployment updated: ${filepath}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\nUpgrade failed:");
    console.error(error);
    process.exit(1);
  });
