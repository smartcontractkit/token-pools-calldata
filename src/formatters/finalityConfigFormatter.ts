/**
 * @fileoverview Safe Transaction Builder JSON formatter for finality config transactions.
 *
 * Formats finality configuration transaction data into Safe Transaction Builder JSON.
 * Handles 1–2 transactions:
 *   1. Always: `setAllowedFinalityConfig(bytes4)`
 *   2. Optionally: `setRateLimitConfig(...)` for the FTF rate limit bucket
 *
 * @module formatters/finalityConfigFormatter
 */

import {
  FinalityConfigInput,
  SafeFinalityConfigMetadata,
  decodeFinalityLabel,
} from '../types/finalityConfig';
import { FinalityConfigTransactionResult } from '../generators/finalityConfig';
import { SafeTransactionBuilderJSON } from '../types/safe';
import { IInterfaceProvider } from '../interfaces';
import { buildMultiSafeTransactionJson } from '../utils/safeJsonBuilder';

/**
 * Formatter interface for finality config transactions to Safe JSON format.
 * @public
 */
export interface FinalityConfigFormatter {
  /**
   * Formats finality config transaction(s) to Safe Transaction Builder JSON.
   *
   * @param result - Transaction result from generator (1 or 2 transactions).
   * @param input - Finality config input (allowedFinality + optional ftfRateLimits).
   * @param metadata - Safe metadata including token pool address.
   * @returns Complete Safe Transaction Builder JSON ready for export.
   */
  format(
    result: FinalityConfigTransactionResult,
    input: FinalityConfigInput,
    metadata: SafeFinalityConfigMetadata,
  ): SafeTransactionBuilderJSON;
}

/**
 * Creates a finality config transaction formatter.
 *
 * @param interfaceProvider - Provider for contract ABI interfaces.
 * @returns Formatter instance implementing {@link FinalityConfigFormatter}.
 * @public
 */
export function createFinalityConfigFormatter(
  interfaceProvider: IInterfaceProvider,
): FinalityConfigFormatter {
  return {
    format(
      result: FinalityConfigTransactionResult,
      input: FinalityConfigInput,
      metadata: SafeFinalityConfigMetadata,
    ): SafeTransactionBuilderJSON {
      const modeLabel = decodeFinalityLabel(input.allowedFinality);
      const hasFtf = !!input.ftfRateLimits;

      const name = hasFtf ? 'Set Finality Config + FTF Rate Limits' : 'Set Finality Config';

      const description = hasFtf
        ? `Set finality mode to ${modeLabel} and configure FTF rate limits for chain ${input.ftfRateLimits!.remoteChainSelector}`
        : `Set finality mode to ${modeLabel}`;

      const functionNames = hasFtf
        ? ['setAllowedFinalityConfig', 'setRateLimitConfig']
        : ['setAllowedFinalityConfig'];

      return buildMultiSafeTransactionJson({
        transactions: result.transactions,
        metadata,
        name,
        description,
        contractInterface: interfaceProvider.getTokenPoolInterface(),
        functionNames,
      });
    },
  };
}
