import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { SavingsGoalsService } from './savings-goals.service';
import { CreateSavingsGoalDto, SavingsDepositDto, SavingsWithdrawDto } from './dto/savings-goal.dto';

@ApiTags('SavingsGoals')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('savings-goals')
export class SavingsGoalsController {
  constructor(private readonly service: SavingsGoalsService) {}

  @Post()
  create(@CurrentUser() u: JwtRequestUser, @Body() dto: CreateSavingsGoalDto) {
    return this.service.create(u.userId, dto);
  }

  @Get()
  findMine(@CurrentUser() u: JwtRequestUser) {
    return this.service.findMine(u.userId);
  }

  @Post(':id/deposit')
  deposit(@CurrentUser() u: JwtRequestUser, @Param('id') id: string, @Body() dto: SavingsDepositDto) {
    return this.service.deposit(u.userId, id, dto);
  }

  @Post(':id/withdraw')
  withdraw(@CurrentUser() u: JwtRequestUser, @Param('id') id: string, @Body() dto: SavingsWithdrawDto) {
    return this.service.withdraw(u.userId, id, dto);
  }

  @Delete(':id')
  cancel(@CurrentUser() u: JwtRequestUser, @Param('id') id: string) {
    return this.service.cancel(u.userId, id);
  }
}
