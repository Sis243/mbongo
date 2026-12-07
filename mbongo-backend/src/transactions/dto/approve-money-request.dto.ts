import { IsNumber, IsOptional, Min } from 'class-validator';

export class ApproveMoneyRequestDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedFee?: number;
}
