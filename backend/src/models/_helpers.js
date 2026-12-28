import mongoose from 'mongoose';
import { CURRENCY } from '../constants/enums.js';
import { tenantPlugin } from './_tenant.js';

export const { Schema } = mongoose;
export const ObjectId = Schema.Types.ObjectId;
const nonNegative = {
  validator: (v) => v === null || v === undefined || Number(v.toString()) >= 0,
  message: 'Monetary values must be non-negative'
};
export const money = (extra = {}) => ({ type: Schema.Types.Decimal128, validate: nonNegative, ...extra });
export const zero = () => mongoose.Types.Decimal128.fromString('0.00');
export const etb = { type: String, enum: [CURRENCY], default: CURRENCY };
export const ref = (name, required = false, extra = {}) => ({ type: ObjectId, ref: name, required, ...extra });
export const opts = { timestamps: true };
export { tenantPlugin };

export const evidenceSchema = new Schema({
  storageKey: { type: String, select: false },
  fileName: String,
  fileType: String,
  size: Number,
  checksum: String,
  uploadedAt: Date,
  uploadedBy: ref('User')
}, { _id: false });

export const lifecycleSchema = (actions) => new Schema({
  action: { type: String, enum: actions, required: true },
  effectiveDate: { type: Date, required: true },
  reason: String,
  performedBy: ref('User'),
  recordedAt: { type: Date, default: Date.now }
}, { _id: false });

export const positiveAmount = function positiveAmount(next) {
  if (this.amount && Number(this.amount.toString()) <= 0) {
    return next(new mongoose.Error.ValidatorError({ message: 'Amount must be greater than zero', path: 'amount' }));
  }
  next();
};

