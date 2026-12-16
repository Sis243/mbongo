import { ServiceUnavailableException } from '@nestjs/common';
import { isProductionLike } from '../config/runtime-config';
import type { CoreBankingAdapter } from './core-banking-adapter.interface';
import { CadecoreCoreBankingAdapter } from './cadecore-core-banking.adapter';
import { MockCoreBankingAdapter } from './mock-core-banking.adapter';
import { ShadozCoreBankingAdapter } from './shadoz-core-banking.adapter';

export function createCoreBankingAdapter(
  cadecore: CadecoreCoreBankingAdapter,
): CoreBankingAdapter {
  const provider = process.env.CORE_BANKING_PROVIDER;
  if (provider === 'cadecore') return cadecore;
  if (provider !== undefined && !['shadoz', 'mock'].includes(provider)) {
    throw new Error('CORE_BANKING_PROVIDER must be cadecore, shadoz or mock');
  }
  if (provider === 'mock') {
    if (isProductionLike())
      throw new Error('Mock core banking interdit en production et staging');
    return new MockCoreBankingAdapter();
  }
  if (process.env.SHADOZ_BASE_URL?.trim())
    return new ShadozCoreBankingAdapter();
  if (provider === 'shadoz')
    throw new Error('SHADOZ_BASE_URL is required for the shadoz provider');
  if (isProductionLike())
    return {
      lookupAccount: async () => {
        throw new ServiceUnavailableException(
          'Connexion bancaire indisponible',
        );
      },
    };
  return new MockCoreBankingAdapter();
}
