# Token Pools Calldata Generator

[![CI](https://github.com/smartcontractkit/token-pools-calldata/actions/workflows/ci.yml/badge.svg)](https://github.com/smartcontractkit/token-pools-calldata/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node: >=22.0.0](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen)](package.json)
[![pnpm](https://img.shields.io/badge/maintained%20with-pnpm-cc00ff.svg)](https://pnpm.io/)

> **Disclaimer**
>
> _This repository contains example code of how a Chainlink product or service can be used. It is provided solely to demonstrate a potential integration approach and is not intended for production. This repository is provided "AS IS" without warranties of any kind, has not been audited, may be incomplete, and may be missing key checks or error handling mechanisms. You are solely responsible for testing and simulating all code and transactions, validating functionality on testnet environments, and conducting comprehensive security, technical, and engineering reviews before deploying anything to any mainnet or production environments. SmartContract Chainlink Limited SEZC (“Chainlink Labs”) disclaims all liability for any loss or damage arising from or related to your use of or reliance on this repository. Chainlink Labs does not represent or warrant that the repository will be uninterrupted, available at any particular time, or error-free._

A CLI tool to generate calldata for CCIP TokenPool contract interactions. Supports deploying tokens and pools across EVM chains, configuring cross-chain settings, and managing token permissions. Outputs raw calldata, Safe Transaction Builder JSON, or wallet-agnostic transaction JSON.

## Table of Contents

- [What This Tool Does](#what-this-tool-does)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Input File Reference](#input-file-reference)
- [Quick Start: Deploy Cross-Chain Token](#quick-start-deploy-cross-chain-token-base-sepolia--ethereum-sepolia)
- [Finding Chain Selectors and Factory Addresses](#finding-chain-selectors-and-factory-addresses)
- [Commands](#commands)
  - [generate-token-deployment](#generate-token-deployment)
  - [generate-pool-deployment](#generate-pool-deployment)
  - [generate-chain-update](#generate-chain-update)
  - [generate-mint](#generate-mint)
  - [generate-accept-ownership](#generate-accept-ownership)
  - [generate-register-admin](#generate-register-admin)
  - [generate-token-admin-registry](#generate-token-admin-registry)
  - [generate-grant-roles](#generate-grant-roles)
  - [generate-allow-list-updates](#generate-allow-list-updates)
  - [generate-rate-limiter-config](#generate-rate-limiter-config)
  - [generate-finality-config](#generate-finality-config)
  - [generate-update-advanced-pool-hooks](#generate-update-advanced-pool-hooks)
  - [check-roles](#check-roles)
  - [check-owner](#check-owner)
  - [check-pool-config](#check-pool-config)
  - [check-token-admin-registry](#check-token-admin-registry)
- [Advanced Configuration](#advanced-configuration)
  - [Multiple Pool Addresses Per Remote Chain](#multiple-pool-addresses-per-remote-chain)
  - [EVM ↔ SVM (Solana) Cross-Chain](#evm--svm-solana-cross-chain)
  - [Batch Operations](#batch-operations)
  - [Remote Token Pools During Deployment](#remote-token-pools-during-deployment)
- [Understanding CREATE2](#understanding-create2)
- [Output Formats](#output-formats)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Project Structure](#project-structure)
- [Additional Resources](#additional-resources)

## What This Tool Does

This CLI tool generates transactions in JSON format compatible with Safe wallet UI for Cross-Chain Token (CCT) operations. Projects using Safe multisig can upload the generated JSON files directly into their Safe Transaction Builder interface to execute operations securely.

**Primary Use Case**: Managing Cross-Chain Tokens (CCT) through Safe multisig wallets

**Supported Operations**:

- **Deploy tokens and pools** through TokenPoolFactory (uses CREATE2 for deterministic addresses)
- **Register tokens** in the Token Admin Registry
- **Configure token pools** for cross-chain transfers:
  - Add/remove remote chain connections
  - Configure rate limiters (transfer volume limits)
  - Manage sender allow lists
- **Grant/revoke roles** (mint and burn permissions)
- **Mint tokens** for testing and operations

**Output Formats**:

- **Safe JSON** (`-f safe-json`): Safe Transaction Builder JSON files for Safe UI import
- **Raw Calldata** (`-f calldata`): Hex-encoded function calls for direct contract interaction
- **Transaction JSON** (`-f json`): Wallet-agnostic JSON with `to`, `value`, `data` fields for use with any SDK (ethers.js, viem, Avocado, etc.)

## Prerequisites

- Node.js >= 22.0.0
- pnpm: `npm install -g pnpm`
- A Safe multisig wallet (for safe-json format)
- Chain selectors and factory addresses for your chains ([see reference](#finding-chain-selectors-and-factory-addresses))

## Installation

```bash
# Clone the repository
git clone https://github.com/smartcontractkit/token-pools-calldata.git
cd token-pools-calldata

# Install dependencies
pnpm install

# Verify installation
pnpm start --help
```

## Input File Reference

All input files are in JSON format. Ready-to-use examples are in the `examples/` directory.

### Token Deployment (`examples/token-and-pool-deployment.json`)

| Field              | Type   | Description                                                     |
| ------------------ | ------ | --------------------------------------------------------------- |
| `name`             | string | Token name displayed in wallets and explorers                   |
| `symbol`           | string | Token ticker symbol (e.g., `ETH`, `USDC`)                       |
| `decimals`         | number | Decimal places. Use `18` for standard tokens, `6` for USDC-like |
| `maxSupply`        | string | Maximum supply in wei (see conversion below)                    |
| `preMint`          | string | Tokens minted to deployer on deployment, in wei                 |
| `poolType`         | string | `"BurnMintTokenPool"` (default) or `"LockReleaseTokenPool"`      |
| `remoteTokenPools` | array  | Remote chain configs. Leave as `[]` for initial deployment      |

**Wei Conversion**: Token amounts are specified in wei (smallest unit). Multiply the human-readable amount by `10^decimals`:

| Human Amount     | Decimals | Wei Value                     |
| ---------------- | -------- | ----------------------------- |
| 1,000,000 tokens | 18       | `"1000000000000000000000000"` |
| 100,000 tokens   | 18       | `"100000000000000000000000"`  |
| 1,000 tokens     | 18       | `"1000000000000000000000"`    |
| 1,000,000 tokens | 6        | `"1000000000000"`             |

### Chain Update (`examples/chain-update.json`)

Format: `[chainsToRemove, chainsToAdd]`

| Field                       | Type     | Description                                                                                                 |
| --------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `remoteChainSelector`       | string   | CCIP chain selector (uint64). See [Finding Chain Selectors](#finding-chain-selectors-and-factory-addresses) |
| `remotePoolAddresses`       | string[] | Pool addresses on remote chain                                                                              |
| `remoteTokenAddress`        | string   | Token address on remote chain                                                                               |
| `outboundRateLimiterConfig` | object   | Rate limits for tokens sent TO remote chain                                                                 |
| `inboundRateLimiterConfig`  | object   | Rate limits for tokens received FROM remote chain                                                           |
| `remoteChainType`           | string   | `"evm"` for Ethereum-like chains, `"svm"` for Solana                                                        |

### Rate Limiter Config

| Field       | Type    | Description                                   |
| ----------- | ------- | --------------------------------------------- |
| `isEnabled` | boolean | Enable/disable rate limiting                  |
| `capacity`  | string  | Maximum tokens transferable at once (wei)     |
| `rate`      | string  | Bucket refill rate in tokens per second (wei) |

**Capacity/Rate Values** (for 18-decimal tokens):

| Use Case   | Capacity       | Rate       | Capacity (wei)                | Rate (wei)                  |
| ---------- | -------------- | ---------- | ----------------------------- | --------------------------- |
| Test/Dev   | 100,000 tokens | 1,000/sec  | `"100000000000000000000000"`  | `"1000000000000000000000"`  |
| Low Volume | 1M tokens      | 10,000/sec | `"1000000000000000000000000"` | `"10000000000000000000000"` |

## Quick Start: Deploy Cross-Chain Token (Base Sepolia ↔ Ethereum Sepolia)

This guide deploys a cross-chain token between Base Sepolia and Ethereum Sepolia.

### Before You Start

Export these variables once in your terminal session. Every command in this guide references them directly — no manual substitution needed.

```bash
# Your Safe multisig and owner addresses
export SAFE_ADDRESS=0xYourSafeAddress
export OWNER_ADDRESS=0xYourOwnerAddress

# Shared deployment salt (same on both chains = deterministic matching addresses)
export SALT=0x0000000000000000000000000000000000000000000000000000000000000001

# Chain-specific factory addresses (TokenPoolFactory 2.0.0)
export BASE_FACTORY=0x2222222222222222222222222222222222222222
export ETH_FACTORY=0x1111111111111111111111111111111111111111

# Chain IDs
export BASE_CHAIN_ID=84532
export ETH_CHAIN_ID=11155111

# Chain selectors (used in cross-chain config files)
export BASE_SELECTOR=10344971235874465080
export ETH_SELECTOR=16015286601757825753

# TokenAdminRegistry addresses (find via CCIP Directory)
export BASE_REGISTRY=0x4444444444444444444444444444444444444444
export ETH_REGISTRY=0x3333333333333333333333333333333333333333
```

**Chain Reference:**

| Chain            | Chain ID   | Chain Selector         | Factory Address (v2.0.0)                     |
| ---------------- | ---------- | ---------------------- | -------------------------------------------- |
| Base Sepolia     | `84532`    | `10344971235874465080` | `0x2222222222222222222222222222222222222222` |
| Ethereum Sepolia | `11155111` | `16015286601757825753` | `0x1111111111111111111111111111111111111111` |

### Create the input and output directories

```bash
mkdir -p input output
```

### Step 1: Deploy Token + Pool on Both Chains

> **Note:** TokenPoolFactory 2.0.0 automatically assigns the deployed pool in the Token Admin Registry and nominates your Safe as the pending CCIP admin — no separate `generate-register-admin` or `generate-token-admin-registry --method set-pool` transactions required. You do need to accept the admin role transfer in Step 3.

Write the token configuration to `input/token-deployment.json`. Edit `name`, `symbol`, `maxSupply`, and `preMint` to suit your token (see [Input File Reference](#input-file-reference) for field descriptions and wei conversion):

```bash
cat > input/token-deployment.json << 'EOF'
{
  "name": "My Token",
  "symbol": "MTK",
  "decimals": 18,
  "maxSupply": "1000000000000000000000000",
  "preMint": "100000000000000000000000",
  "remoteTokenPools": []
}
EOF
```

**Deploy on Base Sepolia:**

```bash
pnpm start generate-token-deployment \
  -i input/token-deployment.json \
  -d $BASE_FACTORY \
  --salt $SALT \
  -f safe-json \
  -s $SAFE_ADDRESS \
  -w $OWNER_ADDRESS \
  -c $BASE_CHAIN_ID \
  -o output/base-token-deployment.json
```

**Deploy on Ethereum Sepolia:**

```bash
pnpm start generate-token-deployment \
  -i input/token-deployment.json \
  -d $ETH_FACTORY \
  --salt $SALT \
  -f safe-json \
  -s $SAFE_ADDRESS \
  -w $OWNER_ADDRESS \
  -c $ETH_CHAIN_ID \
  -o output/eth-token-deployment.json
```

| Flag     | Description                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| `-i`     | Path to input JSON file with token configuration                                                                 |
| `-d`     | TokenPoolFactory contract address                                                                                |
| `--salt` | 32-byte hex value for deterministic deployment. Use the same salt on both chains for predictable addresses       |
| `-f`     | Output format: `safe-json` for Safe Transaction Builder, `calldata` for raw hex, `json` for wallet-agnostic JSON |
| `-s`     | Your Safe multisig address                                                                                       |
| `-w`     | Address of the Safe owner signing the transaction                                                                |
| `-c`     | Chain ID where the transaction will execute                                                                      |
| `-o`     | Output file path                                                                                                 |

**Execute and record outputs:**

1. Import `output/base-token-deployment.json` into [Safe Transaction Builder](https://app.safe.global) and execute
2. Import `output/eth-token-deployment.json` into Safe Transaction Builder and execute
3. From each transaction's logs, find the "Created" contract addresses. The number depends on pool type:

   **BurnMintTokenPool** (default — 2 contracts):
   - **1st** "Created" → Token contract
   - **2nd** "Created" → Token Pool contract

   **LockReleaseTokenPool** (3 contracts — factory auto-deploys a lockbox):
   - **1st** "Created" → Token contract
   - **2nd** "Created" → LockBox contract
   - **3rd** "Created" → Token Pool contract

4. Export the deployed addresses into your session:

```bash
# Base Sepolia addresses (from Step 1 transaction logs)
export BASE_TOKEN_ADDRESS=0x...
export BASE_POOL_ADDRESS=0x...
# export BASE_LOCK_BOX_ADDRESS=0x...  # LockReleaseTokenPool only (2nd "Created")

# Ethereum Sepolia addresses (from Step 1 transaction logs)
export ETH_TOKEN_ADDRESS=0x...
export ETH_POOL_ADDRESS=0x...
# export ETH_LOCK_BOX_ADDRESS=0x...   # LockReleaseTokenPool only (2nd "Created")
```

### Step 2: Accept Ownership

The factory initiates ownership transfers for all deployed contracts:

- **Token (CrossChainToken 2.0.0)**: calls `beginDefaultAdminTransfer(safeAddress)` — uses OpenZeppelin `AccessControlDefaultAdminRules`. You must call `acceptDefaultAdminTransfer()` to finalise. Use `--method default-admin`.
- **Pool (BurnMintTokenPool / LockReleaseTokenPool 2.0.0)**: calls `transferOwnership(safeAddress)` — uses the Chainlink two-step Ownable pattern. You must call `acceptOwnership()` to finalise. Use the default (no `--method` flag needed).
- **LockBox (LockReleaseTokenPool only)**: also uses the Chainlink two-step Ownable pattern. Accept the same way as the pool.

```bash
# Base Sepolia: token (AccessControlDefaultAdminRules — use --method default-admin)
pnpm start generate-accept-ownership \
  -a $BASE_TOKEN_ADDRESS \
  --method default-admin \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-token-ownership.json

# Base Sepolia: lockbox (LockReleaseTokenPool only — skip if using BurnMintTokenPool)
pnpm start generate-accept-ownership \
  -a $BASE_LOCK_BOX_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-lockbox-ownership.json

# Base Sepolia: pool (Ownable — acceptOwnership, default)
pnpm start generate-accept-ownership \
  -a $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-pool-ownership.json

# Ethereum Sepolia: token (AccessControlDefaultAdminRules — use --method default-admin)
pnpm start generate-accept-ownership \
  -a $ETH_TOKEN_ADDRESS \
  --method default-admin \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-token-ownership.json

# Ethereum Sepolia: lockbox (LockReleaseTokenPool only — skip if using BurnMintTokenPool)
pnpm start generate-accept-ownership \
  -a $ETH_LOCK_BOX_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-lockbox-ownership.json

# Ethereum Sepolia: pool (Ownable — acceptOwnership, default)
pnpm start generate-accept-ownership \
  -a $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-pool-ownership.json
```

| Flag       | Description                                                                           |
| ---------- | ------------------------------------------------------------------------------------- |
| `-a`       | Contract address to accept ownership of (token, lockbox, or pool)                    |
| `--method` | `default-admin` for CrossChainToken (uses `acceptDefaultAdminTransfer()`); `ownable` (default) for lockbox and pools (uses `acceptOwnership()`) |

**Execute:**

> **Tip:** To reduce the number of signatures, batch all transactions for the same chain. In Safe Transaction Builder, import all JSON files for the same chain, then execute them as a single batched transaction.

1. **Base Sepolia**: Import `base-accept-token-ownership.json`, `base-accept-lockbox-ownership.json` (if using LockRelease), and `base-accept-pool-ownership.json`, batch and execute
2. **Ethereum Sepolia**: Import `eth-accept-token-ownership.json`, `eth-accept-lockbox-ownership.json` (if using LockRelease), and `eth-accept-pool-ownership.json`, batch and execute

### Step 3: Accept CCIP Admin Role

The factory nominates your Safe as the pending CCIP admin in the Token Admin Registry, but your Safe must call `acceptAdminRole()` to claim it. Until this is done, the factory retains the registry admin role. Claiming it gives your Safe full control over pool associations for the token (required if you ever upgrade to a new pool version).

```bash
pnpm start generate-token-admin-registry \
  --token-admin-registry $BASE_REGISTRY \
  --token $BASE_TOKEN_ADDRESS \
  --method accept-admin \
  --format safe-json --safe $SAFE_ADDRESS --owner $OWNER_ADDRESS --chain-id $BASE_CHAIN_ID \
  --output output/base-accept-admin.json

pnpm start generate-token-admin-registry \
  --token-admin-registry $ETH_REGISTRY \
  --token $ETH_TOKEN_ADDRESS \
  --method accept-admin \
  --format safe-json --safe $SAFE_ADDRESS --owner $OWNER_ADDRESS --chain-id $ETH_CHAIN_ID \
  --output output/eth-accept-admin.json
```

**Execute:** Import and execute `base-accept-admin.json` on Base Sepolia and `eth-accept-admin.json` on Ethereum Sepolia. After execution, `check-token-admin-registry` will show your Safe as `administrator` with no pending transfer.

### Step 4: Configure Cross-Chain Connections

Each pool must know about its counterpart on the other chain. Write the chain update config files using the addresses exported in Step 1:

**`input/base-to-eth.json`** — configures the Base Sepolia pool to recognise the Ethereum Sepolia pool:

```bash
cat > input/base-to-eth.json << EOF
[
  [],
  [
    {
      "remoteChainSelector": "$ETH_SELECTOR",
      "remotePoolAddresses": ["$ETH_POOL_ADDRESS"],
      "remoteTokenAddress": "$ETH_TOKEN_ADDRESS",
      "outboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "inboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "remoteChainType": "evm"
    }
  ]
]
EOF
```

**`input/eth-to-base.json`** — configures the Ethereum Sepolia pool to recognise the Base Sepolia pool:

```bash
cat > input/eth-to-base.json << EOF
[
  [],
  [
    {
      "remoteChainSelector": "$BASE_SELECTOR",
      "remotePoolAddresses": ["$BASE_POOL_ADDRESS"],
      "remoteTokenAddress": "$BASE_TOKEN_ADDRESS",
      "outboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "inboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "remoteChainType": "evm"
    }
  ]
]
EOF
```

**Generate transactions:**

```bash
# Configure Base Sepolia pool
pnpm start generate-chain-update \
  -i input/base-to-eth.json \
  -p $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-chain-update.json

# Configure Ethereum Sepolia pool
pnpm start generate-chain-update \
  -i input/eth-to-base.json \
  -p $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-chain-update.json
```

| Flag | Description                                                    |
| ---- | -------------------------------------------------------------- |
| `-i` | Path to chain update JSON file                                 |
| `-p` | Pool address to configure (the local pool, not the remote one) |

**Execute:** Import and execute both JSON files in Safe.

### Done

Your cross-chain token is configured. Summary of what you deployed:

| Chain            | Token                    | Pool                    |
| ---------------- | ------------------------ | ----------------------- |
| Base Sepolia     | `$BASE_TOKEN_ADDRESS`    | `$BASE_POOL_ADDRESS`    |
| Ethereum Sepolia | `$ETH_TOKEN_ADDRESS`     | `$ETH_POOL_ADDRESS`     |

Your Safe received the preMinted tokens (100,000 MTK in the example config). To mint additional tokens, use the [`generate-mint`](#generate-mint) command.

To transfer tokens cross-chain, interact with the CCIP Router contract. See the [CCIP Documentation](https://docs.chain.link/ccip) for instructions.

## Finding Chain Selectors and Factory Addresses

Chain selectors and TokenPoolFactory addresses are available from the CCIP Directory:

- **Mainnet**: https://docs.chain.link/ccip/directory/mainnet
- **Testnet**: https://docs.chain.link/ccip/directory/testnet

Look up `selector` (used in `remoteChainSelector`) and `tokenPoolFactory` (used in `-d` flag) for your chain.

**Common Testnet Values:**

| Chain            | Chain ID | Chain Selector         | Factory Address (v2.0.0)                     |
| ---------------- | -------- | ---------------------- | -------------------------------------------- |
| Ethereum Sepolia | 11155111 | `16015286601757825753` | `0x1111111111111111111111111111111111111111` |
| Base Sepolia     | 84532    | `10344971235874465080` | `0x2222222222222222222222222222222222222222` |
| Arbitrum Sepolia | 421614   | `3478487238524512106`  | Check Directory                              |
| Optimism Sepolia | 11155420 | `5224473277236331295`  | Check Directory                              |

## Commands

### generate-token-deployment

Deploy a new CrossChainToken and TokenPool together using TokenPoolFactory. Supports both `BurnMintTokenPool` and `LockReleaseTokenPool` — defaults to `BurnMintTokenPool` if `poolType` is omitted.

**Usage:**

```bash
pnpm start generate-token-deployment \
  -i <input-file> \
  -d <factory-address> \
  --salt <32-byte-hex> \
  -s <safe-address> \
  [-f calldata|safe-json|json] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-i, --input <path>`: Input JSON file (required)
- `-d, --deployer <address>`: TokenPoolFactory address (required)
- `--salt <bytes32>`: 32-byte salt for CREATE2 (required)
- `-s, --safe <address>`: Safe address (required — used as `futureOwner` in the factory call)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Write input file:**

```bash
cat > input/token-deployment.json << 'EOF'
{
  "name": "My Token",
  "symbol": "MTK",
  "decimals": 18,
  "maxSupply": "1000000000000000000000000",
  "preMint": "100000000000000000000000",
  "remoteTokenPools": []
}
EOF
```

See [Input File Reference](#input-file-reference) for field descriptions and wei conversion.

- `poolType`: `"BurnMintTokenPool"` (default) or `"LockReleaseTokenPool"` (optional)
- `remoteTokenPools`: Array of remote chain configurations (optional, see [Advanced Configuration](#advanced-configuration))

**Examples:**

```bash
# Ethereum Sepolia
pnpm start generate-token-deployment \
  -i input/token-deployment.json \
  -d $ETH_FACTORY \
  --salt $SALT \
  -f safe-json \
  -s $SAFE_ADDRESS \
  -w $OWNER_ADDRESS \
  -c $ETH_CHAIN_ID \
  -o output/eth-token-deployment.json

# Base Sepolia
pnpm start generate-token-deployment \
  -i input/token-deployment.json \
  -d $BASE_FACTORY \
  --salt $SALT \
  -f safe-json \
  -s $SAFE_ADDRESS \
  -w $OWNER_ADDRESS \
  -c $BASE_CHAIN_ID \
  -o output/base-token-deployment.json
```

**Deployment outputs:**

The number of contracts created depends on `poolType`:

| Pool Type | Contracts created | Creation order |
|-----------|-------------------|----------------|
| `BurnMintTokenPool` (default) | 2 | Token → Pool |
| `LockReleaseTokenPool` | 3 | Token → LockBox → Pool |

The factory auto-deploys an `ERC20LockBox` for LockRelease when no lockbox address is provided.

Export addresses from the transaction logs:

```bash
# BurnMintTokenPool — 2 "Created" addresses in logs
export TOKEN_ADDRESS=0x...  # 1st "Created"
export POOL_ADDRESS=0x...   # 2nd "Created"

# LockReleaseTokenPool — 3 "Created" addresses in logs
export TOKEN_ADDRESS=0x...    # 1st "Created"
export LOCK_BOX_ADDRESS=0x... # 2nd "Created"
export POOL_ADDRESS=0x...     # 3rd "Created"
```

### generate-pool-deployment

Deploy a TokenPool for an existing ERC20 token.

**Usage:**

```bash
pnpm start generate-pool-deployment \
  -i <input-file> \
  -d <factory-address> \
  --salt <32-byte-hex> \
  -s <safe-address> \
  [-f calldata|safe-json|json] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-i, --input <path>`: Input JSON file (required)
- `-d, --deployer <address>`: TokenPoolFactory address (required)
- `--salt <bytes32>`: 32-byte salt for CREATE2 (required)
- `-s, --safe <address>`: Safe address (required — used as `futureOwner` in the factory call)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Write input file:**

```bash
cat > input/pool-deployment.json << 'EOF'
{
  "token": "0x5555555555555555555555555555555555555555",
  "decimals": 18,
  "poolType": "BurnMintTokenPool",
  "remoteTokenPools": []
}
EOF
```

**Fields:**

- `token`: Existing token contract address (validated Ethereum address)
- `decimals`: Token decimals (number)
- `poolType`: `"BurnMintTokenPool"` or `"LockReleaseTokenPool"`
- `remoteTokenPools`: Array of remote chain configurations (optional)

**Examples:**

```bash
export TOKEN_ADDRESS=0x5555555555555555555555555555555555555555

# Ethereum Sepolia
pnpm start generate-pool-deployment \
  -i input/pool-deployment.json \
  -d $ETH_FACTORY \
  --salt $SALT \
  -f safe-json \
  -s $SAFE_ADDRESS \
  -w $OWNER_ADDRESS \
  -c $ETH_CHAIN_ID \
  -o output/eth-pool-deployment.json

# Base Sepolia
pnpm start generate-pool-deployment \
  -i input/pool-deployment.json \
  -d $BASE_FACTORY \
  --salt $SALT \
  -f safe-json \
  -s $SAFE_ADDRESS \
  -w $OWNER_ADDRESS \
  -c $BASE_CHAIN_ID \
  -o output/base-pool-deployment.json
```

**Deployment outputs:**

| Pool Type | Contracts created | Creation order |
|-----------|-------------------|----------------|
| `BurnMintTokenPool` | 1 | Pool |
| `LockReleaseTokenPool` (no `lockBox` in input) | 2 | LockBox → Pool |
| `LockReleaseTokenPool` (with `lockBox` in input) | 1 | Pool |

For LockRelease without a pre-existing lockbox, export both addresses from the transaction logs:

```bash
export LOCK_BOX_ADDRESS=0x... # 1st "Created"
export POOL_ADDRESS=0x...     # 2nd "Created"
```

> **Note:** The factory also initiates an ownership transfer for the auto-deployed LockBox. Accept it with `generate-accept-ownership` the same way as the pool (no `--method` flag needed).

**Pool Types:**

| Pool Type            | When to Use                                                     | Requirements                           |
| -------------------- | --------------------------------------------------------------- | -------------------------------------- |
| BurnMintTokenPool    | Token should be burned on source chain, minted on destination   | Token must implement burn/mint methods |
| LockReleaseTokenPool | Token should be locked on source chain, released on destination | Standard ERC20 token                   |

### generate-chain-update

Configure cross-chain connections for a TokenPool. Can add new chains, remove existing chains, or both in a single transaction.

**Usage:**

```bash
pnpm start generate-chain-update \
  -i <input-file> \
  -p <pool-address> \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-i, --input <path>`: Input JSON file (required)
- `-p, --token-pool <address>`: TokenPool address (optional, defaults to placeholder)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Write input file** (fill in `remotePoolAddresses` and `remoteTokenAddress` with actual deployed addresses):

```bash
cat > input/chain-update.json << 'EOF'
[
  [],
  [
    {
      "remoteChainSelector": "16015286601757825753",
      "remotePoolAddresses": ["0xREMOTE_POOL_ADDRESS"],
      "remoteTokenAddress": "0xREMOTE_TOKEN_ADDRESS",
      "outboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "inboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "remoteChainType": "evm"
    }
  ]
]
EOF
```

**Examples:**

```bash
# Ethereum Sepolia
pnpm start generate-chain-update \
  -i input/eth-to-base.json \
  -p $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-chain-update.json

# Base Sepolia
pnpm start generate-chain-update \
  -i input/base-to-eth.json \
  -p $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-chain-update.json
```

**Format**: `[chainsToRemove, chainsToAdd]`

- **First array**: Chain selectors to remove (empty `[]` if only adding)
- **Second array**: Chain configurations to add (empty `[]` if only removing)

See [Input File Reference](#input-file-reference) for field descriptions. Key fields:

- `remoteChainSelector`: Chain selector (find at [CCIP Directory](#finding-chain-selectors-and-factory-addresses))
- `remotePoolAddresses`: Array of pool addresses on remote chain
- `remoteTokenAddress`: Token address on remote chain
- `remoteChainType`: `"evm"` for Ethereum-like chains, `"svm"` for Solana

**Rate Limiter Configuration:**

| Field     | Type    | Description                                   |
| --------- | ------- | --------------------------------------------- |
| isEnabled | boolean | Enable/disable rate limiting                  |
| capacity  | string  | Maximum tokens transferable at once (wei)     |
| rate      | string  | Bucket refill rate in tokens per second (wei) |

**Recommended Rate Limiter Values** (for 18-decimal tokens):

| Use Case      | Capacity    | Rate          | Capacity (wei)                  | Rate (wei)                    |
| ------------- | ----------- | ------------- | ------------------------------- | ----------------------------- |
| Test/Dev      | 100,000     | 1,000/sec     | `"100000000000000000000000"`    | `"1000000000000000000000"`    |
| Low Volume    | 1,000,000   | 10,000/sec    | `"1000000000000000000000000"`   | `"10000000000000000000000"`   |
| Medium Volume | 10,000,000  | 100,000/sec   | `"10000000000000000000000000"`  | `"100000000000000000000000"`  |
| High Volume   | 100,000,000 | 1,000,000/sec | `"100000000000000000000000000"` | `"1000000000000000000000000"` |

### generate-mint

Generate a mint transaction for CrossChainToken tokens. Caller must have MINTER_ROLE.

**Usage:**

```bash
pnpm start generate-mint \
  -t <token-address> \
  -r <receiver-address> \
  -a <amount> \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-t, --token <address>`: Token contract address (required)
- `-r, --receiver <address>`: Receiver address (required)
- `-a, --amount <amount>`: Amount to mint (string, required)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Examples:**

```bash
export RECEIVER_ADDRESS=0x1234567890123456789012345678901234567890

# Mint 1000 tokens on Ethereum Sepolia (18 decimals)
pnpm start generate-mint \
  -t $ETH_TOKEN_ADDRESS \
  -r $RECEIVER_ADDRESS \
  -a 1000000000000000000000 \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-mint.json

# Mint 1000 tokens on Base Sepolia (18 decimals)
pnpm start generate-mint \
  -t $BASE_TOKEN_ADDRESS \
  -r $RECEIVER_ADDRESS \
  -a 1000000000000000000000 \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-mint.json
```

### generate-accept-ownership

Accept ownership of a contract after a two-step ownership transfer.

> **When to use:** After deploying via `generate-token-deployment` or `generate-pool-deployment`, the TokenPoolFactory initiates ownership transfers. You must accept before calling owner-only functions like `applyChainUpdates`.
>
> **Important:** CrossChainToken 2.0.0 uses OpenZeppelin `AccessControlDefaultAdminRules` — pass `--method default-admin` so the tool calls `acceptDefaultAdminTransfer()`. TokenPools and ERC20LockBoxes use the Chainlink two-step Ownable pattern — use the default (`--method ownable`, which calls `acceptOwnership()`).

**Usage:**

```bash
pnpm start generate-accept-ownership \
  -a <contract-address> \
  [--method ownable|default-admin] \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-a, --address <address>`: Contract address to accept ownership of (required)
- `--method <type>`: `ownable` (default) calls `acceptOwnership()`; `default-admin` calls `acceptDefaultAdminTransfer()` (use for CrossChainToken)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Examples:**

```bash
export ETH_POOL_HOOKS=0xabcdefabcdefabcdefabcdefabcdefabcdefabcd
export BASE_POOL_HOOKS=0xabcdefabcdefabcdefabcdefabcdefabcdefabcd

# Ethereum Sepolia: token (CrossChainToken 2.0.0 — must use --method default-admin)
pnpm start generate-accept-ownership \
  -a $ETH_TOKEN_ADDRESS \
  --method default-admin \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-token-ownership.json

# Ethereum Sepolia: lockbox (LockReleaseTokenPool only — default ownable)
pnpm start generate-accept-ownership \
  -a $ETH_LOCK_BOX_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-lockbox-ownership.json

# Ethereum Sepolia: pool (default ownable)
pnpm start generate-accept-ownership \
  -a $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-pool-ownership.json

# Ethereum Sepolia: hooks (AdvancedPoolHooks — default ownable)
pnpm start generate-accept-ownership \
  -a $ETH_POOL_HOOKS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-accept-hooks-ownership.json

# Base Sepolia: token
pnpm start generate-accept-ownership \
  -a $BASE_TOKEN_ADDRESS \
  --method default-admin \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-token-ownership.json

# Base Sepolia: lockbox (LockReleaseTokenPool only — default ownable)
pnpm start generate-accept-ownership \
  -a $BASE_LOCK_BOX_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-lockbox-ownership.json

# Base Sepolia: pool (default ownable)
pnpm start generate-accept-ownership \
  -a $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-pool-ownership.json

# Base Sepolia: hooks
pnpm start generate-accept-ownership \
  -a $BASE_POOL_HOOKS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-accept-hooks-ownership.json
```

### generate-register-admin

Register as the CCIP admin for a token via the RegistryModuleOwnerCustom contract. This is required before you can set pool configurations for tokens you own.

> **When to use:** TokenPoolFactory 2.0.0 handles admin registration automatically for tokens deployed through it. Use this command when working with tokens **not** deployed via the factory (e.g. existing or externally deployed tokens). The registration method depends on how the token manages admin access.

**Usage:**

```bash
pnpm start generate-register-admin \
  -m <module-address> \
  -t <token-address> \
  --method <registration-method> \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-m, --module <address>`: RegistryModuleOwnerCustom contract address (required)
- `-t, --token <address>`: Token contract address (required)
- `--method <type>`: Registration method (required) - one of:
  - `get-ccip-admin`: Use token's `getCCIPAdmin()` function
  - `owner`: Use token's `owner()` function (standard Ownable pattern)
  - `access-control`: Use token's `DEFAULT_ADMIN_ROLE` holder
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Registration Methods:**

| Method | When to Use | Token Requirement |
|--------|-------------|-------------------|
| `get-ccip-admin` | Token has a dedicated CCIP admin function | Must implement `getCCIPAdmin()` |
| `owner` | Token uses standard Ownable pattern | Must implement `owner()` |
| `access-control` | Token uses OpenZeppelin AccessControl | Must have `DEFAULT_ADMIN_ROLE` |

**Finding the RegistryModuleOwnerCustom Address:**

The RegistryModuleOwnerCustom contract address varies by chain. Find it in the CCIP Directory:
- **Mainnet**: https://docs.chain.link/ccip/directory/mainnet
- **Testnet**: https://docs.chain.link/ccip/directory/testnet

**Examples:**

```bash
export REGISTRY_MODULE_ADDRESS=0x...
export TOKEN_ADDRESS=0x... # your existing token address

# Register using owner() method — Ethereum Sepolia (most common for Ownable tokens)
pnpm start generate-register-admin \
  -m $REGISTRY_MODULE_ADDRESS \
  -t $TOKEN_ADDRESS \
  --method owner \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-register-admin.json

# Register using owner() method — Base Sepolia
pnpm start generate-register-admin \
  -m $REGISTRY_MODULE_ADDRESS \
  -t $TOKEN_ADDRESS \
  --method owner \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-register-admin.json

# Register using getCCIPAdmin() method — Ethereum Sepolia
pnpm start generate-register-admin \
  -m $REGISTRY_MODULE_ADDRESS \
  -t $TOKEN_ADDRESS \
  --method get-ccip-admin \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-register-admin-ccip.json

# Register using AccessControl DEFAULT_ADMIN_ROLE — Ethereum Sepolia
pnpm start generate-register-admin \
  -m $REGISTRY_MODULE_ADDRESS \
  -t $TOKEN_ADDRESS \
  --method access-control \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-register-admin-ac.json
```

### generate-token-admin-registry

Interact with the TokenAdminRegistry contract to manage pool associations and admin role transfers for tokens.

> **When to use:** TokenPoolFactory 2.0.0 sets the initial pool automatically at deployment time and nominates your Safe as the pending CCIP admin — use `accept-admin` to claim it (see Quick Start Step 3). Also use this command to **re-link a pool after upgrading** to a new pool version, or to transfer the admin role to another address.

**Usage:**

```bash
pnpm start generate-token-admin-registry \
  --token-admin-registry <registry-address> \
  --token <token-address> \
  --method <set-pool|transfer-admin|accept-admin> \
  [--pool <pool-address>] \
  [--new-admin <new-admin-address>] \
  [--format calldata|safe-json|json] \
  [--safe <safe-address>] \
  [--owner <owner-address>] \
  [--chain-id <chain-id>] \
  [--output <output-file>]
```

**Options:**

- `--token-admin-registry <address>`: TokenAdminRegistry contract address (required)
- `--token <address>`: Token contract address (required)
- `--method <type>`: Method to call (required) - one of:
  - `set-pool`: Set the pool for a token
  - `transfer-admin`: Transfer admin role to a new address (two-step process)
  - `accept-admin`: Accept the admin role for a token
- `--pool <address>`: Pool address (required for `set-pool` method)
- `--new-admin <address>`: New admin address (required for `transfer-admin` method)
- `--format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `--safe <address>`: Safe address (required for safe-json)
- `--owner <address>`: Owner address (required for safe-json)
- `--chain-id <id>`: Chain ID (required for safe-json)
- `--output <path>`: Output file (optional, defaults to stdout)

**Methods:**

| Method | Description | Required Options |
|--------|-------------|------------------|
| `set-pool` | Sets the pool for a token in the registry | `--pool` |
| `transfer-admin` | Initiates admin role transfer to new address | `--new-admin` |
| `accept-admin` | Accepts pending admin role for a token | None |

**Finding the TokenAdminRegistry Address:**

The TokenAdminRegistry contract address varies by chain. Find it in the CCIP Directory:
- **Mainnet**: https://docs.chain.link/ccip/directory/mainnet
- **Testnet**: https://docs.chain.link/ccip/directory/testnet

**Examples:**

```bash
export NEW_ADMIN_ADDRESS=0xNewAdminAddress123456789012345678901234

# Set pool — Ethereum Sepolia
pnpm start generate-token-admin-registry \
  --token-admin-registry $ETH_REGISTRY \
  --token $ETH_TOKEN_ADDRESS \
  --method set-pool \
  --pool $ETH_POOL_ADDRESS \
  --format safe-json --safe $SAFE_ADDRESS --owner $OWNER_ADDRESS --chain-id $ETH_CHAIN_ID \
  --output output/eth-set-pool.json

# Set pool — Base Sepolia
pnpm start generate-token-admin-registry \
  --token-admin-registry $BASE_REGISTRY \
  --token $BASE_TOKEN_ADDRESS \
  --method set-pool \
  --pool $BASE_POOL_ADDRESS \
  --format safe-json --safe $SAFE_ADDRESS --owner $OWNER_ADDRESS --chain-id $BASE_CHAIN_ID \
  --output output/base-set-pool.json

# Transfer admin role to a new address — Ethereum Sepolia (initiates two-step transfer)
pnpm start generate-token-admin-registry \
  --token-admin-registry $ETH_REGISTRY \
  --token $ETH_TOKEN_ADDRESS \
  --method transfer-admin \
  --new-admin $NEW_ADMIN_ADDRESS \
  --format safe-json --safe $SAFE_ADDRESS --owner $OWNER_ADDRESS --chain-id $ETH_CHAIN_ID \
  --output output/eth-transfer-admin.json

# Accept admin role — Ethereum Sepolia (called by the new admin after transfer)
pnpm start generate-token-admin-registry \
  --token-admin-registry $ETH_REGISTRY \
  --token $ETH_TOKEN_ADDRESS \
  --method accept-admin \
  --format safe-json --safe $NEW_ADMIN_ADDRESS --owner $NEW_ADMIN_ADDRESS --chain-id $ETH_CHAIN_ID \
  --output output/eth-accept-admin.json

# Accept admin role — Base Sepolia
pnpm start generate-token-admin-registry \
  --token-admin-registry $BASE_REGISTRY \
  --token $BASE_TOKEN_ADDRESS \
  --method accept-admin \
  --format safe-json --safe $NEW_ADMIN_ADDRESS --owner $NEW_ADMIN_ADDRESS --chain-id $BASE_CHAIN_ID \
  --output output/base-accept-admin.json
```

**Admin Role Transfer Process:**

Admin role transfer is a two-step process for security:

1. **Current admin** calls `transfer-admin` to nominate a new admin
2. **New admin** calls `accept-admin` to complete the transfer

This prevents accidental transfers to incorrect addresses.

### generate-grant-roles

Grant or revoke mint and/or burn permissions to/from a TokenPool.

> **When to use:** This command is only needed when deploying a **BurnMintTokenPool** for an existing token (via `generate-pool-deployment`). When deploying a new token + pool together (via `generate-token-deployment`), the TokenPoolFactory automatically grants mint/burn roles to the pool. `LockReleaseTokenPool` does not burn or mint tokens, so no roles need to be granted.

**Usage:**

```bash
pnpm start generate-grant-roles \
  -t <token-address> \
  -p <pool-address> \
  [--action grant|revoke] \
  [--role-type mint|burn|both] \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-t, --token <address>`: Token contract address (required)
- `-p, --pool <address>`: Pool contract address (required)
- `--action <type>`: `grant` or `revoke` (default: `grant`)
- `--role-type <type>`: `mint`, `burn`, or `both` (default: `both`)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Granting Roles:**

```bash
# Grant both mint and burn roles — Ethereum Sepolia (1 transaction)
pnpm start generate-grant-roles \
  -t $ETH_TOKEN_ADDRESS -p $ETH_POOL_ADDRESS \
  --action grant --role-type both \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-grant-roles-both.json

# Grant both mint and burn roles — Base Sepolia
pnpm start generate-grant-roles \
  -t $BASE_TOKEN_ADDRESS -p $BASE_POOL_ADDRESS \
  --action grant --role-type both \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-grant-roles-both.json

# Grant mint role only — Ethereum Sepolia
pnpm start generate-grant-roles \
  -t $ETH_TOKEN_ADDRESS -p $ETH_POOL_ADDRESS \
  --action grant --role-type mint \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-grant-role-mint.json
```

**Revoking Roles:**

```bash
# Revoke both mint and burn roles — Ethereum Sepolia (2 transactions - executed atomically in Safe)
pnpm start generate-grant-roles \
  -t $ETH_TOKEN_ADDRESS -p $ETH_POOL_ADDRESS \
  --action revoke --role-type both \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-revoke-roles-both.json

# Revoke both mint and burn roles — Base Sepolia
pnpm start generate-grant-roles \
  -t $BASE_TOKEN_ADDRESS -p $BASE_POOL_ADDRESS \
  --action revoke --role-type both \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-revoke-roles-both.json

# Revoke mint role only — Ethereum Sepolia
pnpm start generate-grant-roles \
  -t $ETH_TOKEN_ADDRESS -p $ETH_POOL_ADDRESS \
  --action revoke --role-type mint \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-revoke-role-mint.json

# Revoke burn role only — Ethereum Sepolia
pnpm start generate-grant-roles \
  -t $ETH_TOKEN_ADDRESS -p $ETH_POOL_ADDRESS \
  --action revoke --role-type burn \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-revoke-role-burn.json
```

**Important Notes:**

- **Revoking both roles**: When using `--action revoke --role-type both`, the tool generates **TWO transactions** that will be executed atomically in Safe:
  1. `revokeRole(MINTER_ROLE, pool)` - Removes minting permission
  2. `revokeRole(BURNER_ROLE, pool)` - Removes burning permission

  This is because CrossChainToken uses OpenZeppelin AccessControl's generic `revokeRole` and provides no combined revoke convenience function (unlike grant operations which have `grantMintAndBurnRoles()`).

- **Backward compatibility**: The `--action` flag defaults to `grant`, so existing scripts continue to work without modification.

### generate-allow-list-updates

Update the sender allow list for a TokenPool. Supports two modes:

- **v1 pool direct** (default): calls `applyAllowListUpdates` on the pool contract itself. Use with TokenPool v1.
- **v2 hooks** (`--hooks`): calls `applyAllowListUpdates` on an `AdvancedPoolHooks` contract. Use with TokenPool v2 after deploying and wiring the hooks contract via `generate-update-advanced-pool-hooks`.

**Usage:**

```bash
pnpm start generate-allow-list-updates \
  -i <input-json-path> \
  -p <pool-address> \
  [-k <hooks-address>] \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-i, --input <path>`: Path to input JSON file (required)
- `-p, --pool <address>`: Token pool contract address (required)
- `-k, --hooks <address>`: AdvancedPoolHooks contract address (optional; if omitted, targets pool directly in v1 mode)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Write input file:**

```bash
cat > input/allow-list-updates.json << EOF
{
  "removes": [],
  "adds": ["$SAFE_ADDRESS"]
}
EOF
```

**Parameters:**

- `removes`: Addresses to remove from allow list (optional, defaults to `[]`)
- `adds`: Addresses to add to allow list (optional, defaults to `[]`)

**Example (v1 pool direct):**

```bash
# Ethereum Sepolia
pnpm start generate-allow-list-updates \
  -i input/allow-list-updates.json \
  -p $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-allow-list-updates.json

# Base Sepolia
pnpm start generate-allow-list-updates \
  -i input/allow-list-updates.json \
  -p $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-allow-list-updates.json
```

**Example (v2 AdvancedPoolHooks):**

```bash
export ETH_POOL_HOOKS=0xabcdefabcdefabcdefabcdefabcdefabcdefabcd
export BASE_POOL_HOOKS=0xabcdefabcdefabcdefabcdefabcdefabcdefabcd

# Ethereum Sepolia
pnpm start generate-allow-list-updates \
  -i input/allow-list-updates.json \
  -p $ETH_POOL_ADDRESS \
  -k $ETH_POOL_HOOKS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-allow-list-updates.json

# Base Sepolia
pnpm start generate-allow-list-updates \
  -i input/allow-list-updates.json \
  -p $BASE_POOL_ADDRESS \
  -k $BASE_POOL_HOOKS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-allow-list-updates.json
```

### generate-rate-limiter-config

Update rate limiter configuration for a specific remote chain on a TokenPool.

**Usage:**

```bash
pnpm start generate-rate-limiter-config \
  -i <input-json-path> \
  -p <pool-address> \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-i, --input <path>`: Path to input JSON file (required)
- `-p, --pool <address>`: Token pool contract address (required)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Write input file:**

```bash
cat > input/rate-limiter-config.json << 'EOF'
{
  "remoteChainSelector": "3478487238524512106",
  "outboundConfig": {
    "isEnabled": true,
    "capacity": "1000000000000000000000",
    "rate": "100000000000000000000"
  },
  "inboundConfig": {
    "isEnabled": true,
    "capacity": "1000000000000000000000",
    "rate": "100000000000000000000"
  }
}
EOF
```

**Parameters:**

- `remoteChainSelector`: Chain selector (find at [CCIP Directory](#finding-chain-selectors-and-factory-addresses))
- `outboundConfig`: Rate limiter for tokens sent TO remote chain
- `inboundConfig`: Rate limiter for tokens received FROM remote chain

**Rate Limiter Configuration:**

| Field     | Type    | Description                                   |
| --------- | ------- | --------------------------------------------- |
| isEnabled | boolean | Enable/disable rate limiting                  |
| capacity  | string  | Maximum tokens in bucket (wei)                |
| rate      | string  | Bucket refill rate in tokens per second (wei) |

See [Input File Reference](#input-file-reference) for wei conversion and recommended values.

**Examples:**

```bash
# Ethereum Sepolia
pnpm start generate-rate-limiter-config \
  -i input/rate-limiter-config.json \
  -p $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-rate-limiter-config.json

# Base Sepolia
pnpm start generate-rate-limiter-config \
  -i input/rate-limiter-config.json \
  -p $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-rate-limiter-config.json
```

### generate-finality-config

Configure the allowed finality mode on a TokenPool v2 contract. Controls whether fast-finality transfers (FTF) are enabled and under what conditions.

TokenPool v2 encodes the finality mode as a `bytes4` value using the FinalityCodec library:

| Mode | Value | Meaning |
|------|-------|---------|
| `WAIT_FOR_FINALITY` | `0x00000000` | Default — full finality required, FTF disabled |
| `BLOCK_DEPTH(N)` | `0x0000NNNN` | FTF allowed after N block confirmations (1–65535) |
| `WAIT_FOR_SAFE` | `0x00010000` | FTF allowed once the `safe` head is reached |
| Combined | `0x0001NNNN` | Both BLOCK_DEPTH and WAIT_FOR_SAFE active simultaneously |

Optionally generates a second transaction to configure a dedicated FTF token bucket rate limit for a specific remote chain (`setRateLimitConfig` with `fastFinality: true`). Without it, fast-finality transfers share the same token bucket as the standard full-finality rate limits configured via `generate-chain-update`.

**Usage:**

```bash
pnpm start generate-finality-config \
  --pool <pool-address> \
  [--blockdepth <n>] \
  [--wait-for-safe] \
  [--chain-selector <selector>] \
  [--outbound-capacity <amount>] [--outbound-rate <amount>] [--outbound-enabled <bool>] \
  [--inbound-capacity <amount>] [--inbound-rate <amount>] [--inbound-enabled <bool>] \
  [--format calldata|safe-json|json] \
  [--safe <safe-address>] \
  [--owner <owner-address>] \
  [--chain-id <chain-id>] \
  [--output <output-file>]
```

**Options:**

- `--pool <address>`: TokenPool contract address (required)
- `--blockdepth <n>`: Block depth for fast-finality (1–65535). Omit to reset to `WAIT_FOR_FINALITY`.
- `--wait-for-safe`: Enable `WAIT_FOR_SAFE` mode. Can be combined with `--blockdepth`.
- `--chain-selector <selector>`: Remote chain selector for FTF rate limits (required if any rate limit option is set)
- `--outbound-capacity <amount>`: Outbound FTF token bucket capacity (wei)
- `--outbound-rate <amount>`: Outbound FTF token bucket rate in tokens/second (wei)
- `--outbound-enabled <bool>`: Enable outbound FTF bucket (default: `true` when `--chain-selector` is set)
- `--inbound-capacity <amount>`: Inbound FTF token bucket capacity (wei)
- `--inbound-rate <amount>`: Inbound FTF token bucket rate in tokens/second (wei)
- `--inbound-enabled <bool>`: Enable inbound FTF bucket (default: `true` when `--chain-selector` is set)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Examples:**

```bash
# Reset to full finality — Ethereum Sepolia
pnpm start generate-finality-config \
  --pool $ETH_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-finality-config.json

# Reset to full finality — Base Sepolia
pnpm start generate-finality-config \
  --pool $BASE_POOL_ADDRESS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-finality-config.json

# Enable BLOCK_DEPTH(5) — Ethereum Sepolia
pnpm start generate-finality-config \
  --pool $ETH_POOL_ADDRESS --blockdepth 5 \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-finality-config.json

# Enable BLOCK_DEPTH(5) — Base Sepolia
pnpm start generate-finality-config \
  --pool $BASE_POOL_ADDRESS --blockdepth 5 \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-finality-config.json

# Enable WAIT_FOR_SAFE — Ethereum Sepolia
pnpm start generate-finality-config \
  --pool $ETH_POOL_ADDRESS --wait-for-safe \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-finality-config.json

# Enable both BLOCK_DEPTH(5) and WAIT_FOR_SAFE (value: 0x00010005) — Ethereum Sepolia
pnpm start generate-finality-config \
  --pool $ETH_POOL_ADDRESS --blockdepth 5 --wait-for-safe \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-finality-config.json

# Enable BLOCK_DEPTH(5) and configure FTF rate limits — Base Sepolia (2 transactions)
pnpm start generate-finality-config \
  --pool $BASE_POOL_ADDRESS \
  --blockdepth 5 \
  --chain-selector 16015286601757825753 \
  --outbound-capacity 100000000000000000000000 \
  --outbound-rate 1000000000000000000000 \
  --outbound-enabled true \
  --inbound-capacity 100000000000000000000000 \
  --inbound-rate 1000000000000000000000 \
  --inbound-enabled true \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-finality-config.json
```

**Transaction count:**

- Without `--chain-selector`: **1 transaction** — `setAllowedFinalityConfig(bytes4)`
- With `--chain-selector` *(recommended when enabling FTF)*: **2 transactions** — `setAllowedFinalityConfig(bytes4)` + `setRateLimitConfig([{..., fastFinality: true}])`

---

### generate-update-advanced-pool-hooks

Set or remove the `AdvancedPoolHooks` contract on a TokenPool v2. The hooks contract handles allow-list management (`applyAllowListUpdates`) independently of the pool. Must be called before using `generate-allow-list-updates` with `--hooks`.

Pass the zero address (`0x0000000000000000000000000000000000000000`) to remove a previously set hooks contract.

**Usage:**

```bash
pnpm start generate-update-advanced-pool-hooks \
  --pool <pool-address> \
  --hooks <hooks-address> \
  [-f calldata|safe-json|json] \
  [-s <safe-address>] \
  [-w <owner-address>] \
  [-c <chain-id>] \
  [-o <output-file>]
```

**Options:**

- `-p, --pool <address>`: TokenPool v2 contract address (required)
- `-k, --hooks <address>`: AdvancedPoolHooks contract address, or zero address to remove (required)
- `-f, --format <type>`: `calldata`, `safe-json`, or `json` (default: `calldata`)
- `-s, --safe <address>`: Safe address (required for safe-json)
- `-w, --owner <address>`: Owner address (required for safe-json)
- `-c, --chain-id <id>`: Chain ID (required for safe-json)
- `-o, --output <path>`: Output file (optional, defaults to stdout)

**Examples:**

```bash
export ETH_POOL_HOOKS=0xabcdefabcdefabcdefabcdefabcdefabcdefabcd
export BASE_POOL_HOOKS=0xabcdefabcdefabcdefabcdefabcdefabcdefabcd

# Set the hooks contract — Ethereum Sepolia
pnpm start generate-update-advanced-pool-hooks \
  --pool $ETH_POOL_ADDRESS \
  --hooks $ETH_POOL_HOOKS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-update-hooks.json

# Set the hooks contract — Base Sepolia
pnpm start generate-update-advanced-pool-hooks \
  --pool $BASE_POOL_ADDRESS \
  --hooks $BASE_POOL_HOOKS \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID \
  -o output/base-update-hooks.json

# Remove the hooks contract — Ethereum Sepolia
pnpm start generate-update-advanced-pool-hooks \
  --pool $ETH_POOL_ADDRESS \
  --hooks 0x0000000000000000000000000000000000000000 \
  -f safe-json -s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $ETH_CHAIN_ID \
  -o output/eth-remove-hooks.json
```

---

### check-roles

Query a token contract to check if an account has MINTER_ROLE and BURNER_ROLE. This is a read-only command that connects to the chain via RPC.

Works with CrossChainToken and any token contract implementing the same AccessControl role pattern (roles defined as `keccak256("MINTER_ROLE")` and `keccak256("BURNER_ROLE")`).

**Usage:**

```bash
pnpm start check-roles \
  --rpc-url <rpc-url> \
  --token <token-address> \
  --account <account-address>
```

**Options:**

- `--rpc-url <url>`: RPC endpoint URL (required)
- `--token <address>`: Token contract address (required)
- `--account <address>`: Address to check roles for (required)

**Example:**

```bash
export RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_KEY
export TOKEN_ADDRESS=0x5555555555555555555555555555555555555555
export ACCOUNT_ADDRESS=0x1234567890123456789012345678901234567890

# Check if a pool has mint/burn roles on a token
pnpm start check-roles \
  --rpc-url $RPC_URL \
  --token $TOKEN_ADDRESS \
  --account $ACCOUNT_ADDRESS
```

**Output:**

```
Checking roles on token contract...
Token:   0x5555555555555555555555555555555555555555
Account: 0x1234567890123456789012345678901234567890

Results:
  MINTER_ROLE:        YES
  BURNER_ROLE:        YES
  DEFAULT_ADMIN_ROLE: NO

Account has both MINTER and BURNER roles.
```

### check-owner

Query a contract to get its current owner. This is a read-only command that connects to the chain via RPC.

Works with any Ownable contract including TokenPools, tokens, and other contracts that implement the standard `owner()` function.

**Usage:**

```bash
pnpm start check-owner \
  --rpc-url <rpc-url> \
  --contract <contract-address>
```

**Options:**

- `--rpc-url <url>`: RPC endpoint URL (required)
- `--contract <address>`: Contract address to check owner for (required)

**Example:**

```bash
export RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_KEY
export CONTRACT_ADDRESS=0x8888888888888888888888888888888888888888

pnpm start check-owner \
  --rpc-url $RPC_URL \
  --contract $CONTRACT_ADDRESS
```

**Output:**

```
Checking owner of contract...
Contract: 0x8888888888888888888888888888888888888888
Owner:    0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
```

### check-pool-config

Query a TokenPool contract to get its full configuration including basic pool info and per-chain configuration. This is a read-only command that connects to the chain via RPC.

**Usage:**

```bash
pnpm start check-pool-config \
  --rpc-url <rpc-url> \
  --pool <pool-address> \
  [--chains <chain-selectors>]
```

**Options:**

| Option | Description | Required |
|--------|-------------|----------|
| `--rpc-url <url>` | RPC URL to connect to | Yes |
| `--pool <address>` | TokenPool contract address | Yes |
| `--chains <selectors>` | Comma-separated chain selectors to check (optional, defaults to all supported chains) | No |

**Example - Check all supported chains:**

```bash
export RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_KEY
export POOL_ADDRESS=0x8888888888888888888888888888888888888888

pnpm start check-pool-config \
  --rpc-url $RPC_URL \
  --pool $POOL_ADDRESS
```

**Example - Check specific chains:**

```bash
pnpm start check-pool-config \
  --rpc-url $RPC_URL \
  --pool $POOL_ADDRESS \
  --chains 4949039107694359620,5009297550715157269
```

**Output:**

The command outputs:

1. **Pool basic info**: token address, decimals, owner, router, RMN proxy, rate limit admin, fee admin, type/version
2. **Supported chains count**: Number of configured remote chains
3. **Per-chain configuration**: For each chain:
   - Chain selector
   - Remote pool addresses (raw bytes)
   - Remote token address (raw bytes)
   - Outbound rate limiter state (isEnabled, capacity, rate, currentTokens, lastUpdated)
   - Inbound rate limiter state (isEnabled, capacity, rate, currentTokens, lastUpdated)

```
Pool basic info:
  pool: 0x8888888888888888888888888888888888888888
  token: 0x9999999999999999999999999999999999999999
  decimals: 18
  owner: 0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  router: 0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
  rmnProxy: 0xcccccccccccccccccccccccccccccccccccccccc
  rateLimitAdmin: 0x0000000000000000000000000000000000000000
  feeAdmin: 0x0000000000000000000000000000000000000000
  typeAndVersion: BurnMintTokenPool 2.0.0

Supported chains: 4

Chain 4949039107694359620 configuration:
  remotePools: ["0x0000000000000000000000008888888888888888888888888888888888888888"]
  remoteToken: 0x0000000000000000000000009999999999999999999999999999999999999999
  outboundRateLimiter:
    isEnabled: true
    capacity: 2000000000000000000000000
    rate: 23148148148148148148
    currentTokens: 2000000000000000000000000
  inboundRateLimiter:
    isEnabled: true
    capacity: 2000000000000000000000000
    rate: 23148148148148148148
    currentTokens: 2000000000000000000000000
```

### check-token-admin-registry

Query the TokenAdminRegistry contract to get configuration for a token. Shows administrator, pending administrator, and linked pool. This is a read-only command that connects to the chain via RPC.

**Usage:**

```bash
pnpm start check-token-admin-registry \
  --rpc-url <rpc-url> \
  --token-admin-registry <registry-address> \
  --token <token-address>
```

**Options:**

| Option | Description | Required |
|--------|-------------|----------|
| `--rpc-url <url>` | RPC URL to connect to | Yes |
| `--token-admin-registry <address>` | TokenAdminRegistry contract address | Yes |
| `--token <address>` | Token contract address to check | Yes |

**Example:**

```bash
export RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_KEY
export TOKEN_ADMIN_REGISTRY=0xdddddddddddddddddddddddddddddddddddddddd
export TOKEN_ADDRESS=0x9999999999999999999999999999999999999999

pnpm start check-token-admin-registry \
  --rpc-url $RPC_URL \
  --token-admin-registry $TOKEN_ADMIN_REGISTRY \
  --token $TOKEN_ADDRESS
```

**Output:**

The command outputs:

1. **Token**: The token address being queried
2. **Administrator**: Current CCIP admin for the token (or "(not set)" if none)
3. **Pending Administrator**: Address that can accept admin role (or "(none)" if no transfer in progress)
4. **Token Pool**: The pool linked to this token in the registry (or "(not set)" if none)
5. **Status Summary**: Human-readable explanation of the token's registration state

```
Checking TokenAdminRegistry configuration...
  registry: 0xdddddddddddddddddddddddddddddddddddddddd
  token: 0x9999999999999999999999999999999999999999

TokenAdminRegistry configuration:
  token: 0x9999999999999999999999999999999999999999
  administrator: 0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  pendingAdministrator: (none)
  tokenPool: 0x8888888888888888888888888888888888888888

Token is fully configured with admin and pool
```

**Status Messages:**

- `Token is NOT registered in TokenAdminRegistry - no CCIP admin assigned`: Token has no admin configured
- `Admin transfer is in progress - pending admin must call acceptAdminRole()`: A new admin has been proposed
- `Token has admin but NO pool linked - call setPool() to link a pool`: Admin is set but pool is missing
- `Token is fully configured with admin and pool`: Everything is properly set up

## Advanced Configuration

### Multiple Pool Addresses Per Remote Chain

You can configure multiple pool addresses for a single remote chain. This is useful when:

- Multiple pools manage the same token on the remote chain
- Gradual migration between pool versions
- Multi-token pool architectures

**Example:**

```json
{
  "remoteChainSelector": "16015286601757825753",
  "remotePoolAddresses": [
    "0x5555555555555555555555555555555555555555",
    "0x1234567890123456789012345678901234567890",
    "0x7777777777777777777777777777777777777777"
  ],
  "remoteTokenAddress": "0x6666666666666666666666666666666666666666",
  "outboundRateLimiterConfig": { ... },
  "inboundRateLimiterConfig": { ... },
  "remoteChainType": "evm"
}
```

### EVM ↔ SVM (Solana) Cross-Chain

Configure cross-chain connections between EVM and Solana chains.

**Address Formats:**

- **EVM**: Standard 20-byte Ethereum addresses (e.g., `0x5555555555555555555555555555555555555555`)
- **SVM**: 32-byte Solana public keys in base58 format (e.g., `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`)

**Example - Ethereum → Solana:**

```json
[
  [],
  [
    {
      "remoteChainSelector": "SOLANA_CHAIN_SELECTOR",
      "remotePoolAddresses": ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
      "remoteTokenAddress": "So11111111111111111111111111111111111111112",
      "outboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "inboundRateLimiterConfig": {
        "isEnabled": true,
        "capacity": "100000000000000000000000",
        "rate": "1000000000000000000000"
      },
      "remoteChainType": "svm"
    }
  ]
]
```

**Note**: Set `remoteChainType` to `"svm"` for Solana chains. The tool will automatically encode Solana addresses as `bytes32`.

### Batch Operations

Add and remove chains in a single transaction:

```json
[
  ["12532609583862916517", "3478487238524512106"],
  [
    {
      "remoteChainSelector": "16015286601757825753",
      "remotePoolAddresses": ["0x5555555555555555555555555555555555555555"],
      "remoteTokenAddress": "0x6666666666666666666666666666666666666666",
      "outboundRateLimiterConfig": { ... },
      "inboundRateLimiterConfig": { ... },
      "remoteChainType": "evm"
    }
  ]
]
```

This removes chains `12532609583862916517` and `3478487238524512106` while adding chain `16015286601757825753`.

### Remote Token Pools During Deployment

Configure remote chains during initial token/pool deployment:

See `examples/token-deployment-with-remote.json` for a complete example with remote chain configuration.

## Understanding CREATE2

This tool uses CREATE2 for deterministic contract deployment. Key concepts:

**Salt**: A 32-byte value that determines the deployment address. The same salt with the same code and deployer always produces the same address.

**Salt Modification**: The TokenPoolFactory modifies your salt by hashing it with the sender address:

```
modifiedSalt = keccak256(abi.encodePacked(salt, msg.sender))
```

This means the same salt produces different addresses for different senders.

**Address Computation**: The final address is computed as:

```
address = keccak256(0xff, deployer, modifiedSalt, keccak256(initCode))
```

The tool automatically computes and logs the deterministic address before deployment.

**Why This Matters**: You can predict deployment addresses before executing transactions. This is useful for:

- Pre-configuring contracts with addresses
- Coordinating multi-chain deployments
- Verifying deployments

## Output Formats

### Raw Calldata (`-f calldata`)

Hex-encoded function call data. Use with:

- Web3 libraries (ethers.js, web3.js)
- Block explorers (Etherscan)
- Hardware wallets
- Direct contract interaction tools

**Example:**

```
0x4a792d70000000000000000000000000000000000000000000000000000000000000...
```

### Safe Transaction Builder JSON (`-f safe-json`)

Structured JSON compatible with Safe Transaction Builder. Includes:

- Transaction metadata (chain ID, timestamps)
- Safe and owner addresses
- Contract method signatures with full type information
- Human-readable descriptions

**Example:**

```json
{
  "version": "1.0",
  "chainId": "84532",
  "createdAt": 1234567890,
  "meta": {
    "name": "Token and Pool Factory Deployment - My Token",
    "description": "Deploy My Token (MTK) token and associated pool using factory",
    "txBuilderVersion": "1.18.0",
    "createdFromSafeAddress": "0xYourSafe",
    "createdFromOwnerAddress": "0xYourOwner"
  },
  "transactions": [...]
}
```

Import this file directly into Safe Transaction Builder.

### Transaction JSON (`-f json`)

Wallet-agnostic JSON containing the core transaction fields. Use with any SDK or CLI tool:

- ethers.js / viem / web3.js
- Avocado SDK
- Custom transaction submission scripts
- Any tool that accepts standard transaction parameters

**Single transaction example:**

```json
{
  "to": "0x5555555555555555555555555555555555555555",
  "value": "0",
  "data": "0x40c10f19000000000000000000000000..."
}
```

**Multiple transactions example** (e.g., revoking both roles):

```json
[
  {
    "to": "0x5555555555555555555555555555555555555555",
    "value": "0",
    "data": "0x..."
  },
  {
    "to": "0x5555555555555555555555555555555555555555",
    "value": "0",
    "data": "0x..."
  }
]
```

**Usage with ethers.js:**

```typescript
const txData = JSON.parse(fs.readFileSync("output/tx.json", "utf-8"));
const tx = await wallet.sendTransaction(txData);
await tx.wait();
```

## Troubleshooting

### "Invalid token address" or "Invalid pool address"

**Cause**: Address format is incorrect.

**Solution**: Ensure addresses:

- Start with `0x`
- Are 42 characters long (20 bytes in hex)
- Use valid hex characters (0-9, a-f)

### "Salt must be a 32-byte hex string"

**Cause**: Salt is not exactly 32 bytes.

**Solution**: Salt must be 66 characters total (`0x` + 64 hex characters). Example:

```
0x0000000000000000000000000000000000000000000000000000000000000001
```

### "chainId, safe, and owner are required for Safe Transaction Builder JSON format"

**Cause**: Missing required options for safe-json format.

**Solution**: Add all three options:

```bash
-s $SAFE_ADDRESS -w $OWNER_ADDRESS -c $BASE_CHAIN_ID
```

### "Failed to parse or validate input JSON"

**Cause**: Input JSON doesn't match expected schema.

**Solution**: Check that:

- JSON is valid (use `jq` to validate)
- All required fields are present
- Field types match (strings, numbers, booleans)
- Addresses are valid
- Amounts are strings (not numbers)

### "SenderNotMinter" error when minting

**Cause**: Caller doesn't have minter role.

**Solution**: Grant minter role first:

```bash
pnpm start generate-grant-roles \
  -t $TOKEN_ADDRESS \
  -p $POOL_ADDRESS \
  --role-type mint
```

### Rate limiter values too large

**Cause**: Capacity or rate exceeds uint128 max value.

**Solution**: Values must be ≤ `340282366920938463463374607431768211455`. For reference:

- 100 million tokens (18 decimals): `100000000000000000000000000`
- This is well within uint128 limits

## Development

```bash
# Build
pnpm build

# Lint
pnpm lint:check
pnpm lint:fix

# Format
pnpm format:check
pnpm format:fix

# Test
pnpm test
pnpm test:watch
pnpm test:coverage

# Generate types from ABIs
pnpm typechain
```

## Project Structure

```
.
├── abis/                   # Contract ABIs
├── examples/               # Reference example input JSON files
│   ├── token-and-pool-deployment.json
│   ├── token-deployment-with-remote.json
│   ├── pool-deployment.json
│   ├── chain-update.json
│   ├── allow-list-updates.json
│   ├── rate-limiter-config.json
│   ├── grant-roles.json
│   ├── revoke-roles.json
│   └── mint.json
├── input/                  # Your working input JSON files (write here with cat >)
├── output/                 # Generated transaction JSON files (Safe, calldata, json)
└── src/
    ├── cli.ts             # CLI entry point
    ├── constants/         # Bytecodes and constants
    ├── generators/        # Transaction generators
    ├── types/             # TypeScript types and Zod schemas
    ├── typechain/         # Generated contract types
    └── utils/             # Utility functions
```

## Additional Resources

- [CCIP Documentation](https://docs.chain.link/ccip)
- [TokenPoolFactory Contract](https://docs.chain.link/ccip/architecture#tokenpoolFactory)
- [Safe Transaction Builder](https://help.safe.global/en/articles/40841-transaction-builder)
- [CREATE2 Explanation](https://eips.ethereum.org/EIPS/eip-1014)
