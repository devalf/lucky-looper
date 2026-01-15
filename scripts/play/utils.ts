import * as fs from "fs";
import * as path from "path";

export interface DeploymentInfo {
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
}

export function loadDeployment(networkName: string, chainId: number): DeploymentInfo | null {
  const deploymentsDir = path.join(__dirname, "..", "..", "deployments");
  const filename = `${networkName}-${chainId}.json`;
  const filepath = path.join(deploymentsDir, filename);

  if (!fs.existsSync(filepath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(filepath, "utf-8"));
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "0s";

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0) parts.push(`${secs}s`);

  return parts.join(" ");
}

export function formatState(state: number): string {
  const states = ["ACTIVE", "COMPLETED", "CANCELLED"];
  return states[state] || "UNKNOWN";
}
