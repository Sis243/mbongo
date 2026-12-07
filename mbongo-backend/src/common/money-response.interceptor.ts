import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { map } from 'rxjs';

// Keep the existing mobile JSON number contract. Database arithmetic stays decimal.
export function serializeMoney(value: unknown): unknown {
  if (Prisma.Decimal.isDecimal(value)) return value.toNumber();
  if (
    value === null ||
    typeof value !== 'object' ||
    value instanceof Date ||
    Buffer.isBuffer(value) ||
    value instanceof StreamableFile
  )
    return value;
  if (Array.isArray(value)) return value.map(serializeMoney);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, serializeMoney(item)]),
  );
}

@Injectable()
export class MoneyResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map(serializeMoney));
  }
}
