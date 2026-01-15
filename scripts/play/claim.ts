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

  // Get round ID from env or find the last completed round
  const roundId = parseInt(process.env.ROUND_ID || "1");

  console.log("=".repeat(50));
  console.log("Claim Prize");
  console.log("=".repeat(50));
  console.log(`Contract: ${deployment.proxyAddress}`);
  console.log(`Round: ${roundId}`);

  const winner = await contract.roundWinners(roundId);
  const unclaimedPrize = await contract.unclaimedPrizes(roundId);

  console.log(`\nRound ${roundId} Info:`);
  console.log(`  Winner: ${winner}`);
  console.log(`  Unclaimed Prize: ${ethers.formatEther(unclaimedPrize)} ETH`);

  if (winner === ethers.ZeroAddress) {
    console.log("\n❌ No winner for this round (not completed or cancelled)");
    return;
  }

  if (unclaimedPrize === 0n) {
    console.log("\n✅ Prize already claimed!");
    return;
  }

  // Find the winner signer
  const winnerSigner = signers.find(
    (s) => s.address.toLowerCase() === winner.toLowerCase()
  );

  if (!winnerSigner) {
    console.log(`\n❌ Winner address not in available signers`);
    console.log(`   Winner needs to claim manually`);
    return;
  }

  const balanceBefore = await ethers.provider.getBalance(winner);
  console.log(`\nWinner balance before: ${ethers.formatEther(balanceBefore)} ETH`);

  console.log("\nClaiming prize...");
  const tx = await contract.connect(winnerSigner).claimPrize(roundId);
  const receipt = await tx.wait();

  const balanceAfter = await ethers.provider.getBalance(winner);
  const gasUsed = receipt!.gasUsed * receipt!.gasPrice;

  console.log(`\n✅ Prize claimed!`);
  console.log(`   TX Hash: ${receipt?.hash}`);
  console.log(`   Gas Used: ${receipt?.gasUsed}`);
  console.log(`   Balance After: ${ethers.formatEther(balanceAfter)} ETH`);
  console.log(`   Net Gain: ${ethers.formatEther(balanceAfter - balanceBefore + gasUsed)} ETH`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
