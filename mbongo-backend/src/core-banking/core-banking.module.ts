import { Module, ServiceUnavailableException } from '@nestjs/common';
import { MockCoreBankingAdapter } from './mock-core-banking.adapter';
import { ShadozCoreBankingAdapter } from './shadoz-core-banking.adapter';
import { CoreBankingController } from './core-banking.controller';
import { isProductionLike } from '../config/runtime-config';

// Use real Shadoz adapter when SHADOZ_BASE_URL is configured, otherwise fall back to mock

@Module({
  controllers: [CoreBankingController],
  providers: [
    { provide: 'CORE_BANKING_ADAPTER', useFactory: () => {
      if (process.env.SHADOZ_BASE_URL) return new ShadozCoreBankingAdapter();
      if (isProductionLike()) return { lookupAccount: async () => {
        throw new ServiceUnavailableException('Connexion bancaire indisponible');
      } };
      return new MockCoreBankingAdapter();
    } },
  ],
  exports: ['CORE_BANKING_ADAPTER'],
})
export class CoreBankingModule {}
