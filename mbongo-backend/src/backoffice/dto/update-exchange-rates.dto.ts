import { IsNumber, Min } from 'class-validator';

export class UpdateExchangeRatesDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) referenceRate: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) buyRate: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) sellRate: number;
}
