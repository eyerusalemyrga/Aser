import mongoose from 'mongoose';
import { Schema, opts, tenantPlugin } from './_helpers.js';
import { ACTIVE_STATUS, SCOPES } from '../constants/enums.js';
import { Counter } from './Counter.js';

const schema = new Schema({
  code: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9_]+$/ },
  roleNumber: { type: String, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  scope: { type: String, enum: SCOPES, default: 'ORGANIZATION' },
  permissions: { type: [String], default: [] },
  isSystem: { type: Boolean, default: false },
  status: { type: String, enum: ACTIVE_STATUS, default: 'ACTIVE' }
}, opts);
schema.plugin(tenantPlugin, { kind: 'SHARED' });
export async function nextRoleNumber(organizationId, session) {
  const doc = await Counter.findOneAndUpdate({ _id: `${organizationId ? String(organizationId) : 'platform'}:ROLE` }, { $inc: { seq: 1 } }, { new: true, upsert: true, session });
  return `ROL-${String(doc.seq).padStart(4, '0')}`;
}
schema.pre('save', async function number() {
  if (!this.roleNumber) this.roleNumber = await nextRoleNumber(this.organizationId, this.$session());
});
schema.index({ organizationId: 1, code: 1 }, { unique: true });
schema.index({ organizationId: 1, name: 1 }, { unique: true });
export const Role = mongoose.model('Role', schema, 'roles');
