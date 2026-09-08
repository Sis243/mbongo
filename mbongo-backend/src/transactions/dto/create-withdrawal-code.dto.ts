import { IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateWithdrawalCodeDto {
  @IsNumber()
  @Min(500)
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
}

export class RedeemWithdrawalCodeDto {
  @IsString()
  code: string;

  @IsOptional()
  @IsString()
  agentPhone?: string;
}
