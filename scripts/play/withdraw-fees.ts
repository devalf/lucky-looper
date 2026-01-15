import { ethers, network } from "hardhat";
import { loadDeployment } from "./utils";

async function main() {
  const [owner] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const deployment = loadDeployment(network.name, chainId);
  if (!deployment) {
    throw new Error(`No deployment found. Run deploy.ts first.`);
  }

  const contract = await ethers.getContractAt("LuckyLooper", deployment.proxyAddress);

  console.log("=".repeat(50));
  console.log("Withdraw Owner Fees");
  console.log("=".repeat(50));
  console.log(`Contract: ${deployment.proxyAddress}`);
  console.log(`Owner: ${owner.address}`);

  // Check if caller is owner
  const contractOwner = await contract.owner();
  if (contractOwner.toLowerCase() !== owner.address.toLowerCase()) {
    console.log(`\n❌ You are not the owner!`);
    console.log(`   Contract owner: ${contractOwner}`);
    return;
  }

  const ownerFees = await contract.ownerFees();
  const currentRoundFees = await contract.currentRoundFees();
  const withdrawableFees = ownerFees - currentRoundFees;

  console.log(`\nFees Status:`);
  console.log(`  Total Accumulated: ${ethers.formatEther(ownerFees)} ETH`);
  console.log(`  Current Round (locked): ${ethers.formatEther(currentRoundFees)} ETH`);
  console.log(`  Withdrawable: ${ethers.formatEther(withdrawableFees)} ETH`);

  if (withdrawableFees === 0n) {
    console.log("\n⚠️  No fees available to withdraw.");
    return;
  }

  const balanceBefore = await ethers.provider.getBalance(owner.address);

  console.log("\nWithdrawing fees...");
  const tx = await contract.withdrawFees();
  const receipt = await tx.wait();

  const balanceAfter = await ethers.provider.getBalance(owner.address);
  const gasCost = receipt!.gasUsed * receipt!.gasPrice;

  console.log(`\n✅ Fees withdrawn!`);
  console.log(`   TX Hash: ${receipt?.hash}`);
  console.log(`   Gas Used: ${receipt?.gasUsed}`);
  console.log(`   Balance Before: ${ethers.formatEther(balanceBefore)} ETH`);
  console.log(`   Balance After: ${ethers.formatEther(balanceAfter)} ETH`);
  console.log(`   Net Gain: ${ethers.formatEther(balanceAfter - balanceBefore + gasCost)} ETH`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
