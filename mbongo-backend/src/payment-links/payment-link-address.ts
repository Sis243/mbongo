import { ServiceUnavailableException } from '@nestjs/common';
import { isProductionLike } from '../config/runtime-config';

export function paymentLinkAddress(id: string) {
  const configured =
    process.env.PAYMENT_LINK_PUBLIC_BASE_URL ??
    'https://mbongo-backend.vercel.app';
  let base: URL;
  try {
    base = new URL(configured);
  } catch {
    throw new ServiceUnavailableException(
      'Adresse publique des liens indisponible',
    );
  }
  const local =
    ['127.0.0.1', 'localhost'].includes(base.hostname) && !isProductionLike();
  if (
    base.username ||
    base.password ||
    (base.protocol !== 'https:' && !(local && base.protocol === 'http:'))
  )
    throw new ServiceUnavailableException(
      'Adresse publique des liens invalide',
    );
  return new URL(`/pay/${encodeURIComponent(id)}`, base).toString();
}
