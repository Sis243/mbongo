import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class MerchantPaymentQuoteDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  merchant?: string;

  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  merchantPhone?: string;

  @IsOptional()
  @IsIn(['CDF', 'USD'])
  currency?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsString()
  @IsIn(['WALLET', 'QR'])
  method: string;

  @IsOptional()
  @IsString()
  terminalId?: string;

  @IsOptional()
  @IsString()
  terminalLabel?: string;

  @IsOptional()
  @IsString()
  location?: string;
}

export class CreateMerchantPaymentDto extends MerchantPaymentQuoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  idempotencyKey: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedFee: number;
}
