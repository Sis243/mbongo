import { IsNotEmpty, IsOptional, IsString, Length, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { normalizeAdminPhone } from '../../common/admin-phone';

export class LoginAdminDto {
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => normalizeAdminPhone(value))
  @Matches(/^\+?[0-9]{8,20}$/)
  phone!: string;

  @IsString()
  @Length(1, 128)
  pin!: string;

  @IsOptional()
  @IsString()
  @Length(6, 6)
  totpCode?: string;
}
