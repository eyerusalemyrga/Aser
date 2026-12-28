import mongoose from 'mongoose';
import { Schema, opts, ref, money, etb, evidenceSchema, positiveAmount } from './_helpers.js';
import { PAYMENT_KINDS, PAYMENT_STATUS } from '../constants/enums.js';

const schema = new Schema({
  paymentReference: { type: String, required: true, unique: true },
  organizationId: ref('Organization', true),
  contractId: ref('PlatformContract', true),
  kind: { type: String, enum: PAYMENT_KINDS, default: 'PAYMENT' },
  reversesPaymentId: ref('PlatformPayment'),
  amount: money({ required: true }),
  currency: etb,
  periodStart: Date, 
  periodAmount: money(),
  months: { type: [new Schema({ periodStart: Date, amount: money() }, { _id: false })], default: undefined },
  paymentDate: { type: Date, required: true },
  paymentMethod: { type: String, trim: true },
  transactionReference: { type: String, trim: true },
  evidence: evidenceSchema,
  reason: String,
  status: { type: String, enum: PAYMENT_STATUS, default: 'RECORDED' },
  recordedBy: ref('User', true),
  idempotencyKey: String
}, opts);
schema.pre('validate', positiveAmount);
schema.index({ organizationId: 1, paymentDate: -1 });
schema.index({ contractId: 1, status: 1 });
schema.index({ transactionReference: 1 }, { unique: true, partialFilterExpression: { transactionReference: { $type: 'string' }, kind: 'PAYMENT' } });
schema.index({ recordedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
export const PlatformPayment = mongoose.model('PlatformPayment', schema, 'platform_payments');
