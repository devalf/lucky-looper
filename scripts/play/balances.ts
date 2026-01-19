import { ethers, network } from "hardhat";
import { loadDeployment } from "./utils";

async function main() {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);
  const signers = await ethers.getSigners();

  console.log("=".repeat(60));
  console.log("Account Balances");
  console.log("=".repeat(60));

  // Show first 10 accounts (enough for demo)
  const accountsToShow = Math.min(signers.length, 10);

  for (let i = 0; i < accountsToShow; i++) {
    const signer = signers[i];
    const address = await signer.getAddress();
    const balance = await ethers.provider.getBalance(address);

    // Check if this account is the owner
    const owner = await contract.owner();
    const isOwner = address.toLowerCase() === owner.toLowerCase();

    // Check if this account participated in current round
    const participants = await contract["getParticipants()"]();
    const isParticipant = participants.some((p: string) => p.toLowerCase() === address.toLowerCase());

    let label = `Account ${i}`;
    if (isOwner) label += " (Owner)";
    if (isParticipant) label += " (Participant)";

    console.log(`\n💼 ${label}:`);
    console.log(`   Address: ${address}`);
    console.log(`   Balance: ${ethers.formatEther(balance)} ETH`);
  }

  // Show contract balance for comparison
  const contractBalance = await ethers.provider.getBalance(deployment.proxyAddress);
  console.log(`\n📦 Contract Balance:`);
  console.log(`   Address: ${deployment.proxyAddress}`);
  console.log(`   Balance: ${ethers.formatEther(contractBalance)} ETH`);

  console.log("\n" + "=".repeat(60));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
