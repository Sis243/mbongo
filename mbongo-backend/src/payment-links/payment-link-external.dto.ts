import {
  IsEmail,
  IsIn,
  IsNumber,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class GuestPaymentAttemptDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) guestToken!: string;
  @IsString() @Matches(/^[a-zA-Z0-9-]{16,80}$/) idempotencyKey!: string;
}
export class GuestPaymentStartDto extends GuestPaymentAttemptDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedFee!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) expectedAmount!: number;
  @IsIn(['CDF', 'USD']) expectedCurrency!: string;
  @IsString() @MinLength(1) @MaxLength(80) expectedReceiverId!: string;
  @IsString() @MinLength(2) @MaxLength(120) customerName!: string;
  @IsEmail() @MaxLength(254) customerEmail!: string;
  @IsString() @Matches(/^\+[1-9][0-9]{7,14}$/) customerPhone!: string;
}
