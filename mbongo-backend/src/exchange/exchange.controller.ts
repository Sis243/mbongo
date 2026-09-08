import { Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
import { IsNumber, IsPositive, IsIn } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExchangeService } from './exchange.service';
import type { ExchangeDirection } from './exchange.service';

class ExchangeDto {
  @IsNumber() @IsPositive() amount: number;
  @IsIn(['CDF_TO_USD', 'USD_TO_CDF']) direction: ExchangeDirection;
}

@Controller('exchange')
@UseGuards(JwtAuthGuard)
export class ExchangeController {
  constructor(private readonly exchange: ExchangeService) {}

  @Get('rates')
  getRates() {
    return this.exchange.getRates();
  }

  @Post('quote')
  quote(@Req() req: { user: { sub: string } }, @Body() dto: ExchangeDto) {
    return this.exchange.quote(req.user.sub, dto.amount, dto.direction);
  }

  @Post('execute')
  execute(@Req() req: { user: { sub: string } }, @Body() dto: ExchangeDto) {
    return this.exchange.execute(req.user.sub, dto.amount, dto.direction);
  }
}
