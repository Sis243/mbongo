import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateTontineDto } from './dto/tontine.dto';
import { TontineService } from './tontine.service';

@ApiTags('Tontines')
@ApiBearerAuth('access-token')
@Controller('tontines')
@UseGuards(JwtAuthGuard)
export class TontineController {
  constructor(private readonly tontineService: TontineService) {}

  @Post()
  create(@Body() dto: CreateTontineDto, @CurrentUser() user: JwtRequestUser) {
    return this.tontineService.create(user.userId, dto);
  }

  @Get()
  findMine(@CurrentUser() user: JwtRequestUser) {
    return this.tontineService.findMine(user.userId);
  }

  @Get(':id')
  getDetail(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) {
    return this.tontineService.getDetail(id, user.userId);
  }

  @Post('join')
  join(@Body() body: { inviteCode: string }, @CurrentUser() user: JwtRequestUser) {
    return this.tontineService.join(body.inviteCode, user.userId);
  }

  @Post(':id/start')
  start(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) {
    return this.tontineService.start(id, user.userId);
  }

  @Post(':id/contribute')
  contribute(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) {
    return this.tontineService.contribute(id, user.userId);
  }

  @Post(':id/check-overdue')
  checkOverdue(@Param('id') id: string) {
    return this.tontineService.checkOverdueRounds(id);
  }

  @Delete(':id')
  cancel(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) {
    return this.tontineService.cancel(id, user.userId);
  }
}
