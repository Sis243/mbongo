import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsIn,
  Min,
  Max,
  IsInt,
  Matches,
  IsArray,
  ArrayUnique,
  ArrayMinSize,
  ArrayMaxSize,
  MaxLength,
} from 'class-validator';

export class CreateTontineDto {
  @IsString() @IsNotEmpty() name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsInt() @Min(2) @Max(20) maxMembers: number;
  @IsOptional() @IsIn(['CDF', 'USD']) currency?: string;
  @IsOptional() @IsIn(['WEEKLY', 'BIWEEKLY', 'MONTHLY']) frequency?: string;
  @IsOptional() @IsString() emoji?: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(99.999999)
  acceptedFeePercent?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  acceptedFixedFee?: number;
}

export class JoinTontineDto {
  @IsString() @Matches(/^[A-Za-z0-9]{6}$/) inviteCode: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(99.999999)
  acceptedFeePercent?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  acceptedFixedFee?: number;
}

export class ContributeDto {
  @IsString() @IsNotEmpty() roundId: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount?: number;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{16,100}$/) idempotencyKey?: string;
}

export class BeneficiaryOrderDto {
  @IsArray() @ArrayUnique() @ArrayMinSize(1) @ArrayMaxSize(20)
  @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(100, { each: true })
  userIds: string[];
}
