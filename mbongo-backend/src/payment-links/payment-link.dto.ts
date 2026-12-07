import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreatePaymentLinkDto {
  @IsString() @MinLength(1) @MaxLength(120) title!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount!: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
}
export class AdminCreatePaymentLinkDto extends CreatePaymentLinkDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) userId?: string;
  @IsOptional()
  @IsString()
  @MinLength(7)
  @MaxLength(30)
  recipientPhone?: string;
}
export class PayPaymentLinkDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedFee!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) expectedAmount!: number;
  @IsIn(['CDF', 'USD']) expectedCurrency!: string;
  @IsString() @MinLength(1) @MaxLength(80) expectedReceiverId!: string;
  @IsString() @MinLength(1) @MaxLength(80) idempotencyKey!: string;
}
export class ClosePaymentLinkDto {
  @IsIn(['CLOSED', 'EXPIRED']) status!: 'CLOSED' | 'EXPIRED';
}
