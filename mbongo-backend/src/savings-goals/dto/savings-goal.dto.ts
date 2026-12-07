import { IsDateString, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateSavingsGoalDto {
  @IsString() @IsNotEmpty() name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) targetAmount: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
  @IsOptional() @IsString() emoji?: string;
  @IsOptional() @IsDateString() deadline?: string;
}

export class SavingsDepositDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() idempotencyKey?: string;
}

export class SavingsWithdrawDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() idempotencyKey?: string;
}
