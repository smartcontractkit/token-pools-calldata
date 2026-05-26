/**
 * @fileoverview Safe Transaction Builder JSON formatter for updateAdvancedPoolHooks transactions.
 *
 * Formats the `updateAdvancedPoolHooks(address)` transaction into Safe Transaction Builder
 * JSON format, ready for import and execution via a Gnosis Safe multisig.
 *
 * @module formatters/updateAdvancedPoolHooksFormatter
 */

import { SafeTransactionDataBase, SafeTransactionBuilderJSON, SafeMetadata } from '../types/safe';
import { IInterfaceProvider } from '../interfaces';
import { buildSafeTransactionJson } from '../utils/safeJsonBuilder';

/**
 * Metadata for updateAdvancedPoolHooks Safe transaction formatting.
 * @public
 */
export interface SafeUpdateAdvancedPoolHooksMetadata extends SafeMetadata {
  /** Address of the TokenPool contract */
  tokenPoolAddress: string;
  /** Address of the new AdvancedPoolHooks contract */
  hooksAddress: string;
}

/**
 * Formatter interface for updateAdvancedPoolHooks transactions.
 * @public
 */
export interface UpdateAdvancedPoolHooksFormatter {
  /**
   * Formats an updateAdvancedPoolHooks transaction to Safe Transaction Builder JSON.
   *
   * @param transaction - Raw transaction data from the generator
   * @param metadata - Safe metadata including pool and hooks addresses
   * @returns Complete Safe Transaction Builder JSON ready for export
   */
  format(
    transaction: SafeTransactionDataBase,
    metadata: SafeUpdateAdvancedPoolHooksMetadata,
  ): SafeTransactionBuilderJSON;
}

/**
 * Creates an updateAdvancedPoolHooks transaction formatter.
 *
 * @param interfaceProvider - Provider for contract ABI interfaces (TokenPool)
 * @returns Formatter instance.
 * @public
 */
export function createUpdateAdvancedPoolHooksFormatter(
  interfaceProvider: IInterfaceProvider,
): UpdateAdvancedPoolHooksFormatter {
  return {
    format(
      transaction: SafeTransactionDataBase,
      metadata: SafeUpdateAdvancedPoolHooksMetadata,
    ): SafeTransactionBuilderJSON {
      const description =
        metadata.hooksAddress === '0x0000000000000000000000000000000000000000'
          ? `Remove advanced pool hooks from pool ${metadata.tokenPoolAddress}`
          : `Set advanced pool hooks to ${metadata.hooksAddress} on pool ${metadata.tokenPoolAddress}`;

      return buildSafeTransactionJson({
        transaction,
        metadata,
        name: 'Update Advanced Pool Hooks',
        description,
        contractInterface: interfaceProvider.getTokenPoolInterface(),
        functionName: 'updateAdvancedPoolHooks',
      });
    },
  };
}
