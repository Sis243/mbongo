import type { MoneyValue } from '../common/money';
export interface AuthenticatedUser {
  id: string;
  status: string;
  name: string;
  phone: string;
  createdAt: Date;
  wallet: {
    id: string;
    balance: MoneyValue;
    userId: string;
  } | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface JwtRequestUser {
  userId: string;
  phone: string;
  mustChangePin?: boolean;
}

export interface AuthRequestMetadata {
  userAgent?: string;
  ipAddress?: string;
}
