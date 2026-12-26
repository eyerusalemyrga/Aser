export function parsePagination(query, { defaultLimit = 20, maxLimit = 200 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  const sortField = typeof query.sort === 'string' && /^-?[A-Za-z_.]+$/.test(query.sort) ? query.sort : '-createdAt';
  return { page, limit, skip: (page - 1) * limit, sort: sortField };
}

export async function paginate(Model, filter, query, { populate, select, defaultLimit } = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { defaultLimit });
  let q = Model.find(filter).sort(sort).skip(skip).limit(limit);
  if (populate) q = q.populate(populate);
  if (select) q = q.select(select);
  const [items, total] = await Promise.all([q.lean({ getters: false }), Model.countDocuments(filter)]);
  return { items, page, limit, total, pages: Math.ceil(total / limit) || 1 };
}

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const searchRegex = (s) => new RegExp(escapeRegex(String(s).trim()), 'i');
