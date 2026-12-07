import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class AgentCashDepositDto {
  @IsString() @MinLength(5) @MaxLength(30) phone: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsIn(['CDF', 'USD']) currency: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedFee: number;
  @IsBoolean() cashReceived: boolean;
  @IsString() @MinLength(8) @MaxLength(80) idempotencyKey: string;
  @IsOptional() @IsString() @MaxLength(160) description?: string;
}
