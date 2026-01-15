import { ethers, network } from "hardhat";
import { loadDeployment, formatDuration, formatState } from "./utils";

async function main() {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);

  console.log("=".repeat(60));
  console.log("LuckyLooper Status");
  console.log("=".repeat(60));

  // Contract info
  const owner = await contract.owner();
  const contractBalance = await ethers.provider.getBalance(deployment.proxyAddress);

  console.log("\n📋 Contract Info:");
  console.log(`   Address: ${deployment.proxyAddress}`);
  console.log(`   Owner: ${owner}`);
  console.log(`   Balance: ${ethers.formatEther(contractBalance)} ETH`);

  // Configuration
  const ticketPrice = await contract.ticketPrice();
  const drawInterval = await contract.drawInterval();
  const minParticipants = await contract.minParticipants();
  const ownerFeePercent = await contract.ownerFeePercent();

  console.log("\n⚙️  Configuration:");
  console.log(`   Ticket Price: ${ethers.formatEther(ticketPrice)} ETH`);
  console.log(`   Draw Interval: ${formatDuration(Number(drawInterval))}`);
  console.log(`   Min Participants: ${minParticipants}`);
  console.log(`   Owner Fee: ${ownerFeePercent}%`);

  // Current round
  const currentRoundId = await contract.currentRoundId();
  const roundState = await contract.roundState();
  const roundStartTime = await contract.roundStartTime();
  const prizePool = await contract.prizePool();
  const participants = await contract["getParticipants()"]();
  const timeUntilDraw = await contract.timeUntilDraw();
  const canDraw = await contract.canDraw();
  const canCancel = await contract.canCancel();

  console.log("\n🎲 Current Round:");
  console.log(`   Round ID: ${currentRoundId}`);
  console.log(`   State: ${formatState(Number(roundState))}`);
  console.log(`   Prize Pool: ${ethers.formatEther(prizePool)} ETH`);
  console.log(`   Participants: ${participants.length} / ${minParticipants} min`);
  console.log(`   Time Until Draw: ${formatDuration(Number(timeUntilDraw))}`);
  console.log(`   Can Draw: ${canDraw ? "✅ Yes" : "❌ No"}`);
  console.log(`   Can Cancel: ${canCancel ? "⚠️ Yes" : "❌ No"}`);

  if (participants.length > 0) {
    console.log("\n👥 Participants:");
    participants.forEach((p: string, i: number) => {
      console.log(`   ${i + 1}. ${p}`);
    });
  }

  // Owner fees
  const ownerFees = await contract.ownerFees();
  const currentRoundFees = await contract.currentRoundFees();
  const withdrawableFees = ownerFees - currentRoundFees;

  console.log("\n💰 Fees:");
  console.log(`   Total Accumulated: ${ethers.formatEther(ownerFees)} ETH`);
  console.log(`   Current Round (locked): ${ethers.formatEther(currentRoundFees)} ETH`);
  console.log(`   Withdrawable: ${ethers.formatEther(withdrawableFees)} ETH`);

  // Previous rounds info (if any)
  if (currentRoundId > 1n) {
    console.log("\n📜 Previous Rounds:");
    const showRounds = Math.min(Number(currentRoundId) - 1, 5);
    for (let i = Number(currentRoundId) - 1; i > Number(currentRoundId) - 1 - showRounds; i--) {
      const winner = await contract.roundWinners(i);
      const unclaimed = await contract.unclaimedPrizes(i);
      const roundParticipants = await contract["getParticipants(uint16)"](i);

      if (winner !== ethers.ZeroAddress) {
        console.log(`   Round ${i}: Winner=${winner.slice(0, 10)}... Unclaimed=${ethers.formatEther(unclaimed)} ETH (${roundParticipants.length} participants)`);
      } else {
        console.log(`   Round ${i}: Cancelled (${roundParticipants.length} participants)`);
      }
    }
  }

  console.log("\n" + "=".repeat(60));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
