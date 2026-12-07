import { corsOptions } from './security/cors-options';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { authRateLimit, requestLogger, securityHeaders } from './security/security.middleware';
import { releaseMaintenance } from './security/release-maintenance';
import { json } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(securityHeaders);
  app.use(releaseMaintenance);
  app.use(requestLogger);
  app.use(authRateLimit);
  app.use('/backoffice/settings', json({ limit: '1mb' }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors(corsOptions());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('MBONGO API')
    .setDescription(
      'API de la plateforme MBONGO — authentification, portefeuille, transactions, paiements, cartes virtuelles, KYC, agents, marchands et administration.',
    )
    .setVersion('3.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .addTag('Auth', 'Inscription, connexion, OTP, refresh token')
    .addTag('Users', 'Profil utilisateur')
    .addTag('Wallet', 'Portefeuille CDF/USD')
    .addTag('Transactions', 'Virements, retraits, dépôts, airtime, TV, factures, marchand')
    .addTag('Bank', 'Comptes bancaires liés (CADECO)')
    .addTag('Cards', 'Cartes virtuelles')
    .addTag('KYC', 'Vérification d\'identité')
    .addTag('Merchant', 'Espace marchand')
    .addTag('Notifications', 'Notifications in-app')
    .addTag('Payment Gateway', 'Passerelle de paiement')
    .addTag('Bill Pay', 'Méthodes de paiement de factures')
    .addTag('OTP', 'Codes OTP SMS')
    .addTag('Admin Auth', 'Authentification administrateur')
    .addTag('Backoffice', 'Administration back-office')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);

  // Swagger UI via CDN (compatible Vercel serverless)
  SwaggerModule.setup('swagger', app, document, {
    swaggerOptions: { persistAuthorization: false },
    customSiteTitle: 'MBONGO API Docs',
    customCssUrl: 'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/swagger-ui.min.css',
    customJs: [
      'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/swagger-ui-bundle.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/swagger-ui-standalone-preset.min.js',
    ],
  });

  // Endpoint JSON brut du spec — utilisé par SwaggerHub
  const express = await import('express');
  (app as any).use('/swagger.json', express.default.Router().get('/', (_req: any, res: any) => res.json(document)));

  const port = Number(process.env.PORT ?? 3000);
  // Self-hosting: bind privately behind Nginx when HOST is configured.
  // Preserve the existing listen behaviour when HOST is absent (e.g. Vercel/dev).
  if (process.env.TRUST_PROXY_LOOPBACK === 'true') {
    app.getHttpAdapter().getInstance().set('trust proxy', 'loopback');
  }
  app.enableShutdownHooks();
  const host = process.env.HOST?.trim();
  if (host) {
    await app.listen(port, host);
  } else {
    await app.listen(port);
  }

  console.log(`MBONGO API running on http://localhost:${port}`);
  console.log(`Swagger docs: http://localhost:${port}/swagger`);
}
bootstrap();
