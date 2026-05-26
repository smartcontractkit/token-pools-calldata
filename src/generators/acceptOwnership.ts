/**
 * @fileoverview Accept ownership transaction generator for contracts with two-step ownership.
 *
 * Supports two ownership acceptance patterns used by CCIP contracts:
 *
 * - `ownable` (default): Calls `acceptOwnership()` — for TokenPool contracts that use
 *   the Chainlink two-step Ownable pattern (transferOwnership + acceptOwnership).
 *
 * - `default-admin`: Calls `acceptDefaultAdminTransfer()` — for CrossChainToken contracts
 *   that use OpenZeppelin's AccessControlDefaultAdminRules. The TokenPoolFactory 2.0.0
 *   calls `beginDefaultAdminTransfer(futureOwner)` on the token during deployment; the
 *   Safe must call `acceptDefaultAdminTransfer()` to finalise the transfer.
 *
 * @module generators/acceptOwnership
 */

import { ethers } from 'ethers';

import { SafeOperationType, SafeTransactionDataBase } from '../types/safe';
import { DEFAULTS } from '../config';
import { AcceptOwnershipError } from '../errors';
import { executeAsync } from '../errors/AsyncErrorHandler';
import { ILogger } from '../interfaces';

/** Ownership acceptance method. */
export type AcceptOwnershipMethod = 'ownable' | 'default-admin';

/**
 * Generator interface for accept ownership transactions.
 *
 * @public
 */
export interface AcceptOwnershipGenerator {
  /**
   * Generates the acceptance transaction for a contract.
   *
   * @param contractAddress - Address of the contract to accept ownership of
   * @param method - `'ownable'` (default) for `acceptOwnership()`;
   *                 `'default-admin'` for `acceptDefaultAdminTransfer()`
   * @returns Promise resolving to transaction data for Safe execution
   */
  generate(
    contractAddress: string,
    method?: AcceptOwnershipMethod,
  ): Promise<SafeTransactionDataBase>;
}

/**
 * Creates an accept ownership transaction generator.
 *
 * @param logger - Logger instance for operation logging
 * @returns Accept ownership generator instance
 *
 * @public
 */
export function createAcceptOwnershipGenerator(logger: ILogger): AcceptOwnershipGenerator {
  return {
    async generate(
      contractAddress: string,
      method: AcceptOwnershipMethod = 'ownable',
    ): Promise<SafeTransactionDataBase> {
      await executeAsync(
        () => {
          if (!ethers.isAddress(contractAddress)) {
            throw new AcceptOwnershipError('Invalid contract address format', {
              contractAddress,
            });
          }
          return Promise.resolve();
        },
        AcceptOwnershipError,
        'Address validation failed',
        { contractAddress },
      );

      logger.info('Generating accept ownership transaction', { contractAddress, method });
      const fnSig =
        method === 'default-admin'
          ? 'function acceptDefaultAdminTransfer()'
          : 'function acceptOwnership()';
      const fnName = method === 'default-admin' ? 'acceptDefaultAdminTransfer' : 'acceptOwnership';

      const iface = new ethers.Interface([fnSig]);
      const data = iface.encodeFunctionData(fnName, []);

      logger.info('Successfully generated accept ownership transaction', {
        contractAddress,
        method,
        functionSelector: data.slice(0, 10),
      });

      return {
        to: contractAddress,
        value: DEFAULTS.TRANSACTION_VALUE,
        data,
        operation: SafeOperationType.Call,
      };
    },
  };
}
