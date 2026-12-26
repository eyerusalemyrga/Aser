import Decimal from 'decimal.js';
import mongoose from 'mongoose';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export const D = (value) => {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  if (value instanceof Decimal) return value;
  if (value instanceof mongoose.Types.Decimal128) return new Decimal(value.toString());
  if (typeof value === 'object' && value.$numberDecimal !== undefined) return new Decimal(value.$numberDecimal);
  return new Decimal(String(value));
};

export const round2 = (value) => D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const toDec128 = (value) => mongoose.Types.Decimal128.fromString(round2(value).toFixed(2));
export const toMoneyString = (value) => round2(value).toFixed(2);
export const sum = (values) => values.reduce((acc, v) => acc.plus(D(v)), new Decimal(0));
export const min = (...values) => Decimal.min(...values.map(D));
export const max = (...values) => Decimal.max(...values.map(D));
export const isPositive = (value) => D(value).greaterThan(0);
export const isZero = (value) => D(value).isZero();

