import crypto from 'node:crypto';
import cron from 'node-cron';
import mongoose from 'mongoose';
import { enforcePaymentSuspensions } from '../services/platform/organizationService.js';
import { runAsPlatform } from '../utils/tenant.js';

const Lock = mongoose.models.JobLock || mongoose.model('JobLock', new mongoose.Schema({ _id: String, owner: String, until: Date }, { versionKey: false }), 'job_locks');
const INSTANCE = crypto.randomUUID();
async function acquire(name, minutes) {
  const now = new Date();
  try {
    const r = await Lock.findOneAndUpdate({ _id: name, $or: [{ until: { $lt: now } }, { owner: INSTANCE }] }, { $set: { owner: INSTANCE, until: new Date(now.getTime() + minutes * 60000) } }, { upsert: true, new: true });
    return r?.owner === INSTANCE;
  } catch (err) {
    if (err.code === 11000) return false; 
    throw err;
  }
}

export function startScheduler() {
  const suspensions = async () => {
    try {
      if (!(await acquire('payment-suspensions', 30))) return;
      const done = await runAsPlatform(() => enforcePaymentSuspensions());
      if (done.length) console.log('[scheduler] suspended for non-payment:', done.join(', '));
    } catch (err) { console.error('[scheduler] payment suspensions failed', err); }
  };
  cron.schedule('5 * * * *', suspensions, { timezone: 'Africa/Addis_Ababa' });
  console.log('[scheduler] overdue clients are checked every hour');
  suspensions();
}
