import { env } from '../config/env.js';
import { PlatformSetting } from '../models/index.js';

const DEFAULT_NAME = env.platformName;
const MAIL_ADDRESS = /<([^>]+)>/.exec(env.smtp.from)?.[1] || env.smtp.from;

export async function platformBranding() {
  const b = await PlatformSetting.findById('branding').lean();
  env.platformName = b?.name || DEFAULT_NAME;
  if (b?.name) env.smtp.from = { name: b.name, address: MAIL_ADDRESS };
  return { name: env.platformName, logo: b?.logo || null };
}

export async function updatePlatformBranding(ctx, data) {
  await PlatformSetting.updateOne({ _id: 'branding' }, { $set: { ...data, updatedBy: ctx.user._id } }, { upsert: true });
  return platformBranding();
}
