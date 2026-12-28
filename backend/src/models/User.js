import mongoose from 'mongoose';
import { Schema, opts, ref, tenantPlugin } from './_helpers.js';
import { ACCOUNT_STATUS } from '../constants/enums.js';
import { Counter } from './Counter.js';

const schema = new Schema({
  userCode: { type: String, trim: true },
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, required: true, trim: true },
  fullName: { type: String, trim: true }, 
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  passwordHash: { type: String, select: false },
  roleId: ref('Role', function needsRole() { return Boolean(this.organizationId); }),
  accountStatus: { type: String, enum: ACCOUNT_STATUS, default: 'INVITED' },
  mustChangePassword: { type: Boolean, default: true },
  failedLoginCount: { type: Number, default: 0 },
  lockedUntil: Date,
  passwordChangedAt: Date,
  createdBy: ref('User'),
  lastLoginAt: Date
}, opts);
schema.plugin(tenantPlugin, { kind: 'SHARED' });
schema.pre('validate', function name(next) {
  this.fullName = [this.firstName, this.lastName].filter(Boolean).join(' ');
  next();
});
export async function nextUserCode(organizationId, session) {
  const key = `${organizationId ? String(organizationId) : 'platform'}:USER`;
  const doc = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true, upsert: true, session });
  return `${organizationId ? 'EMP' : 'STF'}-${String(doc.seq).padStart(4, '0')}`;
}
schema.pre('save', async function code() {
  if (!this.userCode) this.userCode = await nextUserCode(this.organizationId, this.$session());
});

schema.index({ email: 1, organizationId: 1 }, { unique: true });
schema.index({ email: 1 }, { unique: true, partialFilterExpression: { organizationId: { $type: 'objectId' } }, name: 'org_user_email_global' });
schema.index({ organizationId: 1, roleId: 1 });
schema.index({ organizationId: 1, accountStatus: 1 });
export const User = mongoose.model('User', schema, 'users');
