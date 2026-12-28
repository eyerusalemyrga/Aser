import mongoose from 'mongoose';
import { Schema, opts, ref } from './_helpers.js';
import { ORGANIZATION_STATUS } from '../constants/enums.js';

const schema = new Schema({
  organizationCode: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true },
  ownerFirstName: { type: String, trim: true },
  ownerLastName: { type: String, trim: true },
  phone: { type: String, trim: true },
  email: { type: String, lowercase: true, trim: true },
  logo: { type: String, select: false }, 
  address: { type: String, trim: true },
  status: { type: String, enum: ORGANIZATION_STATUS, default: 'PENDING' },
  registeredBy: ref('User'),
  activeContractId: ref('PlatformContract'),
  suspendedForNonPayment: { type: Boolean, default: false },
  statusReason: { type: String, trim: true },
  remarks: String
}, opts);
schema.index({ status: 1 });
schema.index({ name: 1 });
export const Organization = mongoose.model('Organization', schema, 'organizations');
