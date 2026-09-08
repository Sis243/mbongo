import { IsString, IsNotEmpty, IsNumber, IsOptional, IsIn, Min, Max, IsInt } from 'class-validator';

export class CreateTontineDto {
  @IsString() @IsNotEmpty() name: string;
  @IsNumber() @Min(500) amount: number;
  @IsInt() @Min(2) @Max(20) maxMembers: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
  @IsOptional() @IsIn(['WEEKLY', 'BIWEEKLY', 'MONTHLY']) frequency?: string;
  @IsOptional() @IsString() emoji?: string;
}

export class ContributeDto {
  // amount comes from the tontine definition — no body needed
}
