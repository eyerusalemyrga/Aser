import mongoose from 'mongoose';
import { currentOrganizationId } from '../utils/tenant.js';

const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
export const Counter = mongoose.model('Counter', counterSchema, 'counters');

const scoped = (key) => { const org = currentOrganizationId(); return org ? `${org}:${key}` : `platform:${key}`; };

export async function nextSequence(name, session) {
  const doc = await Counter.findOneAndUpdate({ _id: scoped(name) }, { $inc: { seq: 1 } }, { new: true, upsert: true, session });
  return doc.seq;
}
export async function peekCode(prefix, { width = 6, skip = 0 } = {}) {
  const doc = await Counter.findById(scoped(prefix)).lean();
  return `${prefix}-${String((doc?.seq || 0) + 1 + skip).padStart(width, '0')}`;
}
export async function nextCode(prefix, { session, yearly = false, width = 6 } = {}) {
  const key = yearly ? `${prefix}-${new Date().getUTCFullYear()}` : prefix;
  const seq = await nextSequence(key, session);
  return `${key}-${String(seq).padStart(width, '0')}`;
}
