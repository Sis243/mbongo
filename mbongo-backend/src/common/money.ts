import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type MoneyValue = Prisma.Decimal | number;
export const decimal = (value: Prisma.Decimal.Value) =>
  new Prisma.Decimal(value);

// Validate client amounts before PostgreSQL rounds them to the storage scale.
export function exactAmount(value: number) {
  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 90_000_000_000_000 ||
    decimal(value).decimalPlaces() > 2
  ) {
    throw new BadRequestException(
      'Montant invalide : positif, deux décimales maximum',
    );
  }
  return decimal(value);
}

export function exactNonNegativeAmount(value: number) {
  return value === 0 ? decimal(0) : exactAmount(value);
}

export function exactPercentage(value: number) {
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value >= 1_000_000 ||
    decimal(value).decimalPlaces() > 6
  ) {
    throw new BadRequestException(
      'Pourcentage invalide : positif ou nul, six décimales maximum',
    );
  }
  return decimal(value);
}

export function exactRate(value: number) {
  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 90_000_000_000_000 ||
    decimal(value).decimalPlaces() > 8
  ) {
    throw new BadRequestException(
      'Taux invalide : positif, huit décimales maximum',
    );
  }
  return decimal(value);
}
