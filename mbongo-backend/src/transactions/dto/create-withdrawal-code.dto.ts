import { IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateWithdrawalCodeDto {
  @IsNumber()
  @Min(500)
  amount: number;

  @IsOptional()
  @IsString()
  @IsIn(['CDF', 'USD'])
  currency?: string;
}

export class RedeemWithdrawalCodeDto {
  @IsString()
  code: string;

  @IsOptional()
  @IsString()
  agentPhone?: string;
}
