import { ethers, network } from "hardhat";
import { loadDeployment } from "./utils";

async function main() {
  const signers = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);
  const ticketPrice = await contract.ticketPrice();

  // Get buyer index from env or default to 1 (skip deployer at 0)
  const buyerIndex = parseInt(process.env.BUYER_INDEX || "1");
  const buyer = signers[buyerIndex];

  if (!buyer) {
    throw new Error(`No signer at index ${buyerIndex}. Available: 0-${signers.length - 1}`);
  }

  console.log("=".repeat(50));
  console.log("Buy Lottery Ticket");
  console.log("=".repeat(50));
  console.log(`Contract: ${deployment.proxyAddress}`);
  console.log(`Buyer: ${buyer.address} (index: ${buyerIndex})`);
  console.log(`Ticket Price: ${ethers.formatEther(ticketPrice)} ETH`);

  const balance = await ethers.provider.getBalance(buyer.address);
  console.log(`Buyer Balance: ${ethers.formatEther(balance)} ETH`);

  // Check if already participated
  const hasParticipated = await contract["hasParticipated(address)"](buyer.address);
  if (hasParticipated) {
    console.log("\n❌ This address already bought a ticket this round!");
    return;
  }

  console.log("\nBuying ticket...");
  const tx = await contract.connect(buyer).buyTicket({ value: ticketPrice });
  const receipt = await tx.wait();

  console.log(`\n✅ Ticket purchased!`);
  console.log(`   TX Hash: ${receipt?.hash}`);
  console.log(`   Gas Used: ${receipt?.gasUsed}`);

  const participantCount = await contract.getParticipantCount();
  console.log(`\nTotal participants: ${participantCount}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
