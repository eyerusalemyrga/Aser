import mongoose from 'mongoose';
import { tenantStore } from '../utils/tenant.js';


const QUERY_OPS = ['countDocuments', 'deleteMany', 'deleteOne', 'distinct', 'find', 'findOne', 'findOneAndDelete', 'findOneAndReplace', 'findOneAndUpdate', 'replaceOne', 'updateMany', 'updateOne'];

function scopeFilter(kind, modelName) {
  const s = tenantStore();
  if (!s) throw new Error(`Tenant context missing for ${modelName} query`);
  if (s.scope === 'SYSTEM') return null;
  if (s.scope === 'ORGANIZATION') return { organizationId: s.organizationId };
  if (s.scope === 'PLATFORM') {
    if (kind === 'SHARED') return { organizationId: null };
    throw new Error(`Platform staff cannot reach organization data in ${modelName}`);
  }
  throw new Error('Unknown tenant scope');
}

function stamp(doc, kind, modelName) {
  const s = tenantStore();
  if (!s) throw new Error(`Tenant context missing for ${modelName} write`);
  if (s.scope === 'SYSTEM') return;
  if (s.scope === 'ORGANIZATION') {
    if (doc.organizationId && String(doc.organizationId) !== String(s.organizationId)) {
      throw new Error(`Cross-organization write blocked on ${modelName}`);
    }
    doc.organizationId = s.organizationId;
    return;
  }
  if (kind === 'ORG') throw new Error(`Platform staff cannot write organization data in ${modelName}`);
  if (doc.organizationId) throw new Error(`Cross-organization write blocked on ${modelName}`);
  doc.organizationId = null;
}

export function tenantPlugin(schema, { kind = 'ORG' } = {}) {
  schema.add({ organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null, index: true } });

  for (const op of QUERY_OPS) {
    schema.pre(op, function scopeQuery() {
      if (this.getOptions()?.skipTenant) return;
      const f = scopeFilter(kind, this.model.modelName);
      if (f) this.where(f);
      const upd = this.getUpdate?.();
      if (upd && f) {
        if (upd.$set?.organizationId !== undefined || upd.organizationId !== undefined) delete (upd.$set || upd).organizationId;
        if (this.getOptions()?.upsert) this.setUpdate({ ...upd, $setOnInsert: { ...(upd.$setOnInsert || {}), ...f } });
      }
    });
  }
  schema.pre('aggregate', function scopeAggregate() {
    if (this.options?.skipTenant) return;
    const f = scopeFilter(kind, this._model?.modelName || 'aggregate');
    if (f) this.pipeline().unshift({ $match: f });
  });
  schema.pre('validate', function stampDoc() { stamp(this, kind, this.constructor.modelName); });
  schema.pre('insertMany', function stampMany(next, docs) {
    const list = Array.isArray(docs) ? docs : [docs];
    for (const d of list) stamp(d, kind, this.modelName);
    next();
  });
}
