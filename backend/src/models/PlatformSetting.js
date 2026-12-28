import mongoose from 'mongoose';
import { Schema, ref } from './_helpers.js';

const schema = new Schema({
  _id: String,
  name: { type: String, trim: true },
  logo: String, 
  updatedBy: ref('User')
}, { timestamps: true });
export const PlatformSetting = mongoose.model('PlatformSetting', schema, 'platform_settings');
