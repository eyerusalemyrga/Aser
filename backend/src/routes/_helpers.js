import { Router } from 'express';
import multer from 'multer';
import { validObjectId } from '../middleware/validate.js';
import { ApiError } from '../utils/errors.js';
import { EVIDENCE_TYPES } from '../services/evidenceService.js';

export { validate, validObjectId } from '../middleware/validate.js';

export function moduleRouter() {
  const r = Router();
  r.param('id', (req, res, next) => validObjectId(req, res, next));
  return r;
}

export const doc = (summary, extra = {}) => Object.assign((_req, _res, next) => next(), { doc: { summary, ...extra } });

export const evidenceUpload = Object.assign(
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 30 },
    fileFilter: (_req, file, cb) => (EVIDENCE_TYPES[file.mimetype] ? cb(null, true) : cb(ApiError.badRequest('Evidence must be a PDF, JPG or PNG file')))
  }).single('evidence'),
  { multipartFile: 'evidence' }
);
