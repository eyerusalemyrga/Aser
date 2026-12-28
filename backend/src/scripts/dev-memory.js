import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const { SEED_OWNER_EMAIL: email, SEED_OWNER_PASSWORD: password, SEED_OWNER_NAME: fullName = 'Platform Admin' } = process.env;
if (!email || !password) {
  console.error('Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD in backend/.env first (see .env.example).');
  process.exit(1);
}

const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
process.env.MONGODB_URI = rs.getUri();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
const { connectDatabase } = await import('../config/db.js');
const { ensureBaseData, ensurePlatformAdmin } = await import('./bootstrap.js');
await connectDatabase(process.env.MONGODB_URI);
await ensureBaseData();
await ensurePlatformAdmin({ email, password, fullName });
console.log('In-memory MongoDB ready (data is lost on exit).');
console.log('  Sign in at POST /api/v1/platform/auth/login with the SEED_OWNER_* credentials from .env (then register companies from the console)');
await import('../server.js');
