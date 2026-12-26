import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';


const als = new AsyncLocalStorage();

export const tenantStore = () => als.getStore();


const runIn = (store, fn) => als.run(store, () => {
  const out = fn();
  return out && typeof out.exec === 'function' && typeof out.then === 'function' ? out.exec() : out;
});

export function runAsOrganization(organizationId, fn) {
  if (!organizationId) throw new Error('runAsOrganization needs an organizationId');
  return runIn({ scope: 'ORGANIZATION', organizationId: new mongoose.Types.ObjectId(String(organizationId)) }, fn);
}
export const runAsPlatform = (fn) => runIn({ scope: 'PLATFORM' }, fn);
export const runAsSystem = (fn) => runIn({ scope: 'SYSTEM' }, fn);

export function runForRequest(req, fn) {
  const t = req?.tenant;
  if (t?.scope === 'ORGANIZATION') return runAsOrganization(t.organizationId, fn);
  if (t?.scope === 'PLATFORM') return runAsPlatform(fn);
  if (als.getStore()) return fn();
  return runAsSystem(fn); 
}

export function currentOrganizationId() {
  const s = als.getStore();
  return s?.scope === 'ORGANIZATION' ? s.organizationId : null;
}
