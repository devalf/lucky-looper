import { ethers, network } from "hardhat";
import { loadDeployment } from "./utils";

async function main() {
  const [caller] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);

  console.log("=".repeat(50));
  console.log("Draw Winner");
  console.log("=".repeat(50));
  console.log(`Contract: ${deployment.proxyAddress}`);
  console.log(`Caller: ${caller.address}`);

  const canDraw = await contract.canDraw();
  const canCancel = await contract.canCancel();
  const participantCount = await contract.getParticipantCount();
  const minParticipants = await contract.minParticipants();
  const timeUntilDraw = await contract.timeUntilDraw();

  console.log(`\nRound Status:`);
  console.log(`  Participants: ${participantCount} / ${minParticipants} min`);
  console.log(`  Time until draw: ${timeUntilDraw}s`);
  console.log(`  Can Draw: ${canDraw}`);
  console.log(`  Can Cancel: ${canCancel}`);

  if (timeUntilDraw > 0n) {
    console.log(`\n⏳ Need to wait ${timeUntilDraw} seconds...`);
    console.log(`   Use: npx hardhat run scripts/play/time-travel.ts --network localhost`);
    return;
  }

  if (canCancel) {
    console.log("\n⚠️  Not enough participants. Cancelling round...");
    const tx = await contract.cancelRound();
    const receipt = await tx.wait();

    console.log(`\n✅ Round cancelled!`);
    console.log(`   TX Hash: ${receipt?.hash}`);

    const newRoundId = await contract.currentRoundId();
    console.log(`   New Round: ${newRoundId}`);
    return;
  }

  if (!canDraw) {
    console.log("\n❌ Cannot draw yet. Check status.");
    return;
  }

  console.log("\nDrawing winner...");
  const tx = await contract.draw();
  const receipt = await tx.wait();

  // Find WinnerSelected event
  const winnerEvent = receipt?.logs.find((log) => {
    try {
      const parsed = contract.interface.parseLog({
        topics: log.topics as string[],
        data: log.data,
      });
      return parsed?.name === "WinnerSelected";
    } catch {
      return false;
    }
  });

  if (winnerEvent) {
    const parsed = contract.interface.parseLog({
      topics: winnerEvent.topics as string[],
      data: winnerEvent.data,
    });
    console.log(`\n🎉 Winner Selected!`);
    console.log(`   Round: ${parsed?.args[0]}`);
    console.log(`   Winner: ${parsed?.args[1]}`);
    console.log(`   Prize: ${ethers.formatEther(parsed?.args[2])} ETH`);
  }

  console.log(`\n   TX Hash: ${receipt?.hash}`);
  console.log(`   Gas Used: ${receipt?.gasUsed}`);

  const newRoundId = await contract.currentRoundId();
  console.log(`\nNew round started: ${newRoundId}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
