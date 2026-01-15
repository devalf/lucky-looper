# LuckyLooper Deployment Guide

## Prerequisites

- Node.js 18+
- Sepolia ETH for gas fees (get from faucet)
- Alchemy/Infura RPC URL for Sepolia
- Etherscan API key for verification

## Environment Setup

Create `.env.sepolia` file:

```bash
# Network configuration
CHAIN_ID=11155111
RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_API_KEY

# Private keys (PRIVATE_KEY_1 = Owner/Deployer)
PRIVATE_KEY_1=owner_private_key_here
PRIVATE_KEY_2=test_account_2_key
PRIVATE_KEY_3=test_account_3_key
PRIVATE_KEY_4=test_account_4_key
PRIVATE_KEY_5=test_account_5_key

# Etherscan API key for contract verification
ETHERSCAN_API_KEY=your_etherscan_api_key

# Optional
REPORT_GAS=false
COINMARKETCAP_API_KEY=
```

For local development, create `.env.local` with Hardhat default accounts (see `.env.local` in repo).

## Deployment

### Deploy to Sepolia

```bash
DOTENV_CONFIG_PATH=.env.sepolia npx hardhat run scripts/deploy.ts --network sepolia
```

Default configuration (can be overridden via env vars):
- Ticket Price: 0.005 ETH
- Draw Interval: 3600 seconds (1 hour)
- Min Participants: 5
- Owner Fee: 5%

Override example:
```bash
DOTENV_CONFIG_PATH=.env.sepolia \
TICKET_PRICE=0.01 \
DRAW_INTERVAL=7200 \
MIN_PARTICIPANTS=3 \
npx hardhat run scripts/deploy.ts --network sepolia
```

### Verify on Etherscan

After deployment, verify the implementation contract:

```bash
DOTENV_CONFIG_PATH=.env.sepolia npx hardhat verify --network sepolia <IMPLEMENTATION_ADDRESS>
```

The implementation address is printed after deployment.

## Deployment Artifacts

After deployment, the following files are created:

- `deployments/sepolia-11155111.json` - Deployment details (addresses, config, timestamp)
- `.openzeppelin/sepolia.json` - OpenZeppelin manifest (required for upgrades)

## Contract Upgrade

To upgrade the contract to a new version:

```bash
DOTENV_CONFIG_PATH=.env.sepolia npx hardhat run scripts/upgrade.ts --network sepolia
```

Make sure `.openzeppelin/sepolia.json` is present and up-to-date.

## Play Scripts

Interactive scripts in `scripts/play/` for testing the lottery:

### Check Status

```bash
# Sepolia
DOTENV_CONFIG_PATH=.env.sepolia npx hardhat run scripts/play/status.ts --network sepolia

# Local
DOTENV_CONFIG_PATH=.env.local npx hardhat run scripts/play/status.ts --network localhost
```

### Buy Ticket

```bash
# Buy ticket with account index 1 (PRIVATE_KEY_2)
DOTENV_CONFIG_PATH=.env.sepolia BUYER_INDEX=1 npx hardhat run scripts/play/buy-ticket.ts --network sepolia

# Account indexes: 0=PRIVATE_KEY_1 (owner), 1=PRIVATE_KEY_2, 2=PRIVATE_KEY_3, etc.
```

### Draw Winner

```bash
DOTENV_CONFIG_PATH=.env.sepolia npx hardhat run scripts/play/draw.ts --network sepolia
```

### Claim Prize

```bash
# Claim prize for round 1
DOTENV_CONFIG_PATH=.env.sepolia ROUND_ID=1 npx hardhat run scripts/play/claim.ts --network sepolia
```

### Withdraw Owner Fees

```bash
DOTENV_CONFIG_PATH=.env.sepolia npx hardhat run scripts/play/withdraw-fees.ts --network sepolia
```

## Current Deployment (Sepolia)

| Contract | Address |
|----------|---------|
| Proxy | `0x8951AD20882BDBFE42b3Dea264193BeCaE670e4b` |
| Implementation | `0x08DD65902C7574aa26Bf237f84b48e5BC3A9ACE4` |

Etherscan: https://sepolia.etherscan.io/address/0x8951AD20882BDBFE42b3Dea264193BeCaE670e4b
