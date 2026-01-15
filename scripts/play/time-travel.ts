import { ethers, network } from "hardhat";
import { loadDeployment, formatDuration } from "./utils";

async function main() {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  if (network.name !== "localhost" && network.name !== "hardhat") {
    throw new Error("Time travel only works on local networks!");
  }

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);

  const timeUntilDraw = await contract.timeUntilDraw();

  console.log("=".repeat(50));
  console.log("Time Travel (Local Network Only)");
  console.log("=".repeat(50));

  if (timeUntilDraw === 0n) {
    console.log("\n✅ Draw time already reached!");
    return;
  }

  // Get seconds from env or use time until draw + 1
  const seconds = parseInt(process.env.SECONDS || String(Number(timeUntilDraw) + 1));

  console.log(`\nCurrent time until draw: ${formatDuration(Number(timeUntilDraw))}`);
  console.log(`Advancing time by: ${formatDuration(seconds)}`);

  // Increase time
  await network.provider.send("evm_increaseTime", [seconds]);
  await network.provider.send("evm_mine");

  const newTimeUntilDraw = await contract.timeUntilDraw();
  const canDraw = await contract.canDraw();
  const canCancel = await contract.canCancel();

  console.log(`\n✅ Time advanced!`);
  console.log(`   New time until draw: ${formatDuration(Number(newTimeUntilDraw))}`);
  console.log(`   Can Draw: ${canDraw ? "✅ Yes" : "❌ No"}`);
  console.log(`   Can Cancel: ${canCancel ? "⚠️ Yes" : "❌ No"}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
