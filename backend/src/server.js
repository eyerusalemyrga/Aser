import { env, assertEnv } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { platformBranding } from './services/brandingService.js';
import { startScheduler } from './jobs/scheduler.js';
import { ensureBaseData, ensurePlatformAdmin } from './scripts/bootstrap.js';

async function main() {
  assertEnv();
  await connectDatabase(env.mongoUri);
  await ensureBaseData({ syncIndexes: false }); 
  const owner = await ensurePlatformAdmin({ email: process.env.SEED_OWNER_EMAIL, password: process.env.SEED_OWNER_PASSWORD, fullName: process.env.SEED_OWNER_NAME || 'Platform Admin' });
  if (owner) console.log(`Created console owner ${owner.email} (must change password at first sign-in)`);
  await platformBranding();
  const app = createApp();
  app.listen(env.port, () => console.log(`${env.platformName} API listening on :${env.port}`));
  if (env.enableScheduler) startScheduler();
}

main().catch((err) => {
  console.error('Failed to start API:', err);
  process.exit(1);
});
