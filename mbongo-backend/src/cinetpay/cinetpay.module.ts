import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { CinetpayController } from './cinetpay.controller';
import { CinetpayService } from './cinetpay.service';

@Module({
  // forwardRef car TransactionsModule fournit CinetpayService (injection circulaire douce)
  imports: [AuthModule, forwardRef(() => TransactionsModule)],
  controllers: [CinetpayController],
  providers: [CinetpayService],
  exports: [CinetpayService],
})
export class CinetpayModule {}
