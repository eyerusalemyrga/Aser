import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { EvidenceFile } from '../models/EvidenceFile.js';
import { ApiError } from '../utils/errors.js';
import { env } from '../config/env.js';

export const EVIDENCE_TYPES = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' };
const MAGIC = { 'application/pdf': [0x25, 0x50, 0x44, 0x46], 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47] };

export async function storeEvidence(file, ctx) {
  if (!file) return undefined;
  const ext = EVIDENCE_TYPES[file.mimetype];
  if (!ext) throw ApiError.badRequest('Evidence must be a PDF, JPG or PNG file');
  const magic = MAGIC[file.mimetype];
  if (!magic.every((b, i) => file.buffer[i] === b)) throw ApiError.badRequest('The file content does not match its type');
  const storageKey = `platform/${crypto.randomUUID()}${ext}`;
  await EvidenceFile.create({ _id: storageKey, data: file.buffer });
  return {
    storageKey,
    fileName: path.basename(file.originalname).slice(0, 200),
    fileType: file.mimetype,
    size: file.size,
    checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    uploadedAt: new Date(),
    uploadedBy: ctx.user?._id
  };
}

export function signEvidenceLink(storageKey, fileName, fileType) {
  const token = jwt.sign({ k: storageKey, n: fileName, t: fileType, typ: 'evidence' }, env.jwtSecret, { expiresIn: '5m', algorithm: 'HS256' });
  return { url: `/api/v1/evidence/${token}`, expiresAt: new Date(Date.now() + 5 * 60000).toISOString() };
}

export function resolveEvidenceToken(token) {
  let p;
  try { p = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }); } catch { throw ApiError.notFound('Link expired or invalid'); }
  if (p.typ !== 'evidence' || !/^platform\/[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(p.k)) throw ApiError.notFound('Link expired or invalid');
  return { key: p.k, name: p.n, type: p.t };
}

export async function readEvidence(key) {
  const doc = await EvidenceFile.findById(key);
  if (!doc) throw ApiError.notFound('File not found');
  return doc.data;
}
