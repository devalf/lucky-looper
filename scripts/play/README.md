# LuckyLooper Play Scripts

Interactive scripts to test and play with the LuckyLooper lottery contract on local or test networks.

## Prerequisites

1. Deploy the contract first:
```bash
# Start local node (terminal 1)
npx hardhat node

# Deploy (terminal 2)
npx hardhat run scripts/deploy.ts --network localhost
```

## Quick Start

Run a complete lottery round automatically:

```bash
npx hardhat run scripts/play/full-flow.ts --network localhost
```

This will:
1. Buy tickets from multiple accounts
2. Fast-forward time to draw period
3. Draw a winner
4. Claim the prize
5. Show final status

## Individual Scripts

### Check Balances

```bash
npx hardhat run scripts/play/balances.ts --network localhost
```

Shows ETH balances of all accounts and the contract.

### Check Status

```bash
npx hardhat run scripts/play/status.ts --network localhost
```

Shows contract info, current round state, participants, prize pool, and previous rounds.

### Buy Ticket

```bash
# Default: uses account index 1
npx hardhat run scripts/play/buy-ticket.ts --network localhost

# Specify account index (0-19 available on local network)
BUYER_INDEX=2 npx hardhat run scripts/play/buy-ticket.ts --network localhost
```

### Time Travel (Local Only)

Skip waiting for draw interval on local network:

```bash
npx hardhat run scripts/play/time-travel.ts --network localhost

# Or specify custom seconds
SECONDS=7200 npx hardhat run scripts/play/time-travel.ts --network localhost
```

### Draw Winner

```bash
npx hardhat run scripts/play/draw.ts --network localhost
```

Draws winner if conditions are met, or cancels round if not enough participants.

### Claim Prize

```bash
# Default: round 1
npx hardhat run scripts/play/claim.ts --network localhost

# Specify round
ROUND_ID=2 npx hardhat run scripts/play/claim.ts --network localhost
```

## Example Session

```bash
# Terminal 1: Start node
npx hardhat node

# Terminal 2: Deploy and play
npx hardhat run scripts/deploy.ts --network localhost

# Check initial status
npx hardhat run scripts/play/status.ts --network localhost

# Buy tickets from different accounts
BUYER_INDEX=1 npx hardhat run scripts/play/buy-ticket.ts --network localhost
BUYER_INDEX=2 npx hardhat run scripts/play/buy-ticket.ts --network localhost

# Skip to draw time
npx hardhat run scripts/play/time-travel.ts --network localhost

# Draw winner
npx hardhat run scripts/play/draw.ts --network localhost

# Claim prize
ROUND_ID=1 npx hardhat run scripts/play/claim.ts --network localhost

# Check final status
npx hardhat run scripts/play/status.ts --network localhost
```

## Network Support

| Script | localhost | sepolia |
|--------|-----------|---------|
| balances | Yes | Yes |
| status | Yes | Yes |
| buy-ticket | Yes | Yes |
| time-travel | Yes | No |
| draw | Yes | Yes |
| claim | Yes | Yes |
| full-flow | Yes | Partial* |

*On real networks, you must wait for the actual draw interval to pass.

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `BUYER_INDEX` | Account index for buying tickets | 1 |
| `ROUND_ID` | Round ID for claiming prizes | 1 |
| `SECONDS` | Seconds to advance time | auto |
