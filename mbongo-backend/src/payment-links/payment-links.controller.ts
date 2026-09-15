import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { PaymentLinksService } from './payment-links.service';

@ApiTags('Payment Links')
@Controller('payment-links')
@UseGuards(JwtAuthGuard)
export class PaymentLinksController {
  constructor(private readonly service: PaymentLinksService) {}

  @Post()
  create(
    @CurrentUser() user: JwtRequestUser,
    @Body() body: { title: string; amount: number; currency?: string; description?: string },
  ) {
    if (!body.title?.trim()) throw new BadRequestException('Titre requis');
    if (!body.amount || body.amount <= 0) throw new BadRequestException('Montant invalide');
    return this.service.create(user.userId, body);
  }

  @Get('my')
  listMine(@CurrentUser() user: JwtRequestUser) {
    return this.service.listMine(user.userId);
  }

  @Delete(':id')
  deleteOne(@CurrentUser() user: JwtRequestUser, @Param('id') id: string) {
    return this.service.deleteOne(user.userId, id);
  }
}
