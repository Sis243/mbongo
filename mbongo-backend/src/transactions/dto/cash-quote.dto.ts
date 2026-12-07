import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CashQuoteDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
}

export class CinetpayDepositDto extends CashQuoteDto {
  @IsOptional() @IsString() @MaxLength(160) description?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedFee?: number;
  @IsOptional() @IsString() @MaxLength(80) idempotencyKey?: string;
}
