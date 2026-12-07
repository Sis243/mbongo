import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Optional,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { PaymentLinksService } from './payment-links.service';
import { CreatePaymentLinkDto, PayPaymentLinkDto } from './payment-link.dto';
import { PaymentLinkExternalService } from './payment-link-external.service';
import { paymentLinkAddress } from './payment-link-address';

@ApiTags('Payment Links')
@Controller('payment-links')
@UseGuards(JwtAuthGuard)
export class PaymentLinksController {
  constructor(
    private readonly service: PaymentLinksService,
    @Optional() private readonly external?: PaymentLinkExternalService,
  ) {}

  @Post()
  create(
    @CurrentUser() user: JwtRequestUser,
    @Body() body: CreatePaymentLinkDto,
  ) {
    if (!body.title?.trim()) throw new BadRequestException('Titre requis');
    if (!body.amount || body.amount <= 0)
      throw new BadRequestException('Montant invalide');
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

  @Get(':id/checkout')
  async checkout(@CurrentUser() user: JwtRequestUser, @Param('id') id: string) {
    const quote = await this.service.checkout(id, user.userId);
    return {
      ...quote,
      publicUrl: paymentLinkAddress(id),
      externalAvailable: this.external?.isEnabled() ?? false,
    };
  }

  @Post(':id/pay')
  pay(
    @CurrentUser() user: JwtRequestUser,
    @Param('id') id: string,
    @Body() body: PayPaymentLinkDto,
  ) {
    return this.service.pay(id, user.userId, body);
  }
}
