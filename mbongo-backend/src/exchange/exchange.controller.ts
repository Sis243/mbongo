import { Controller, Get, Post, Body, UseGuards, Header } from '@nestjs/common';
import { IsNumber, IsPositive, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExchangeService } from './exchange.service';
import type { ExchangeDirection } from './exchange.service';

class ExchangeDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() amount: number;
  @IsIn(['CDF_TO_USD', 'USD_TO_CDF']) direction: ExchangeDirection;
  @IsOptional() @IsString() @MaxLength(128) idempotencyKey?: string;
  @IsOptional() @IsNumber() @IsPositive() expectedRate?: number;
}

@Controller('exchange')
@UseGuards(JwtAuthGuard)
export class ExchangeController {
  constructor(private readonly exchange: ExchangeService) {}

  @Get('rates')
  @Header('Cache-Control', 'no-store')
  getRates() {
    return this.exchange.getRates();
  }

  @Post('quote')
  quote(@CurrentUser() user: JwtRequestUser, @Body() dto: ExchangeDto) {
    return this.exchange.quote(user.userId, dto.amount, dto.direction);
  }

  @Post('execute')
  execute(@CurrentUser() user: JwtRequestUser, @Body() dto: ExchangeDto) {
    return this.exchange.execute(user.userId, dto.amount, dto.direction, dto.idempotencyKey, dto.expectedRate);
  }
}
