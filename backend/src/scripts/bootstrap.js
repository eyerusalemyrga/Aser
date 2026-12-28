import * as models from '../models/index.js';
import { Organization, User } from '../models/index.js';
import { runAsSystem, runAsPlatform } from '../utils/tenant.js';
import { seedClientRoles } from '../services/clientAdminService.js';
import { hashPassword } from '../services/authService.js';

export async function ensureBaseData({ syncIndexes = true } = {}) {
  await runAsSystem(async () => {
    for (const m of Object.values(models)) {
      if (!m?.modelName) continue;
      if (syncIndexes) await m.syncIndexes(); else await m.createIndexes();
    }
  });
  const orgs = await runAsSystem(() => Organization.find().select('_id').lean());
  for (const o of orgs) await seedClientRoles(o._id);
}

const splitName = (fullName = '') => {
  const [firstName, ...rest] = String(fullName).trim().split(/\s+/);
  return { firstName: firstName || 'Admin', lastName: rest.join(' ') || '-' };
};

export async function ensurePlatformAdmin({ email, password, fullName }) {
  if (!email || !password) return null;
  return runAsPlatform(async () => {
    if (await User.exists({})) return null;
    return User.create({ ...splitName(fullName), email, passwordHash: await hashPassword(password), accountStatus: 'ACTIVATED', mustChangePassword: true });
  });
}
