import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { databaseUrl } from './src/config/database-config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'ts-node prisma/seed.ts',
  },
  datasource: {
    url: databaseUrl(process.env, 'migration'),
  },
});
