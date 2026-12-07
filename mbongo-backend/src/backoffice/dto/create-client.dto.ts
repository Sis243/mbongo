import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateClientDto {
  @IsString() @Length(2, 100)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  name: string;

  @IsString() @Matches(/^\+[0-9]{8,20}$/)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  phone: string;

  @IsOptional() @IsEmail() email?: string;
}
