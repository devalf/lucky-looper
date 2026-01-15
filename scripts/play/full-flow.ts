import { ethers, network } from "hardhat";
import { loadDeployment, formatDuration } from "./utils";

async function main() {
  const signers = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);
  const ticketPrice = await contract.ticketPrice();
  const minParticipants = await contract.minParticipants();

  console.log("=".repeat(60));
  console.log("🎰 LuckyLooper - Full Flow Demo");
  console.log("=".repeat(60));
  console.log(`Contract: ${deployment.proxyAddress}`);
  console.log(`Ticket Price: ${ethers.formatEther(ticketPrice)} ETH`);
  console.log(`Min Participants: ${minParticipants}`);

  // Step 1: Buy tickets
  console.log("\n" + "─".repeat(60));
  console.log("📝 STEP 1: Buying Tickets");
  console.log("─".repeat(60));

  const numBuyers = Math.max(Number(minParticipants), 3); // At least 3 or minParticipants
  const buyers = signers.slice(1, 1 + numBuyers); // Skip deployer (index 0)

  for (let i = 0; i < buyers.length; i++) {
    const buyer = buyers[i];
    console.log(`\nBuyer ${i + 1}: ${buyer.address}`);

    const hasParticipated = await contract["hasParticipated(address)"](buyer.address);
    if (hasParticipated) {
      console.log("   ⏭️  Already participated, skipping");
      continue;
    }

    const tx = await contract.connect(buyer).buyTicket({ value: ticketPrice });
    await tx.wait();
    console.log("   ✅ Ticket purchased!");
  }

  const participantCount = await contract.getParticipantCount();
  const prizePool = await contract.prizePool();
  console.log(`\n📊 After buying:`);
  console.log(`   Participants: ${participantCount}`);
  console.log(`   Prize Pool: ${ethers.formatEther(prizePool)} ETH`);

  // Step 2: Time travel (local only)
  console.log("\n" + "─".repeat(60));
  console.log("⏰ STEP 2: Time Travel");
  console.log("─".repeat(60));

  const timeUntilDraw = await contract.timeUntilDraw();
  if (timeUntilDraw > 0n) {
    if (network.name === "localhost" || network.name === "hardhat") {
      console.log(`\nAdvancing time by ${formatDuration(Number(timeUntilDraw) + 1)}...`);
      await network.provider.send("evm_increaseTime", [Number(timeUntilDraw) + 1]);
      await network.provider.send("evm_mine");
      console.log("   ✅ Time advanced!");
    } else {
      console.log(`\n⏳ Need to wait ${formatDuration(Number(timeUntilDraw))} on real network`);
      return;
    }
  } else {
    console.log("\n   ✅ Draw time already reached!");
  }

  // Step 3: Draw winner
  console.log("\n" + "─".repeat(60));
  console.log("🎲 STEP 3: Drawing Winner");
  console.log("─".repeat(60));

  const canDraw = await contract.canDraw();
  const roundIdBefore = await contract.currentRoundId();

  if (!canDraw) {
    const canCancel = await contract.canCancel();
    if (canCancel) {
      console.log("\n⚠️  Not enough participants, cancelling...");
      await contract.cancelRound();
      console.log("   Round cancelled, refunds available");
      return;
    }
    console.log("\n❌ Cannot draw yet");
    return;
  }

  console.log("\nDrawing winner...");
  const drawTx = await contract.draw();
  const receipt = await drawTx.wait();

  // Parse winner event
  let winnerAddress = "";
  let prizeAmount = 0n;

  for (const log of receipt!.logs) {
    try {
      const parsed = contract.interface.parseLog({
        topics: log.topics as string[],
        data: log.data,
      });
      if (parsed?.name === "WinnerSelected") {
        winnerAddress = parsed.args[1];
        prizeAmount = parsed.args[2];
        break;
      }
    } catch {}
  }

  console.log(`\n🎉 WINNER SELECTED!`);
  console.log(`   Round: ${roundIdBefore}`);
  console.log(`   Winner: ${winnerAddress}`);
  console.log(`   Prize: ${ethers.formatEther(prizeAmount)} ETH`);

  // Step 4: Claim prize
  console.log("\n" + "─".repeat(60));
  console.log("💰 STEP 4: Claiming Prize");
  console.log("─".repeat(60));

  const winnerSigner = signers.find(
    (s) => s.address.toLowerCase() === winnerAddress.toLowerCase()
  );

  if (!winnerSigner) {
    console.log("\n❌ Winner not in available signers");
    return;
  }

  const balanceBefore = await ethers.provider.getBalance(winnerAddress);
  console.log(`\nWinner balance before: ${ethers.formatEther(balanceBefore)} ETH`);

  const claimTx = await contract.connect(winnerSigner).claimPrize(roundIdBefore);
  const claimReceipt = await claimTx.wait();

  const balanceAfter = await ethers.provider.getBalance(winnerAddress);
  const gasUsed = claimReceipt!.gasUsed * claimReceipt!.gasPrice;

  console.log(`   ✅ Prize claimed!`);
  console.log(`   Balance after: ${ethers.formatEther(balanceAfter)} ETH`);
  console.log(`   Net gain: ${ethers.formatEther(balanceAfter - balanceBefore + gasUsed)} ETH`);

  // Final status
  console.log("\n" + "─".repeat(60));
  console.log("📊 Final Status");
  console.log("─".repeat(60));

  const newRoundId = await contract.currentRoundId();
  const ownerFees = await contract.ownerFees();
  const contractBalance = await ethers.provider.getBalance(deployment.proxyAddress);

  console.log(`\n   New Round: ${newRoundId}`);
  console.log(`   Contract Balance: ${ethers.formatEther(contractBalance)} ETH`);
  console.log(`   Owner Fees Accumulated: ${ethers.formatEther(ownerFees)} ETH`);

  console.log("\n" + "=".repeat(60));
  console.log("✅ Full lottery round completed successfully!");
  console.log("=".repeat(60));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
