import mongoose from 'mongoose';
import { toMoneyString } from './money.js';

const SECRET_KEYS = new Set(['passwordHash', 'tokenHash', 'codeHash', 'storageKey', '__v']);

export function serialize(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof mongoose.Types.Decimal128) return toMoneyString(value.toString());
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (typeof value === 'object') {
    if (typeof value.toObject === 'function') value = value.toObject();
    if (value._bsontype === 'Decimal128') return toMoneyString(value.toString());
    if (value._bsontype === 'ObjectId' || value._bsontype === 'ObjectID') return value.toString();
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEYS.has(k)) continue;
      out[k] = serialize(v);
    }
    return out;
  }
  return value;
}
