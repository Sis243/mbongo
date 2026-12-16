import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { isTollCloudDemo } from '../toll/toll.cloud-demo';
import { databaseUrl } from '../config/database-config';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const url = databaseUrl();
    super({ datasources: { db: { url } }, ...(isTollCloudDemo() ? {transactionOptions:{maxWait:10000,timeout:25000}} : {}) });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
