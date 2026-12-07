import { IsString, Length } from 'class-validator';

// Keep the established route/field names for compatibility; new values are passwords.
export class ChangeAdminPinDto {
  @IsString()
  @Length(1, 128)
  currentPin!: string;

  @IsString()
  @Length(8, 128, { message: 'Le nouveau mot de passe doit contenir 8 à 128 caractères.' })
  newPin!: string;
}
