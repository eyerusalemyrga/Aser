import { env, assertEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { ensureBaseData, ensurePlatformAdmin } from './bootstrap.js';

assertEnv();
await connectDatabase(env.mongoUri);
await ensureBaseData();
const owner = await ensurePlatformAdmin({ email: process.env.SEED_OWNER_EMAIL, password: process.env.SEED_OWNER_PASSWORD, fullName: process.env.SEED_OWNER_NAME || 'Platform Admin' });
console.log(owner ? `Created platform owner ${owner.email} (console login; must change password)` : 'A console owner already exists; none created');
await disconnectDatabase();
