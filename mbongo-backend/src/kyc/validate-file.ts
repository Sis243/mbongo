import { BadRequestException } from '@nestjs/common';
import type { KycUploadedFile } from './kyc-file.types';

export function validateKycFile(file: KycUploadedFile) {
  const bytes = file.buffer;
  if (!bytes?.length || bytes.length > 5 * 1024 * 1024 || file.size !== bytes.length) {
    throw new BadRequestException('Taille de fichier KYC invalide');
  }
  const signatures: Record<string, () => boolean> = {
    'image/jpeg': () => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
    'image/png': () => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    'image/webp': () => bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
    'application/pdf': () => bytes.subarray(0, 5).toString() === '%PDF-',
  };
  const mime = file.mimetype === 'application/octet-stream' ? Object.keys(signatures).find(type => signatures[type]()) : file.mimetype;
  if (!mime || !signatures[mime]?.()) throw new BadRequestException('Contenu et type de fichier KYC incohérents');
  return mime;
}
