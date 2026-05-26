/**
 * @fileoverview Advanced pool hooks update transaction generator.
 *
 * Generates the `updateAdvancedPoolHooks(address)` transaction that sets or replaces
 * the AdvancedPoolHooks contract address on a TokenPool v2 contract.
 *
 * The AdvancedPoolHooks contract provides optional security features including
 * allow-listing, CCV management, and policy engine integration. This transaction
 * must be executed before calling allow-list management functions on the hooks contract.
 *
 * @module generators/updateAdvancedPoolHooks
 */

import { ethers } from 'ethers';
import { SafeTransactionDataBase, SafeOperationType } from '../types/safe';
import { DEFAULTS } from '../config';
import { UpdateAdvancedPoolHooksError } from '../errors/GeneratorErrors';
import { executeAsync, logError } from '../errors/AsyncErrorHandler';
import { ILogger, IInterfaceProvider } from '../interfaces';

/**
 * Generator interface for updateAdvancedPoolHooks transactions.
 * @public
 */
export interface UpdateAdvancedPoolHooksGenerator {
  /**
   * Generates the `updateAdvancedPoolHooks` transaction.
   *
   * @param hooksAddress - Address of the AdvancedPoolHooks contract to set (use
   *   `ethers.ZeroAddress` to remove hooks).
   * @param tokenPoolAddress - Address of the TokenPool v2 contract.
   * @returns Transaction data ready for Safe execution.
   * @throws {UpdateAdvancedPoolHooksError} On address validation or encoding failure.
   */
  generate(hooksAddress: string, tokenPoolAddress: string): Promise<SafeTransactionDataBase>;
}

/**
 * Creates an updateAdvancedPoolHooks transaction generator.
 *
 * @param logger - Logger instance.
 * @param interfaceProvider - Provider for contract ABI interfaces.
 * @returns Generator instance.
 * @public
 */
export function createUpdateAdvancedPoolHooksGenerator(
  logger: ILogger,
  interfaceProvider: IInterfaceProvider,
): UpdateAdvancedPoolHooksGenerator {
  return {
    async generate(
      hooksAddress: string,
      tokenPoolAddress: string,
    ): Promise<SafeTransactionDataBase> {
      await executeAsync(
        () => {
          if (!ethers.isAddress(tokenPoolAddress)) {
            throw new UpdateAdvancedPoolHooksError('Invalid token pool address', {
              tokenPoolAddress,
            });
          }
          if (!ethers.isAddress(hooksAddress)) {
            throw new UpdateAdvancedPoolHooksError('Invalid hooks contract address', {
              hooksAddress,
            });
          }
          return Promise.resolve();
        },
        UpdateAdvancedPoolHooksError,
        'Address validation failed',
        { tokenPoolAddress, hooksAddress },
      );

      logger.info('Generating updateAdvancedPoolHooks transaction', {
        tokenPoolAddress,
        hooksAddress,
      });

      try {
        const poolInterface = interfaceProvider.getTokenPoolInterface();
        const data = poolInterface.encodeFunctionData('updateAdvancedPoolHooks', [hooksAddress]);

        logger.info('Successfully generated updateAdvancedPoolHooks transaction', {
          tokenPoolAddress,
          hooksAddress,
        });

        return {
          to: tokenPoolAddress,
          value: DEFAULTS.TRANSACTION_VALUE,
          data,
          operation: SafeOperationType.Call,
        };
      } catch (error) {
        logError(error, 'generate updateAdvancedPoolHooks transaction', { tokenPoolAddress });
        throw error instanceof Error
          ? new UpdateAdvancedPoolHooksError(
              'Failed to generate updateAdvancedPoolHooks transaction',
              undefined,
              error,
            )
          : error;
      }
    },
  };
}
