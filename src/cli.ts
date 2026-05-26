#!/usr/bin/env node
/**
 * @fileoverview CLI entry point for TokenPool calldata generation tool.
 *
 * This module implements the command-line interface for generating transaction
 * calldata for Chainlink CCIP TokenPool contract interactions. Built with
 * Commander.js, it provides 7 commands for different TokenPool operations.
 *
 * Architecture:
 * - **Commander.js**: CLI framework with command parsing
 * - **Service Container**: Dependency injection for transaction generation
 * - **Output Service**: Handles calldata and Safe JSON output
 * - **Error Handling**: Automatic wrapping with user-friendly messages
 * - **Validation**: Pre-execution validation of all parameters
 *
 * Available Commands:
 * 1. `generate-chain-update` - Configure cross-chain connections
 * 2. `generate-token-deployment` - Deploy token + pool via factory
 * 3. `generate-pool-deployment` - Deploy pool for existing token
 * 4. `generate-mint` - Mint tokens (requires minter role)
 * 5. `generate-grant-roles` - Grant/revoke mint/burn roles
 * 6. `generate-allow-list-updates` - Update sender allow lists
 * 7. `generate-rate-limiter-config` - Configure token bucket rate limits
 *
 * Output Formats:
 * - **Calldata** (default): Raw hex-encoded function calls for direct execution
 * - **Safe JSON**: Formatted JSON for Safe Transaction Builder UI
 * - **JSON**: Wallet-agnostic transaction JSON with to, value, data fields
 *
 * Common Usage Pattern:
 * ```bash
 * token-pools-calldata <command> \
 *   -i input.json \
 *   -o output.txt \
 *   -f calldata \
 *   [command-specific-options]
 * ```
 *
 * @module cli
 * @see {@link https://github.com/tj/commander.js} Commander.js documentation
 * @see {@link https://docs.chain.link/ccip} Chainlink CCIP documentation
 */

import { Command, Option } from 'commander';
import fs from 'fs/promises';
import path from 'path';
import { getServiceContainer } from './services';
import { OUTPUT_FORMAT } from './config';
import { withErrorHandling } from './cli/errorHandler';
import { OutputService } from './output';
import {
  validateChainUpdateOptions,
  validateTokenDeploymentOptions,
  validatePoolDeploymentOptions,
  validateMintOptions,
  validateAllowListOptions,
  validateRateLimiterOptions,
  validateGrantRolesOptions,
  validateRegisterAdminOptions,
  validateTokenAdminRegistryOptions,
  validateCheckRolesOptions,
  validateCheckOwnerOptions,
  validateCheckPoolConfigOptions,
  validateCheckTokenAdminRegistryOptions,
  validateFinalityConfigOptions,
  validateUpdateAdvancedPoolHooksOptions,
} from './validators';
import { ethers } from 'ethers';
import logger from './utils/logger';
import AccessControlABI from '../abis/AccessControl.json';
import OwnableABI from '../abis/Ownable.json';
import TokenPoolABI from '../abis/TokenPool.json';
import TokenAdminRegistryABI from '../abis/TokenAdminRegistry.json';
import { buildAllowedFinality } from './types/finalityConfig';

// Minimal fragment for typeAndVersion — identical signature across all pool types;
// not in the abstract TokenPool base so we define it inline rather than patching the ABI
const TYPE_AND_VERSION_FRAGMENT = [
  {
    type: 'function',
    name: 'typeAndVersion',
    inputs: [],
    outputs: [{ name: '', type: 'string', internalType: 'string' }],
    stateMutability: 'pure',
  },
] as const;

// Get service container with all dependencies wired up
const container = getServiceContainer();
const transactionService = container.transactionService;
const outputService = new OutputService();

/**
 * Base options interface shared across all CLI commands.
 *
 * @remarks
 * Common Parameters:
 * - **input**: Path to JSON input file (required for most commands)
 * - **output**: Path to output file (optional, defaults to stdout)
 * - **format**: Output format (calldata or safe-json)
 * - **safe**: Safe multisig address (required for safe-json format)
 * - **owner**: Safe owner address (required for safe-json format)
 * - **chainId**: Chain ID (required for safe-json format)
 *
 * @internal
 */
interface BaseOptions {
  /** Path to JSON input file */
  input: string;

  /** Path to output file (optional, defaults to stdout) */
  output?: string;

  /** Output format: 'calldata' (default), 'safe-json', or 'json' */
  format?:
    | typeof OUTPUT_FORMAT.CALLDATA
    | typeof OUTPUT_FORMAT.SAFE_JSON
    | typeof OUTPUT_FORMAT.JSON;

  /** Safe multisig contract address (required for safe-json format) */
  safe?: string;

  /** Safe owner address (required for safe-json format) */
  owner?: string;

  /** Chain ID where transaction will be executed (required for safe-json format) */
  chainId?: string;
}

/**
 * Options for chain update command (`generate-chain-update`).
 *
 * @remarks
 * Extends BaseOptions with TokenPool address parameter.
 * Used to configure cross-chain connections (add/remove remote chains).
 *
 * @internal
 */
interface ChainUpdateOptions extends BaseOptions {
  /** TokenPool contract address (optional, defaults to placeholder) */
  tokenPool?: string;
}

/**
 * Base options for deployment commands.
 *
 * @remarks
 * Shared by token and pool deployment commands. Includes factory address
 * and CREATE2 salt for deterministic deployment.
 *
 * @internal
 */
interface BaseDeploymentOptions extends BaseOptions {
  /** TokenPoolFactory contract address */
  deployer: string;

  /** 32-byte salt for CREATE2 deterministic deployment */
  salt: string;

  /** Safe address (required for deployments with safe-json format) */
  safe: string;
}

/**
 * Options for token deployment command (`generate-token-deployment`).
 *
 * @remarks
 * Deploys both CrossChainToken and TokenPool in a single transaction
 * via TokenPoolFactory.deployToken().
 *
 * @internal
 */
interface TokenDeploymentOptions extends BaseDeploymentOptions {}

/**
 * Options for pool deployment command (`generate-pool-deployment`).
 *
 * @remarks
 * Deploys TokenPool for an existing token via TokenPoolFactory.deployPool().
 *
 * @internal
 */
interface PoolDeploymentOptions extends BaseDeploymentOptions {}

/**
 * Options for mint command (`generate-mint`).
 *
 * @remarks
 * Generates mint transaction for CrossChainToken contracts. Requires MINTER_ROLE.
 *
 * @internal
 */
interface MintOptions extends BaseOptions {
  /** Token contract address */
  token: string;

  /** Receiver address for minted tokens */
  receiver: string;

  /** Amount to mint (string for large numbers, e.g., "1000000000000000000000") */
  amount: string;
}

/**
 * Options for grant roles command (`generate-grant-roles`).
 *
 * @remarks
 * Grants or revokes mint/burn roles to/from a TokenPool. Required before
 * the pool can burn/mint tokens for cross-chain transfers.
 *
 * @internal
 */
interface GrantRolesOptions extends BaseOptions {
  /** Token contract address */
  token: string;

  /** Pool contract address to grant/revoke roles */
  pool: string;

  /** Role type: 'mint', 'burn', or 'both' (default: 'both') */
  roleType?: 'mint' | 'burn' | 'both';

  /** Action: 'grant' or 'revoke' (default: 'grant') */
  action?: 'grant' | 'revoke';
}

/**
 * Options for allow list updates command (`generate-allow-list-updates`).
 *
 * @remarks
 * Updates the sender allow list for a TokenPool. Controls which
 * addresses can send/receive tokens through the pool.
 *
 * @internal
 */
interface AllowListUpdatesOptions extends BaseOptions {
  /** Path to JSON input file with allow list updates */
  input: string;

  /** TokenPool contract address (always required) */
  pool: string;

  /** AdvancedPoolHooks contract address (optional; if omitted, uses v1 pool direct mode) */
  hooks?: string;
}

/**
 * Options for rate limiter config command (`generate-rate-limiter-config`).
 *
 * @remarks
 * Configures token bucket rate limiter for a TokenPool. Controls maximum
 * transfer capacity and refill rate.
 *
 * @internal
 */
interface RateLimiterConfigOptions extends BaseOptions {
  /** Path to JSON input file with rate limiter configuration */
  input: string;

  /** TokenPool contract address */
  pool: string;
}

/**
 * Options for accept ownership command (`generate-accept-ownership`).
 *
 * @remarks
 * Accepts ownership of a contract using two-step ownership transfer pattern.
 * Works with any Chainlink contract (tokens, pools, etc.) using this pattern.
 *
 * @internal
 */
interface AcceptOwnershipOptions {
  /** Contract address to accept ownership of */
  address: string;

  /** Acceptance method: 'ownable' (default) or 'default-admin' */
  method?: 'ownable' | 'default-admin';

  /** Path to output file (optional, defaults to stdout) */
  output?: string;

  /** Output format: 'calldata' (default), 'safe-json', or 'json' */
  format?:
    | typeof OUTPUT_FORMAT.CALLDATA
    | typeof OUTPUT_FORMAT.SAFE_JSON
    | typeof OUTPUT_FORMAT.JSON;

  /** Safe multisig contract address (required for safe-json format) */
  safe?: string;

  /** Safe owner address (required for safe-json format) */
  owner?: string;

  /** Chain ID where transaction will be executed (required for safe-json format) */
  chainId?: string;
}

/**
 * Options for register admin command (`generate-register-admin`).
 *
 * @remarks
 * Registers as the CCIP admin for a token via the RegistryModuleOwnerCustom contract.
 *
 * @internal
 */
interface RegisterAdminOptions {
  /** RegistryModuleOwnerCustom contract address */
  module: string;

  /** Token contract address */
  token: string;

  /** Registration method: 'get-ccip-admin', 'owner', or 'access-control' */
  method: 'get-ccip-admin' | 'owner' | 'access-control';

  /** Path to output file (optional, defaults to stdout) */
  output?: string;

  /** Output format: 'calldata' (default), 'safe-json', or 'json' */
  format?:
    | typeof OUTPUT_FORMAT.CALLDATA
    | typeof OUTPUT_FORMAT.SAFE_JSON
    | typeof OUTPUT_FORMAT.JSON;

  /** Safe multisig contract address (required for safe-json format) */
  safe?: string;

  /** Safe owner address (required for safe-json format) */
  owner?: string;

  /** Chain ID where transaction will be executed (required for safe-json format) */
  chainId?: string;
}

/**
 * Options for token admin registry command (`generate-token-admin-registry`).
 *
 * @remarks
 * Interacts with the TokenAdminRegistry contract for managing token pool associations
 * and admin role transfers.
 *
 * @internal
 */
interface TokenAdminRegistryOptions {
  /** TokenAdminRegistry contract address */
  tokenAdminRegistry: string;

  /** Token contract address */
  token: string;

  /** Method: 'set-pool', 'transfer-admin', or 'accept-admin' */
  method: 'set-pool' | 'transfer-admin' | 'accept-admin';

  /** Pool address (required for set-pool method) */
  pool?: string;

  /** New admin address (required for transfer-admin method) */
  newAdmin?: string;

  /** Path to output file (optional, defaults to stdout) */
  output?: string;

  /** Output format: 'calldata' (default), 'safe-json', or 'json' */
  format?:
    | typeof OUTPUT_FORMAT.CALLDATA
    | typeof OUTPUT_FORMAT.SAFE_JSON
    | typeof OUTPUT_FORMAT.JSON;

  /** Safe multisig contract address (required for safe-json format) */
  safe?: string;

  /** Safe owner address (required for safe-json format) */
  owner?: string;

  /** Chain ID where transaction will be executed (required for safe-json format) */
  chainId?: string;
}

/**
 * Options for generate-finality-config command (`generate-finality-config`).
 *
 * @remarks
 * Configures the allowed finality mode on a TokenPool v2 contract. Optionally
 * sets a fast-finality transfer (FTF) rate limit bucket for a specific chain.
 *
 * @internal
 */
interface FinalityConfigOptions {
  /** TokenPool contract address */
  pool: string;

  /** Block depth (1–65535). Omit for reset (WAIT_FOR_FINALITY). */
  blockdepth?: string;

  /** Enable WAIT_FOR_SAFE mode */
  waitForSafe?: boolean;

  /** Remote chain selector for FTF rate limits (required if any rate limit option is set) */
  chainSelector?: string;

  /** Outbound FTF token bucket capacity */
  outboundCapacity?: string;

  /** Outbound FTF token bucket rate */
  outboundRate?: string;

  /** Whether outbound FTF bucket is enabled */
  outboundEnabled?: string;

  /** Inbound FTF token bucket capacity */
  inboundCapacity?: string;

  /** Inbound FTF token bucket rate */
  inboundRate?: string;

  /** Whether inbound FTF bucket is enabled */
  inboundEnabled?: string;

  /** Path to output file (optional, defaults to stdout) */
  output?: string;

  /** Output format */
  format?:
    | typeof OUTPUT_FORMAT.CALLDATA
    | typeof OUTPUT_FORMAT.SAFE_JSON
    | typeof OUTPUT_FORMAT.JSON;

  /** Safe multisig contract address (required for safe-json format) */
  safe?: string;

  /** Safe owner address (required for safe-json format) */
  owner?: string;

  /** Chain ID where transaction will be executed (required for safe-json format) */
  chainId?: string;
}

/**
 * Options for check-roles command (`check-roles`).
 *
 * @remarks
 * Read-only command that queries MINTER_ROLE and BURNER_ROLE on a token contract.
 * Works with CrossChainToken and any token implementing the same AccessControl pattern.
 *
 * @internal
 */
interface CheckRolesOptions {
  /** RPC URL to connect to */
  rpcUrl: string;

  /** Token contract address */
  token: string;

  /** Account address to check roles for */
  account: string;
}

/**
 * Options for check-owner command (`check-owner`).
 *
 * @remarks
 * Read-only command that queries owner() on a contract.
 * Works with any Ownable contract (pools, tokens, etc.).
 *
 * @internal
 */
interface CheckOwnerOptions {
  /** RPC URL to connect to */
  rpcUrl: string;

  /** Contract address to check owner for */
  contract: string;
}

/**
 * Options for check-pool-config command (`check-pool-config`).
 *
 * @remarks
 * Read-only command that queries TokenPool configuration.
 * Shows pool info, supported chains, and per-chain configuration.
 *
 * @internal
 */
interface CheckPoolConfigOptions {
  /** RPC URL to connect to */
  rpcUrl: string;

  /** TokenPool contract address */
  pool: string;

  /** Optional comma-separated list of chain selectors to check */
  chains?: string;
}

/**
 * Options for check-token-admin-registry command (`check-token-admin-registry`).
 *
 * @remarks
 * Read-only command that queries TokenAdminRegistry configuration for a token.
 * Shows administrator, pending administrator, and linked pool.
 *
 * @internal
 */
interface CheckTokenAdminRegistryOptions {
  /** RPC URL to connect to */
  rpcUrl: string;

  /** TokenAdminRegistry contract address */
  tokenAdminRegistry: string;

  /** Token contract address */
  token: string;
}

/**
 * Creates and configures the Commander.js program instance.
 *
 * Factory function that initializes the root Command with program metadata.
 * Commands are added to this instance later in the module.
 *
 * @returns Configured Commander.js Command instance
 *
 * @remarks
 * Program Configuration:
 * - **name**: 'token-pools-calldata'
 * - **description**: Brief summary of tool purpose
 * - **version**: Current version from package.json
 *
 * @internal
 */
function createProgram(): Command {
  return new Command()
    .name('token-pools-calldata')
    .description('Generate calldata for TokenPool contract interactions')
    .version('1.0.0');
}

/**
 * Handles the `generate-chain-update` command.
 *
 * Generates calldata for configuring cross-chain connections on a TokenPool.
 * Reads chain update configuration from JSON input file and generates transaction.
 *
 * @param options - Command options from Commander.js
 *
 * @remarks
 * Workflow:
 * 1. Validate options (chain ID, safe address if safe-json format)
 * 2. Read input JSON file
 * 3. Build metadata for Safe JSON (if applicable)
 * 4. Generate transaction via TransactionService
 * 5. Write output using OutputService
 *
 * Input JSON Format:
 * ```json
 * {
 *   "chainsToAdd": [{ "remoteChainSelector": "...", ... }],
 *   "chainsToRemove": ["..."]
 * }
 * ```
 *
 * @internal
 */
async function handleChainUpdate(options: ChainUpdateOptions): Promise<void> {
  validateChainUpdateOptions(options);

  const inputPath = path.resolve(options.input);
  const inputJson = await fs.readFile(inputPath, 'utf-8');

  // Use TransactionService to generate transaction and Safe JSON
  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          tokenPoolAddress: options.tokenPool || '0xYOUR_POOL_ADDRESS',
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateChainUpdate(
    inputJson,
    options.tokenPool || '0xYOUR_POOL_ADDRESS',
    metadata,
  );

  // Write output using OutputService
  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-token-deployment` command.
 *
 * Generates deployment transaction for CrossChainToken and TokenPool via
 * TokenPoolFactory.deployToken(). Uses CREATE2 for deterministic addresses.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleTokenDeployment(options: TokenDeploymentOptions): Promise<void> {
  validateTokenDeploymentOptions(options);

  const inputPath = path.resolve(options.input);
  const inputJson = await fs.readFile(inputPath, 'utf-8');

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe,
          ownerAddress: options.owner!,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateTokenDeployment(
    inputJson,
    options.deployer,
    options.salt,
    options.safe,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-pool-deployment` command.
 *
 * Generates deployment transaction for TokenPool (without token) via
 * TokenPoolFactory.deployPool(). For existing tokens.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handlePoolDeployment(options: PoolDeploymentOptions): Promise<void> {
  validatePoolDeploymentOptions(options);

  const inputPath = path.resolve(options.input);
  const inputJson = await fs.readFile(inputPath, 'utf-8');

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe,
          ownerAddress: options.owner!,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generatePoolDeployment(
    inputJson,
    options.deployer,
    options.salt,
    options.safe,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-mint` command.
 *
 * Generates mint transaction for CrossChainToken contracts. Requires MINTER_ROLE
 * to be granted to the transaction sender.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleMint(options: MintOptions): Promise<void> {
  validateMintOptions(options);

  // Create input JSON from command line options
  const inputJson = JSON.stringify({
    receiver: options.receiver,
    amount: options.amount,
  });

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          tokenAddress: options.token,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateMint(
    inputJson,
    options.token,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-allow-list-updates` command.
 *
 * Generates transaction to update TokenPool allow list. Controls which addresses
 * can send/receive tokens through the pool.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleAllowListUpdates(options: AllowListUpdatesOptions): Promise<void> {
  validateAllowListOptions(options);

  const inputPath = path.resolve(options.input);
  const inputJson = await fs.readFile(inputPath, 'utf-8');

  const useHooks = !!options.hooks;
  const targetAddress = useHooks ? options.hooks! : options.pool;

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          contractAddress: targetAddress,
          useHooks,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateAllowListUpdates(
    inputJson,
    targetAddress,
    useHooks,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-update-advanced-pool-hooks` command.
 *
 * Generates transaction to set the AdvancedPoolHooks contract address on a TokenPool v2.
 * Must be called before allow-list management functions on the hooks contract.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleUpdateAdvancedPoolHooks(
  options: {
    pool: string;
    hooks: string;
  } & BaseOptions,
): Promise<void> {
  validateUpdateAdvancedPoolHooksOptions(options);

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          tokenPoolAddress: options.pool,
          hooksAddress: options.hooks,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateUpdateAdvancedPoolHooks(
    options.hooks,
    options.pool,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-rate-limiter-config` command.
 *
 * Generates transaction to configure TokenPool rate limiter. Implements token bucket
 * algorithm to control transfer rate (capacity + refill rate per chain).
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleRateLimiterConfig(options: RateLimiterConfigOptions): Promise<void> {
  validateRateLimiterOptions(options);

  const inputPath = path.resolve(options.input);
  const inputJson = await fs.readFile(inputPath, 'utf-8');

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          tokenPoolAddress: options.pool,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateRateLimiterConfig(
    inputJson,
    options.pool,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-grant-roles` command.
 *
 * Generates transaction(s) to grant or revoke mint/burn roles. Required before
 * a TokenPool can burn/mint tokens for cross-chain transfers.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleGrantRoles(options: GrantRolesOptions): Promise<void> {
  validateGrantRolesOptions(options);

  // Create input JSON from command line options
  const inputJson = JSON.stringify({
    pool: options.pool,
    roleType: options.roleType || 'both',
    action: options.action || 'grant',
  });

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          tokenAddress: options.token,
        }
      : undefined;

  const { transactions, safeJson } = await transactionService.generateRoleManagement(
    inputJson,
    options.token,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transactions,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-accept-ownership` command.
 *
 * Generates transaction to accept ownership of a contract using the two-step
 * ownership transfer pattern. Works with any Chainlink contract (tokens, pools, etc.).
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleAcceptOwnership(options: AcceptOwnershipOptions): Promise<void> {
  // Validate safe-json format requirements
  if (options.format === OUTPUT_FORMAT.SAFE_JSON) {
    if (!options.chainId || !options.safe || !options.owner) {
      throw new Error(
        'Chain ID (-c), safe address (-s), and owner address (-w) are required for safe-json format',
      );
    }
  }

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          contractAddress: options.address,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateAcceptOwnership(
    options.address,
    metadata,
    options.method,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-register-admin` command.
 *
 * Generates transaction to register as the CCIP admin for a token via the
 * RegistryModuleOwnerCustom contract.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleRegisterAdmin(options: RegisterAdminOptions): Promise<void> {
  validateRegisterAdminOptions(options);

  // Create input JSON from command line options
  const inputJson = JSON.stringify({
    moduleAddress: options.module,
    tokenAddress: options.token,
    method: options.method,
  });

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          moduleAddress: options.module,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateRegisterAdmin(
    inputJson,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `generate-token-admin-registry` command.
 *
 * Generates transaction for TokenAdminRegistry operations: set-pool,
 * transfer-admin, or accept-admin.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleTokenAdminRegistry(options: TokenAdminRegistryOptions): Promise<void> {
  validateTokenAdminRegistryOptions(options);

  // Create input JSON from command line options based on method
  const inputData: Record<string, string> = {
    registryAddress: options.tokenAdminRegistry,
    tokenAddress: options.token,
    method: options.method,
  };

  // Add method-specific fields
  if (options.method === 'set-pool' && options.pool) {
    inputData.poolAddress = options.pool;
  }
  if (options.method === 'transfer-admin' && options.newAdmin) {
    inputData.newAdminAddress = options.newAdmin;
  }

  const inputJson = JSON.stringify(inputData);

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          registryAddress: options.tokenAdminRegistry,
        }
      : undefined;

  const { transaction, safeJson } = await transactionService.generateTokenAdminRegistry(
    inputJson,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transaction,
    safeJson,
    options.output,
  );
}

// Role constants for CrossChainToken
const MINTER_ROLE = ethers.keccak256(ethers.toUtf8Bytes('MINTER_ROLE'));
const BURNER_ROLE = ethers.keccak256(ethers.toUtf8Bytes('BURNER_ROLE'));
const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;

/**
 * Handles the `generate-finality-config` command.
 *
 * Generates 1 or 2 transactions to configure the allowed finality mode on a
 * TokenPool v2 contract. An optional second transaction configures FTF rate
 * limits when `--chain-selector` is provided.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleFinalityConfig(options: FinalityConfigOptions): Promise<void> {
  validateFinalityConfigOptions(options);

  const allowedFinality = buildAllowedFinality(
    options.blockdepth ?? '',
    options.waitForSafe ?? false,
  );

  const hasFtfRateLimits = options.chainSelector !== undefined && options.chainSelector !== '';

  // Build input JSON
  interface FinalityInputData {
    allowedFinality: string;
    ftfRateLimits?: {
      remoteChainSelector: string;
      outboundConfig: { isEnabled: boolean; capacity: string; rate: string };
      inboundConfig: { isEnabled: boolean; capacity: string; rate: string };
    };
  }
  const inputData: FinalityInputData = { allowedFinality };

  if (hasFtfRateLimits) {
    inputData.ftfRateLimits = {
      remoteChainSelector: options.chainSelector!,
      outboundConfig: {
        isEnabled: options.outboundEnabled !== 'false',
        capacity: options.outboundCapacity ?? '0',
        rate: options.outboundRate ?? '0',
      },
      inboundConfig: {
        isEnabled: options.inboundEnabled !== 'false',
        capacity: options.inboundCapacity ?? '0',
        rate: options.inboundRate ?? '0',
      },
    };
  }

  const inputJson = JSON.stringify(inputData);

  const metadata =
    options.format === OUTPUT_FORMAT.SAFE_JSON
      ? {
          chainId: options.chainId!,
          safeAddress: options.safe!,
          ownerAddress: options.owner!,
          tokenPoolAddress: options.pool,
        }
      : undefined;

  const { transactions, safeJson } = await transactionService.generateFinalityConfig(
    inputJson,
    options.pool,
    metadata,
  );

  await outputService.write(
    options.format || OUTPUT_FORMAT.CALLDATA,
    transactions,
    safeJson,
    options.output,
  );
}

/**
 * Handles the `check-roles` command.
 *
 * Queries a token contract to check if an account has MINTER_ROLE and BURNER_ROLE.
 * This is a read-only operation that does not generate transactions.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleCheckRoles(options: CheckRolesOptions): Promise<void> {
  validateCheckRolesOptions(options);

  const provider = new ethers.JsonRpcProvider(options.rpcUrl);
  const tokenContract = new ethers.Contract(options.token, AccessControlABI, provider);

  logger.info('Checking roles on token contract', {
    token: options.token,
    account: options.account,
  });

  const hasRole = tokenContract.getFunction('hasRole');
  const [hasMinterRole, hasBurnerRole, hasAdminRole]: [boolean, boolean, boolean] =
    (await Promise.all([
      hasRole(MINTER_ROLE, options.account),
      hasRole(BURNER_ROLE, options.account),
      hasRole(DEFAULT_ADMIN_ROLE, options.account),
    ])) as [boolean, boolean, boolean];

  logger.info('Role check results', {
    token: options.token,
    account: options.account,
    MINTER_ROLE: hasMinterRole,
    BURNER_ROLE: hasBurnerRole,
    DEFAULT_ADMIN_ROLE: hasAdminRole,
  });

  if (hasMinterRole && hasBurnerRole) {
    logger.info('Account has both MINTER and BURNER roles');
  } else {
    const missing: string[] = [];
    if (!hasMinterRole) missing.push('MINTER_ROLE');
    if (!hasBurnerRole) missing.push('BURNER_ROLE');
    logger.info('Account is missing roles', { missing });
  }
}

/**
 * Handles the `check-owner` command.
 *
 * Queries a contract to get its current owner.
 * This is a read-only operation that does not generate transactions.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleCheckOwner(options: CheckOwnerOptions): Promise<void> {
  validateCheckOwnerOptions(options);

  const provider = new ethers.JsonRpcProvider(options.rpcUrl);
  const contract = new ethers.Contract(options.contract, OwnableABI, provider);

  logger.info('Checking owner of contract', {
    contract: options.contract,
  });

  const ownerFn = contract.getFunction('owner');
  const owner = (await ownerFn()) as string;

  logger.info('Owner check result', {
    contract: options.contract,
    owner: owner,
  });
}

/**
 * Rate limiter state structure from TokenPool.
 * @internal
 */
interface RateLimiterState {
  tokens: bigint;
  lastUpdated: number;
  isEnabled: boolean;
  capacity: bigint;
  rate: bigint;
}

/**
 * Handles the `check-pool-config` command.
 *
 * Queries a TokenPool contract to get its full configuration including
 * basic pool info and per-chain configuration.
 * This is a read-only operation that does not generate transactions.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleCheckPoolConfig(options: CheckPoolConfigOptions): Promise<void> {
  validateCheckPoolConfigOptions(options);

  const provider = new ethers.JsonRpcProvider(options.rpcUrl);
  const poolContract = new ethers.Contract(options.pool, TokenPoolABI, provider);
  const poolContractTyped = new ethers.Contract(options.pool, TYPE_AND_VERSION_FRAGMENT, provider);

  logger.info('Checking pool configuration', { pool: options.pool });

  // Get basic pool info
  const [token, decimals, owner, dynamicConfig, rmnProxy, typeAndVersion] = (await Promise.all([
    poolContract.getFunction('getToken')(),
    poolContract.getFunction('getTokenDecimals')(),
    poolContract.getFunction('owner')(),
    poolContract.getFunction('getDynamicConfig')(),
    poolContract.getFunction('getRmnProxy')(),
    poolContractTyped.getFunction('typeAndVersion')(),
  ])) as [string, number, string, [string, string, string], string, string];

  const [router, rateLimitAdmin, feeAdmin] = dynamicConfig;

  logger.info('Pool basic info', {
    pool: options.pool,
    token,
    decimals,
    owner,
    router,
    rmnProxy,
    rateLimitAdmin,
    feeAdmin,
    typeAndVersion,
  });

  // Get supported chains
  let chainSelectors: bigint[];
  if (options.chains) {
    // Use provided chain selectors
    chainSelectors = options.chains.split(',').map((s) => BigInt(s.trim()));
    logger.info('Checking specified chains', { count: chainSelectors.length });
  } else {
    // Get all supported chains
    chainSelectors = (await poolContract.getFunction('getSupportedChains')()) as bigint[];
    logger.info('Supported chains', { count: chainSelectors.length });
  }

  if (chainSelectors.length === 0) {
    logger.info('No remote chains configured');
    return;
  }

  // Get configuration for each chain
  for (const chainSelector of chainSelectors) {
    const chainSelectorStr = chainSelector.toString();

    try {
      // Check if chain is supported (in case user provided specific selectors)
      const isSupported = (await poolContract.getFunction('isSupportedChain')(
        chainSelector,
      )) as boolean;

      if (!isSupported) {
        logger.info('Chain not supported', { chainSelector: chainSelectorStr });
        continue;
      }

      // Get chain-specific configuration
      const [remotePools, remoteToken, rateLimiterStates] = (await Promise.all([
        poolContract.getFunction('getRemotePools')(chainSelector),
        poolContract.getFunction('getRemoteToken')(chainSelector),
        poolContract.getFunction('getCurrentRateLimiterState')(chainSelector, false),
      ])) as [string[], string, [RateLimiterState, RateLimiterState]];

      const [outboundState, inboundState] = rateLimiterStates;

      logger.info(`Chain ${chainSelectorStr} configuration`, {
        chainSelector: chainSelectorStr,
        remotePools: remotePools,
        remoteToken: remoteToken,
        outboundRateLimiter: {
          isEnabled: outboundState.isEnabled,
          capacity: outboundState.capacity.toString(),
          rate: outboundState.rate.toString(),
          currentTokens: outboundState.tokens.toString(),
          lastUpdated: outboundState.lastUpdated,
        },
        inboundRateLimiter: {
          isEnabled: inboundState.isEnabled,
          capacity: inboundState.capacity.toString(),
          rate: inboundState.rate.toString(),
          currentTokens: inboundState.tokens.toString(),
          lastUpdated: inboundState.lastUpdated,
        },
      });
    } catch (error) {
      logger.error(`Failed to get config for chain ${chainSelectorStr}`, {
        chainSelector: chainSelectorStr,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  logger.info('Pool configuration check complete', {
    pool: options.pool,
    chainsChecked: chainSelectors.length,
  });
}

/**
 * Token config structure from TokenAdminRegistry.
 * @internal
 */
interface TokenConfig {
  administrator: string;
  pendingAdministrator: string;
  tokenPool: string;
}

/**
 * Handles the `check-token-admin-registry` command.
 *
 * Queries the TokenAdminRegistry contract to get configuration for a token.
 * Shows administrator, pending administrator, and linked pool.
 * This is a read-only operation that does not generate transactions.
 *
 * @param options - Command options from Commander.js
 * @internal
 */
async function handleCheckTokenAdminRegistry(
  options: CheckTokenAdminRegistryOptions,
): Promise<void> {
  validateCheckTokenAdminRegistryOptions(options);

  const provider = new ethers.JsonRpcProvider(options.rpcUrl);
  const registryContract = new ethers.Contract(
    options.tokenAdminRegistry,
    TokenAdminRegistryABI,
    provider,
  );

  logger.info('Checking TokenAdminRegistry configuration', {
    registry: options.tokenAdminRegistry,
    token: options.token,
  });

  // Get token configuration
  const tokenConfig = (await registryContract.getFunction('getTokenConfig')(
    options.token,
  )) as TokenConfig;

  const isAdminZero = tokenConfig.administrator === ethers.ZeroAddress;
  const isPendingAdminZero = tokenConfig.pendingAdministrator === ethers.ZeroAddress;
  const isPoolZero = tokenConfig.tokenPool === ethers.ZeroAddress;

  logger.info('TokenAdminRegistry configuration', {
    token: options.token,
    administrator: isAdminZero ? '(not set)' : tokenConfig.administrator,
    pendingAdministrator: isPendingAdminZero ? '(none)' : tokenConfig.pendingAdministrator,
    tokenPool: isPoolZero ? '(not set)' : tokenConfig.tokenPool,
  });

  // Provide status summary
  if (isAdminZero) {
    logger.info('Token is NOT registered in TokenAdminRegistry - no CCIP admin assigned');
  } else if (!isPendingAdminZero) {
    logger.info('Admin transfer is in progress - pending admin must call acceptAdminRole()');
  } else if (isPoolZero) {
    logger.info('Token has admin but NO pool linked - call setPool() to link a pool');
  } else {
    logger.info('Token is fully configured with admin and pool');
  }
}

// Initialize the program
const program = createProgram();

// Add commands
program
  .command('generate-chain-update')
  .description('Generate calldata for applyChainUpdates function')
  .requiredOption('-i, --input <path>', 'Path to input JSON file')
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (for safe-json format)')
  .option(
    '-p, --token-pool <address>',
    'Token Pool contract address (optional, defaults to placeholder)',
  )
  .action(withErrorHandling(handleChainUpdate, 'generate-chain-update'));

program
  .command('generate-token-deployment')
  .description('Generate deployment transaction for CrossChainToken and pool')
  .requiredOption('-i, --input <path>', 'Path to input JSON file')
  .requiredOption('-d, --deployer <address>', 'TokenPoolFactory contract address')
  .requiredOption('--salt <bytes32>', 'Salt for create2')
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleTokenDeployment, 'generate-token-deployment'));

program
  .command('generate-pool-deployment')
  .description('Generate deployment transaction for TokenPool')
  .requiredOption('-i, --input <path>', 'Path to input JSON file')
  .requiredOption('-d, --deployer <address>', 'TokenPoolFactory contract address')
  .requiredOption('--salt <bytes32>', 'Salt for create2')
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required — used as futureOwner in factory call)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handlePoolDeployment, 'generate-pool-deployment'));

program
  .command('generate-mint')
  .description('Generate mint transaction for CrossChainToken')
  .requiredOption('-t, --token <address>', 'Token contract address')
  .requiredOption('-r, --receiver <address>', 'Receiver address')
  .requiredOption('-a, --amount <amount>', 'Amount to mint (as string for large numbers)')
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleMint, 'generate-mint'));

program
  .command('generate-grant-roles')
  .description('Generate transaction to grant or revoke mint/burn roles to/from token pool')
  .requiredOption('-t, --token <address>', 'Token contract address')
  .requiredOption('-p, --pool <address>', 'Pool contract address')
  .addOption(
    new Option('--role-type <type>', 'Role type').choices(['mint', 'burn', 'both']).default('both'),
  )
  .addOption(
    new Option('--action <type>', 'Action to perform')
      .choices(['grant', 'revoke'])
      .default('grant'),
  )
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleGrantRoles, 'generate-grant-roles'));

program
  .command('generate-allow-list-updates')
  .description(
    'Generate transaction to update allow list.\n' +
      'Without --hooks: calls applyAllowListUpdates on the pool directly (v1).\n' +
      'With --hooks: calls applyAllowListUpdates on the AdvancedPoolHooks contract (v2).',
  )
  .requiredOption('-i, --input <path>', 'Path to input JSON file')
  .requiredOption('-p, --pool <address>', 'TokenPool contract address')
  .option(
    '-k, --hooks <address>',
    'AdvancedPoolHooks contract address (v2 mode; if omitted uses pool direct v1 mode)',
  )
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleAllowListUpdates, 'generate-allow-list-updates'));

program
  .command('generate-update-advanced-pool-hooks')
  .description('Generate transaction to set the AdvancedPoolHooks contract on a TokenPool v2')
  .requiredOption('-p, --pool <address>', 'Token pool contract address')
  .requiredOption(
    '-k, --hooks <address>',
    'AdvancedPoolHooks contract address (use zero address to remove)',
  )
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleUpdateAdvancedPoolHooks, 'generate-update-advanced-pool-hooks'));

program
  .command('generate-rate-limiter-config')
  .description('Generate transaction to update chain rate limiter configuration')
  .requiredOption('-i, --input <path>', 'Path to input JSON file')
  .requiredOption('-p, --pool <address>', 'Token pool contract address')
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleRateLimiterConfig, 'generate-rate-limiter-config'));

program
  .command('generate-accept-ownership')
  .description('Generate transaction to accept ownership of a contract (token, pool, etc.)')
  .requiredOption('-a, --address <address>', 'Contract address to accept ownership of')
  .addOption(
    new Option(
      '--method <type>',
      'Acceptance method: ownable (default, calls acceptOwnership) or default-admin (calls acceptDefaultAdminTransfer)',
    )
      .choices(['ownable', 'default-admin'])
      .default('ownable'),
  )
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleAcceptOwnership, 'generate-accept-ownership'));

program
  .command('generate-register-admin')
  .description('Generate transaction to register as CCIP admin for a token')
  .requiredOption('-m, --module <address>', 'RegistryModuleOwnerCustom contract address')
  .requiredOption('-t, --token <address>', 'Token address')
  .addOption(
    new Option('--method <type>', 'Registration method')
      .choices(['get-ccip-admin', 'owner', 'access-control'])
      .makeOptionMandatory(true),
  )
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleRegisterAdmin, 'generate-register-admin'));

program
  .command('generate-token-admin-registry')
  .description(
    'Generate transaction for TokenAdminRegistry operations (set-pool, transfer-admin, accept-admin)',
  )
  .requiredOption('--token-admin-registry <address>', 'TokenAdminRegistry contract address')
  .requiredOption('--token <address>', 'Token address')
  .addOption(
    new Option('--method <type>', 'Method to call')
      .choices(['set-pool', 'transfer-admin', 'accept-admin'])
      .makeOptionMandatory(true),
  )
  .option('--pool <address>', 'Pool address (required for set-pool method)')
  .option('--new-admin <address>', 'New admin address (required for transfer-admin method)')
  .option('--output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('--format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('--safe <address>', 'Safe address (required for safe-json format)')
  .option('--owner <address>', 'Owner address (required for safe-json format)')
  .option('--chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleTokenAdminRegistry, 'generate-token-admin-registry'));

program
  .command('generate-finality-config')
  .description(
    'Generate transaction to set the allowed finality config on a TokenPool v2 contract.\n' +
      'Optionally generates a second transaction to configure FTF rate limits for a remote chain.',
  )
  .requiredOption('--pool <address>', 'TokenPool contract address')
  .option(
    '--blockdepth <n>',
    'Block depth for fast-finality (1–65535). Omit to reset to WAIT_FOR_FINALITY.',
  )
  .option('--wait-for-safe', 'Enable WAIT_FOR_SAFE mode (can be combined with --blockdepth)')
  .option(
    '--chain-selector <selector>',
    'Remote chain selector for FTF rate limits (required when any rate limit option is set)',
  )
  .option('--outbound-capacity <amount>', 'Outbound FTF token bucket capacity')
  .option('--outbound-rate <amount>', 'Outbound FTF token bucket rate (tokens/second)')
  .option(
    '--outbound-enabled <bool>',
    'Enable outbound FTF bucket (default: true if omitted with --chain-selector)',
  )
  .option('--inbound-capacity <amount>', 'Inbound FTF token bucket capacity')
  .option('--inbound-rate <amount>', 'Inbound FTF token bucket rate (tokens/second)')
  .option(
    '--inbound-enabled <bool>',
    'Enable inbound FTF bucket (default: true if omitted with --chain-selector)',
  )
  .option('-o, --output <path>', 'Path to output file (defaults to stdout)')
  .addOption(
    new Option('-f, --format <type>', 'Output format')
      .choices([OUTPUT_FORMAT.CALLDATA, OUTPUT_FORMAT.SAFE_JSON, OUTPUT_FORMAT.JSON])
      .default(OUTPUT_FORMAT.CALLDATA),
  )
  .option('-s, --safe <address>', 'Safe address (required for safe-json format)')
  .option('-w, --owner <address>', 'Owner address (required for safe-json format)')
  .option('-c, --chain-id <id>', 'Chain ID (required for safe-json format)')
  .action(withErrorHandling(handleFinalityConfig, 'generate-finality-config'));

program
  .command('check-roles')
  .description(
    'Check if an account has MINTER_ROLE and BURNER_ROLE on a CrossChainToken or compatible contract',
  )
  .requiredOption('--rpc-url <url>', 'RPC URL to connect to')
  .requiredOption('--token <address>', 'Token contract address')
  .requiredOption('--account <address>', 'Account address to check roles for')
  .action(withErrorHandling(handleCheckRoles, 'check-roles'));

program
  .command('check-owner')
  .description('Check the owner of a contract (TokenPool, token, or any Ownable contract)')
  .requiredOption('--rpc-url <url>', 'RPC URL to connect to')
  .requiredOption('--contract <address>', 'Contract address to check owner for')
  .action(withErrorHandling(handleCheckOwner, 'check-owner'));

program
  .command('check-pool-config')
  .description('Check TokenPool configuration including supported chains and rate limiters')
  .requiredOption('--rpc-url <url>', 'RPC URL to connect to')
  .requiredOption('--pool <address>', 'TokenPool contract address')
  .option(
    '--chains <selectors>',
    'Comma-separated chain selectors to check (if not provided, checks all supported chains)',
  )
  .action(withErrorHandling(handleCheckPoolConfig, 'check-pool-config'));

program
  .command('check-token-admin-registry')
  .description(
    'Check TokenAdminRegistry configuration for a token (administrator, pending admin, linked pool)',
  )
  .requiredOption('--rpc-url <url>', 'RPC URL to connect to')
  .requiredOption('--token-admin-registry <address>', 'TokenAdminRegistry contract address')
  .requiredOption('--token <address>', 'Token contract address')
  .action(withErrorHandling(handleCheckTokenAdminRegistry, 'check-token-admin-registry'));

// Parse command line arguments
void program.parse(process.argv);
