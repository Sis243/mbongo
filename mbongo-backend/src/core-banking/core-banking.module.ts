import { Module } from '@nestjs/common';
import { CoreBankingController } from './core-banking.controller';
import { CadecoreCoreBankingAdapter } from './cadecore-core-banking.adapter';
import { CadecoreWalletPort } from './cadecore-wallet.port';
import { createCoreBankingAdapter } from './core-banking.factory';

@Module({
  controllers: [CoreBankingController],
  providers: [
    CadecoreCoreBankingAdapter,
    { provide: CadecoreWalletPort, useExisting: CadecoreCoreBankingAdapter },
    {
      provide: 'CORE_BANKING_ADAPTER',
      useFactory: createCoreBankingAdapter,
      inject: [CadecoreCoreBankingAdapter],
    },
  ],
  exports: ['CORE_BANKING_ADAPTER', CadecoreWalletPort],
})
export class CoreBankingModule {}
