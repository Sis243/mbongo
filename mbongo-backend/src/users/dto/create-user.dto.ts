import { IsEmail, IsNotEmpty, IsOptional, IsString, Length, Matches } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @Matches(/^[0-9]{6}$/)
  otpCode?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[0-9+]{8,20}$/)
  phone: string;

  @IsString()
  @Length(4, 8)
  @Matches(/^[0-9]+$/)
  pin: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  fcmToken?: string;

  @IsString()
  @IsOptional()
  referralCode?: string;
}
