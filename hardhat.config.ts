import "@nomicfoundation/hardhat-toolbox";
import "@openzeppelin/hardhat-upgrades";
import "hardhat-gas-reporter";
import "solidity-coverage";
import "dotenv/config";
import { HardhatUserConfig } from "hardhat/config";

const {
  RPC_URL = "",
  CHAIN_ID = "11155111",
  ETHERSCAN_API_KEY = "",
  REPORT_GAS = "false",
  COINMARKETCAP_API_KEY,
} = process.env;

const chainId = parseInt(CHAIN_ID);

// Collect all PRIVATE_KEY_X accounts (PRIVATE_KEY_1 = owner, PRIVATE_KEY_2-5 = test accounts)
const getAccounts = (): string[] => {
  const accounts: string[] = [];
  for (let i = 1; i <= 10; i++) {
    const key = process.env[`PRIVATE_KEY_${i}`];
    if (key && key.length > 0) {
      accounts.push(key);
    }
  }
  return accounts;
};

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.33",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    sepolia: {
      url: RPC_URL,
      accounts: getAccounts(),
      chainId: chainId,
    },
  },
  etherscan: {
    apiKey: ETHERSCAN_API_KEY,
  },
  gasReporter: {
    enabled: REPORT_GAS === "true",
    currency: "USD",
    outputFile: "gas-report.txt",
    noColors: true,
    coinmarketcap: COINMARKETCAP_API_KEY,
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};

export default config;
