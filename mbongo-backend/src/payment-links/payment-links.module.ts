import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PaymentLinksController } from './payment-links.controller';
import { PaymentLinksService } from './payment-links.service';
import { PaymentLinkExternalService } from './payment-link-external.service';
import { PaymentLinkPublicController } from './payment-link-public.controller';
import { CinetpayService } from '../cinetpay/cinetpay.service';

@Module({
  imports: [AuthModule],
  controllers: [PaymentLinksController, PaymentLinkPublicController],
  providers: [PaymentLinksService, PaymentLinkExternalService, CinetpayService],
  exports: [PaymentLinkExternalService],
})
export class PaymentLinksModule {}
