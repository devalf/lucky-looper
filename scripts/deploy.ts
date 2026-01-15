import { ethers, upgrades, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

interface DeploymentConfig {
  ticketPrice: bigint;
  drawInterval: number;
  minParticipants: number;
  ownerFeePercent: number;
}

interface DeploymentResult {
  network: string;
  chainId: number;
  proxyAddress: string;
  implementationAddress: string;
  owner: string;
  config: {
    ticketPrice: string;
    drawInterval: number;
    minParticipants: number;
    ownerFeePercent: number;
  };
  deployedAt: string;
  blockNumber: number;
}

const DEFAULT_CONFIG: DeploymentConfig = {
  ticketPrice: ethers.parseEther("0.005"),
  drawInterval: 60 * 60, // 1 hour
  minParticipants: 5,
  ownerFeePercent: 5,
};

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  console.log("=".repeat(60));
  console.log("LuckyLooper Deployment");
  console.log("=".repeat(60));
  console.log(`Network: ${network.name}`);
  console.log(`Chain ID: ${chainId}`);
  console.log(`Deployer: ${deployer.address}`);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Balance: ${ethers.formatEther(balance)} ETH`);
  console.log("=".repeat(60));

  const config = getConfig();
  console.log("\nDeployment Configuration:");
  console.log(`  Ticket Price: ${ethers.formatEther(config.ticketPrice)} ETH`);
  console.log(`  Draw Interval: ${config.drawInterval} seconds`);
  console.log(`  Min Participants: ${config.minParticipants}`);
  console.log(`  Owner Fee: ${config.ownerFeePercent}%`);
  console.log("");

  console.log("Deploying LuckyLooper...");
  const LuckyLooper = await ethers.getContractFactory("LuckyLooper");

  const proxy = await upgrades.deployProxy(
    LuckyLooper,
    [
      config.ticketPrice,
      config.drawInterval,
      config.minParticipants,
      config.ownerFeePercent,
    ],
    {
      initializer: "initialize",
      kind: "uups",
    }
  );

  await proxy.waitForDeployment();

  const proxyAddress = await proxy.getAddress();
  const implementationAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);
  const blockNumber = await ethers.provider.getBlockNumber();

  console.log("\nDeployment Successful!");
  console.log("=".repeat(60));
  console.log(`Proxy Address: ${proxyAddress}`);
  console.log(`Implementation Address: ${implementationAddress}`);
  console.log(`Block Number: ${blockNumber}`);
  console.log("=".repeat(60));

  const deploymentResult: DeploymentResult = {
    network: network.name,
    chainId,
    proxyAddress,
    implementationAddress,
    owner: deployer.address,
    config: {
      ticketPrice: ethers.formatEther(config.ticketPrice),
      drawInterval: config.drawInterval,
      minParticipants: config.minParticipants,
      ownerFeePercent: config.ownerFeePercent,
    },
    deployedAt: new Date().toISOString(),
    blockNumber,
  };

  saveDeployment(deploymentResult);

  console.log("\nVerifying deployment...");
  const contract = await ethers.getContractAt("LuckyLooper", proxyAddress);

  const currentRoundId = await contract.currentRoundId();
  const ticketPrice = await contract.ticketPrice();
  const owner = await contract.owner();

  console.log(`  Current Round: ${currentRoundId}`);
  console.log(`  Ticket Price: ${ethers.formatEther(ticketPrice)} ETH`);
  console.log(`  Owner: ${owner}`);

  if (currentRoundId !== 1n) {
    throw new Error("Round should be 1 after deployment");
  }

  if (ticketPrice !== config.ticketPrice) {
    throw new Error("Ticket price mismatch");
  }

  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error("Owner mismatch");
  }

  console.log("\nAll verifications passed!");

  if (network.name !== "hardhat" && network.name !== "localhost") {
    console.log("\nTo verify on Etherscan, run:");
    console.log(`  npx hardhat verify --network ${network.name} ${implementationAddress}`);
  }

  return deploymentResult;
}

function getConfig(): DeploymentConfig {
  const envConfig: Partial<DeploymentConfig> = {};

  if (process.env.TICKET_PRICE) {
    envConfig.ticketPrice = ethers.parseEther(process.env.TICKET_PRICE);
  }
  if (process.env.DRAW_INTERVAL) {
    envConfig.drawInterval = parseInt(process.env.DRAW_INTERVAL);
  }
  if (process.env.MIN_PARTICIPANTS) {
    envConfig.minParticipants = parseInt(process.env.MIN_PARTICIPANTS);
  }
  if (process.env.OWNER_FEE_PERCENT) {
    envConfig.ownerFeePercent = parseInt(process.env.OWNER_FEE_PERCENT);
  }

  return { ...DEFAULT_CONFIG, ...envConfig };
}

function saveDeployment(result: DeploymentResult) {
  const deploymentsDir = path.join(__dirname, "..", "deployments");
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir, { recursive: true });
  }

  const filename = `${result.network}-${result.chainId}.json`;
  const filepath = path.join(deploymentsDir, filename);

  fs.writeFileSync(filepath, JSON.stringify(result, null, 2));
  console.log(`\nDeployment saved to: ${filepath}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\nDeployment failed:");
    console.error(error);
    process.exit(1);
  });
