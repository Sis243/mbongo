import { IsIn, IsOptional, IsString } from 'class-validator';

export const KYC_DOCUMENT_TYPES = [
  'Carte nationale',
  "Carte d'électeur",
  'Passeport',
  'Permis de conduire',
] as const;

export type KycDocumentType = (typeof KYC_DOCUMENT_TYPES)[number];

export class SubmitKycDto {
  @IsString()
  @IsIn(KYC_DOCUMENT_TYPES)
  documentType: KycDocumentType;

  @IsOptional()
  @IsString()
  frontUrl?: string;

  @IsOptional()
  @IsString()
  backUrl?: string;

  @IsOptional()
  @IsString()
  selfieUrl?: string;
}
