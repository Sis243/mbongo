import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { isProductionLike } from '../config/runtime-config';

export function corsOptions(): CorsOptions {
  const origins = (process.env.CORS_ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean);
  if (!isProductionLike()) origins.push('http://localhost:3000', 'http://localhost:4000', 'http://localhost:3001');
  return {
    credentials: true,
    origin: (origin, callback) => {
      if (!origin || origins.includes(origin)) return callback(null, true);
      callback(new Error('Origine non autorisée'));
    },
  };
}
