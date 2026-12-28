import mongoose from 'mongoose';
import { Schema, ref } from './_helpers.js';
import { SCOPES } from '../constants/enums.js';


const schema = new Schema({
  userId: ref('User', true),
  scope: { type: String, enum: SCOPES, required: true },
  organizationId: ref('Organization'),
  tokenHash: { type: String, required: true, unique: true },
  family: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
  replacedBy: String,
  userAgent: String,
  ipAddress: String
}, { timestamps: { createdAt: true, updatedAt: false } });
schema.index({ userId: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
export const RefreshToken = mongoose.model('RefreshToken', schema, 'refresh_tokens');
