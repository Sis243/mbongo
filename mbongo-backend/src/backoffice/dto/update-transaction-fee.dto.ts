import { IsBoolean, IsNumber, IsOptional, Min } from 'class-validator';

export class UpdateTransactionFeeDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) fixedFee?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(0) percentFee?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) minAmount?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) maxAmount?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) dailyLimit?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monthlyLimit?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  agentFixedCommission?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  agentPercentCommission?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
