/**
 * @fileoverview Type definitions and validation schemas for TokenPool finality configuration.
 *
 * This module defines the input parameters and validation rules for configuring the
 * allowed finality mode on TokenPool contracts. The finality config controls whether
 * fast-finality transfers (FTF) are enabled and under what conditions.
 *
 * Encoding follows the FinalityCodec library used by TokenPool v2:
 * - `0x00000000` — WAIT_FOR_FINALITY (default): full finality required; FTF disabled.
 * - `0x00010000` — WAIT_FOR_SAFE: FTF allowed once the `safe` head is reached.
 * - `0x0000NNNN` — BLOCK_DEPTH(N): FTF allowed after N block confirmations (1–65535).
 * - Modes can be combined: `0x00010000 | blockDepth` allows both simultaneously.
 *
 * @module types/finalityConfig
 */

import { z } from 'zod';
import { rateLimiterConfigSchema } from './rateLimiter';
import { SafeMetadata } from './safe';

// ─── FinalityCodec constants (from FinalityCodec.sol) ──────────────────────
/** Bit mask for the block-depth field (lower 16 bits). */
export const BLOCK_DEPTH_MASK = 0xffff;
/** Bit flag for the WAIT_FOR_SAFE mode (bit 16). */
export const WAIT_FOR_SAFE_FLAG = 0x00010000;
/** Maximum allowed block depth value. */
export const MAX_BLOCK_DEPTH = 65535;

/**
 * Encodes a human-readable finality mode into a bytes4 hex string suitable for
 * `setAllowedFinalityConfig()`.
 *
 * @param blockdepth - Block-depth string; empty or "0" means not set.
 * @param waitForSafe - Whether to enable WAIT_FOR_SAFE mode.
 * @returns A bytes4 hex string, e.g. `"0x00000005"`.
 * @throws If blockdepth is out of range.
 *
 * @example
 * buildAllowedFinality('5', false)   // "0x00000005"  — block-depth 5
 * buildAllowedFinality('', true)     // "0x00010000"  — wait-for-safe
 * buildAllowedFinality('5', true)    // "0x00010005"  — both modes
 * buildAllowedFinality('', false)    // "0x00000000"  — reset (full finality)
 */
export function buildAllowedFinality(blockdepth: string, waitForSafe: boolean): string {
  const depth = blockdepth !== '' ? Number(blockdepth) : 0;
  if (!Number.isInteger(depth) || depth < 0 || depth > MAX_BLOCK_DEPTH) {
    throw new Error(
      `--blockdepth must be an integer between 0 and ${MAX_BLOCK_DEPTH}, got: ${blockdepth}`,
    );
  }
  let value = depth & BLOCK_DEPTH_MASK;
  if (waitForSafe) value |= WAIT_FOR_SAFE_FLAG;
  return `0x${value.toString(16).padStart(8, '0')}`;
}

/**
 * Returns a human-readable label for a bytes4 finality config value.
 *
 * @example
 * decodeFinalityLabel('0x00000000')  // "WAIT_FOR_FINALITY (default)"
 * decodeFinalityLabel('0x00010000')  // "WAIT_FOR_SAFE"
 * decodeFinalityLabel('0x00000005')  // "BLOCK_DEPTH(5)"
 * decodeFinalityLabel('0x00010005')  // "BLOCK_DEPTH(5) + WAIT_FOR_SAFE"
 */
export function decodeFinalityLabel(allowedFinality: string): string {
  const value = parseInt(allowedFinality, 16);
  const depth = value & BLOCK_DEPTH_MASK;
  const hasSafe = (value & WAIT_FOR_SAFE_FLAG) !== 0;

  if (value === 0) return 'WAIT_FOR_FINALITY (default — fast finality disabled)';
  if (hasSafe && depth > 0) return `BLOCK_DEPTH(${depth}) + WAIT_FOR_SAFE`;
  if (hasSafe) return 'WAIT_FOR_SAFE';
  return `BLOCK_DEPTH(${depth})`;
}

// ─── Zod schemas ───────────────────────────────────────────────────────────

/**
 * Schema for the optional fast-finality transfer (FTF) rate limit bucket.
 *
 * When provided, the generator emits a second transaction calling
 * `setRateLimitConfig` with `fastFinality: true` for the specified chain.
 */
export const ftfRateLimitsSchema = z.object({
  /** Chain selector of the remote chain this FTF bucket applies to. */
  remoteChainSelector: z.string().min(1, 'remoteChainSelector is required'),
  /** Outbound token bucket config for FTF transfers. */
  outboundConfig: rateLimiterConfigSchema,
  /** Inbound token bucket config for FTF transfers. */
  inboundConfig: rateLimiterConfigSchema,
});

/** TypeScript type for FTF rate limit input. */
export type FtfRateLimitsInput = z.infer<typeof ftfRateLimitsSchema>;

/**
 * Schema for the full finality config generator input.
 */
export const finalityConfigInputSchema = z.object({
  /**
   * Encoded bytes4 finality value, e.g. `"0x00000005"`.
   * Use {@link buildAllowedFinality} to construct this from human-readable params.
   */
  allowedFinality: z
    .string()
    .regex(
      /^0x[0-9a-fA-F]{8}$/,
      'allowedFinality must be a valid bytes4 hex string (e.g. "0x00000005")',
    ),

  /** Optional FTF rate limit update — omit to skip the second transaction. */
  ftfRateLimits: ftfRateLimitsSchema.optional(),
});

/** TypeScript type for finality config input. */
export type FinalityConfigInput = z.infer<typeof finalityConfigInputSchema>;

/**
 * Safe metadata for finality config transactions.
 */
export interface SafeFinalityConfigMetadata extends SafeMetadata {
  /** Address of the TokenPool contract being configured. */
  tokenPoolAddress: string;
}
