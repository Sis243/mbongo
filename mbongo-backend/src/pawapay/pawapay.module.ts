import { Module } from '@nestjs/common';
import { PawapayService } from './pawapay.service';
import { PawapayController } from './pawapay.controller';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [TransactionsModule],
  controllers: [PawapayController],
  providers: [PawapayService],
  exports: [PawapayService],
})
export class PawapayModule {}
