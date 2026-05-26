/**
 * @fileoverview Finality configuration transaction generator for token pools.
 *
 * This module generates transactions for configuring the allowed finality mode on
 * TokenPool v2 contracts, with an optional second transaction to configure the
 * fast-finality transfer (FTF) rate limit bucket for a specific remote chain.
 *
 * Always generated:
 *   `setAllowedFinalityConfig(bytes4 allowedFinality)` — enables or disables FTF.
 *
 * Optionally generated (when `ftfRateLimits` is provided in input):
 *   `setRateLimitConfig([{remoteChainSelector, fastFinality: true, outbound, inbound}])`
 *
 * @module generators/finalityConfig
 */

import { ethers } from 'ethers';
import { finalityConfigInputSchema } from '../types/finalityConfig';
import { SafeTransactionDataBase, SafeOperationType } from '../types/safe';
import { DEFAULTS } from '../config';
import { FinalityConfigError } from '../errors';
import { executeAsync, logError } from '../errors/AsyncErrorHandler';
import { ILogger, IInterfaceProvider } from '../interfaces';

/** Result type returned by the finality config generator. */
export interface FinalityConfigTransactionResult {
  /** Always contains the `setAllowedFinalityConfig` transaction at index 0. */
  transactions: SafeTransactionDataBase[];
}

/**
 * Generator interface for finality config transactions.
 * @public
 */
export interface FinalityConfigGenerator {
  /**
   * Generates 1–2 transactions for finality configuration.
   *
   * @param inputJson - JSON string matching {@link FinalityConfigInput}.
   * @param tokenPoolAddress - Address of the TokenPool contract.
   * @returns Result with 1 transaction (finality only) or 2 transactions
   *          (finality + FTF rate limits).
   * @throws {FinalityConfigError} On validation or encoding failure.
   */
  generate(inputJson: string, tokenPoolAddress: string): Promise<FinalityConfigTransactionResult>;
}

/**
 * Creates a finality configuration transaction generator.
 *
 * @param logger - Logger instance.
 * @param interfaceProvider - Provider for contract ABI interfaces.
 * @returns Generator instance implementing {@link FinalityConfigGenerator}.
 * @public
 */
export function createFinalityConfigGenerator(
  logger: ILogger,
  interfaceProvider: IInterfaceProvider,
): FinalityConfigGenerator {
  return {
    async generate(
      inputJson: string,
      tokenPoolAddress: string,
    ): Promise<FinalityConfigTransactionResult> {
      if (!ethers.isAddress(tokenPoolAddress)) {
        throw new FinalityConfigError('Invalid token pool address', { tokenPoolAddress });
      }

      const parsedInput = await executeAsync(
        async () => finalityConfigInputSchema.parseAsync(JSON.parse(inputJson)),
        FinalityConfigError,
        'Invalid finality config input',
        { inputJson },
      );

      logger.info('Successfully validated finality config input', {
        allowedFinality: parsedInput.allowedFinality,
        hasFtfRateLimits: !!parsedInput.ftfRateLimits,
      });

      try {
        const poolInterface = interfaceProvider.getTokenPoolInterface();
        const transactions: SafeTransactionDataBase[] = [];

        // Transaction 1: setAllowedFinalityConfig(bytes4)
        const finalityData = poolInterface.encodeFunctionData('setAllowedFinalityConfig', [
          parsedInput.allowedFinality,
        ]);
        transactions.push({
          to: tokenPoolAddress,
          value: DEFAULTS.TRANSACTION_VALUE,
          data: finalityData,
          operation: SafeOperationType.Call,
        });

        // Transaction 2 (optional): setRateLimitConfig for FTF bucket
        if (parsedInput.ftfRateLimits) {
          const { remoteChainSelector, outboundConfig, inboundConfig } = parsedInput.ftfRateLimits;
          const rateLimitData = poolInterface.encodeFunctionData('setRateLimitConfig', [
            [
              {
                remoteChainSelector: BigInt(remoteChainSelector),
                fastFinality: true,
                outboundRateLimiterConfig: outboundConfig,
                inboundRateLimiterConfig: inboundConfig,
              },
            ],
          ]);
          transactions.push({
            to: tokenPoolAddress,
            value: DEFAULTS.TRANSACTION_VALUE,
            data: rateLimitData,
            operation: SafeOperationType.Call,
          });
        }

        logger.info('Successfully generated finality config transaction(s)', {
          tokenPoolAddress,
          allowedFinality: parsedInput.allowedFinality,
          transactionCount: transactions.length,
        });

        return { transactions };
      } catch (error) {
        if (error instanceof FinalityConfigError) throw error;
        logError(error, 'generate finality config transaction', { tokenPoolAddress });
        throw error instanceof Error
          ? new FinalityConfigError(
              'Failed to generate finality config transaction',
              { tokenPoolAddress },
              error,
            )
          : error;
      }
    },
  };
}
