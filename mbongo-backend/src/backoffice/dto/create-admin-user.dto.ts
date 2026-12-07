import { ArrayNotEmpty, ArrayUnique, IsArray, IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { normalizeAdminPhone } from '../../common/admin-phone';

export class CreateAdminUserDto {
  @IsString()
  @Transform(({ value }) => normalizeAdminPhone(value))
  @Matches(/^\+?[0-9]{8,20}$/, { message: 'Téléphone invalide : 8 à 20 chiffres, avec un + initial facultatif.' })
  phone!: string;

  @IsString()
  @Length(4, 8, { message: 'Le PIN doit contenir 4 à 8 chiffres.' })
  @Matches(/^[0-9]+$/, { message: 'Le PIN doit contenir uniquement des chiffres.' })
  pin!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Sélectionnez au moins un rôle administrateur.' })
  @ArrayUnique()
  @IsString({ each: true })
  roleIds?: string[];
}
