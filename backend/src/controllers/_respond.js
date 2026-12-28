import { serialize } from '../utils/serialize.js';
import { asyncHandler } from '../utils/errors.js';

export const ctxFrom = (req) => ({ user: req.user, ip: req.ip });

export const ok = (res, data, status = 200, meta) => res.status(status).json({ data: serialize(data), ...(meta ? { meta } : {}) });
export const okPage = (res, page) => res.json({ data: serialize(page.items), meta: { page: page.page, limit: page.limit, total: page.total, pages: page.pages, ...(page.unread !== undefined ? { unread: page.unread } : {}) } });

export const handle = (fn, status = 200) => asyncHandler(async (req, res) => {
  const result = await fn(req, ctxFrom(req));
  if (result && result.__page) return okPage(res, result.__page);
  return ok(res, result, status);
});
export const page = (p) => ({ __page: p });

export const sendCsv = (res, filename, csv) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`﻿${csv}`);
};
