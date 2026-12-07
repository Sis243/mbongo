import { IsIn, IsNumber, IsOptional, IsString, Min, MaxLength } from 'class-validator';

export class CreateWithdrawalCodeDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedFee?: number;
  @IsOptional() @IsString() @MaxLength(80) idempotencyKey?: string;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  @IsIn(['CDF', 'USD'])
  currency?: string;

  @IsOptional()
  @IsString()
  recipientPhone?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  agentId?: string;
}

export class RedeemWithdrawalCodeDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedAmount?: number;
  @IsString()
  code: string;

  @IsOptional()
  @IsString()
  agentPhone?: string;
}
