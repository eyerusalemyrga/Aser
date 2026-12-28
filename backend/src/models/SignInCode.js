import mongoose from 'mongoose';
import { Schema, ref } from './_helpers.js';
import { SIGN_IN_CODE_PURPOSES } from '../constants/enums.js';

const schema = new Schema({
  userId: ref('User', true),
  codeHash: { type: String, required: true },
  purpose: { type: String, enum: SIGN_IN_CODE_PURPOSES, default: 'INVITE' },
  expiresAt: { type: Date, required: true },
  usedAt: Date,
  cancelledAt: Date,
  failedAttempts: { type: Number, default: 0 },
  sentBy: ref('User')
}, { timestamps: { createdAt: true, updatedAt: false } });
schema.index({ userId: 1, createdAt: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
export const SignInCode = mongoose.model('SignInCode', schema, 'sign_in_codes');
