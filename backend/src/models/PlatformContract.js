import mongoose from 'mongoose';
import { Schema, opts, ref, money, lifecycleSchema } from './_helpers.js';
import { PLATFORM_CONTRACT_STATUS, PLATFORM_BILLING_CYCLES, LIFECYCLE_ACTIONS } from '../constants/enums.js';

const schema = new Schema({
  contractNumber: { type: String, required: true, unique: true },
  organizationId: ref('Organization', true),
  planName: { type: String, trim: true, default: 'Standard' },
  startDate: { type: Date, required: true },
  endDate: Date, 
  status: { type: String, enum: PLATFORM_CONTRACT_STATUS, default: 'ACTIVE' },
  billingCycle: { type: String, enum: PLATFORM_BILLING_CYCLES, default: 'ONE_TIME' },
  contractAmount: money({ required: true }),
  paymentDueDate: { type: Date, required: true }, 
  billingStart: Date,
  periodStart: Date, 
  termMonths: { type: Number, min: 0, default: 1 }, 
  lifecycleHistory: { type: [lifecycleSchema(LIFECYCLE_ACTIONS)], default: [] },
  remarks: String,
  createdBy: ref('User')
}, { ...opts, optimisticConcurrency: true, versionKey: 'version' });
schema.pre('validate', function check(next) {
  if (this.endDate && this.startDate && this.endDate <= this.startDate) {
    return next(new mongoose.Error.ValidatorError({ message: 'endDate must be after startDate', path: 'endDate' }));
  }
  next();
});
schema.index({ organizationId: 1, status: 1 });
schema.index({ organizationId: 1 }, { unique: true, partialFilterExpression: { status: 'ACTIVE' }, name: 'one_active_contract_per_org' });
schema.index({ paymentDueDate: 1 });
schema.index({ endDate: 1 });
export const PlatformContract = mongoose.model('PlatformContract', schema, 'platform_contracts');
