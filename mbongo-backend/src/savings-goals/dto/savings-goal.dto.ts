import { IsDateString, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateSavingsGoalDto {
  @IsString() @IsNotEmpty() name: string;
  @IsNumber() @Min(500) targetAmount: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
  @IsOptional() @IsString() emoji?: string;
  @IsOptional() @IsDateString() deadline?: string;
}

export class SavingsDepositDto {
  @IsNumber() @Min(1) amount: number;
}

export class SavingsWithdrawDto {
  @IsNumber() @Min(1) amount: number;
}
