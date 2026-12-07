import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { MoneyResponseInterceptor } from './common/money-response.interceptor';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { BackofficeModule } from './backoffice/backoffice.module';
import { CardsModule } from './cards/cards.module';
import { KycModule } from './kyc/kyc.module';
import { PrismaModule } from './prisma/prisma.module';
import { TransactionsModule } from './transactions/transactions.module';
import { UsersModule } from './users/users.module';
import { WalletModule } from './wallet/wallet.module';
import { AdminAuthModule } from './admin-auth/admin-auth.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OtpModule } from './otp/otp.module';
import { validateEnvironment } from './config/validate-env';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MerchantController } from './merchant.controller';
import { PaymentGatewayModule } from './payment-gateway/payment-gateway.module';
import { CoreBankingModule } from './core-banking/core-banking.module';
import { BillPayModule } from './bill-pay/bill-pay.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';
import { BrevoModule } from './common/brevo.module';
import { InboxModule } from './inbox/inbox.module';
import { FaqModule } from './faq/faq.module';
import { SupportModule } from './support/support.module';
import { SavingsGoalsModule } from './savings-goals/savings-goals.module';
import { TontineModule } from './tontine/tontine.module';
import { PaymentLinksModule } from './payment-links/payment-links.module';
import { CinetpayModule } from './cinetpay/cinetpay.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { ExchangeModule } from './exchange/exchange.module';
import { BusinessApplicationsModule } from './business-applications/business-applications.module';
import { TollModule } from './toll/toll.module';

@Module({
  imports: [
    TollModule,
    BusinessApplicationsModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnvironment,
    }),
    PrismaModule,
    UsersModule,
    AuthModule,
    WalletModule,
    TransactionsModule,
    CardsModule,
    KycModule,
    BackofficeModule,
    AdminAuthModule,
    NotificationsModule,
    OtpModule,
    PaymentGatewayModule,
    CoreBankingModule,
    BillPayModule,
    BrevoModule,
    InboxModule,
    FaqModule,
    SupportModule,
    SavingsGoalsModule,
    TontineModule,
    PaymentLinksModule,
    CinetpayModule,
    AnalyticsModule,
    ExchangeModule,
  ],
  controllers: [AppController, MerchantController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: MoneyResponseInterceptor },
    AppService,
    {
      provide: APP_FILTER,
      useClass: GlobalHttpExceptionFilter,
    },
  ],
  // PrismaService is globally available via PrismaModule
})
export class AppModule {}
