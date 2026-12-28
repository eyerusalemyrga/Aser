import mongoose from 'mongoose';
import { ApiError } from '../utils/errors.js';

export function notFound(_req, _res, next) { next(ApiError.notFound('Endpoint not found')); }


export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let code = err.code && typeof err.code === 'string' ? err.code : undefined;
  let message = err.message || 'Internal server error';
  let details = err.details;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400; code = 'VALIDATION_FAILED'; message = 'Validation failed';
    details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.ValidatorError) {
    status = 400; code = 'VALIDATION_FAILED';
  } else if (err instanceof mongoose.Error.VersionError) {
    status = 409; code = 'VERSION_CONFLICT'; message = 'This record was changed by someone else. Reload it and try again';
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400; code = 'BAD_REQUEST'; message = `Invalid value for ${err.path}`;
  } else if (err?.code === 11000) {
    status = 409; code = 'DUPLICATE';
    const field = Object.keys(err.keyPattern || err.keyValue || {}).filter((k) => k !== 'organizationId')[0];
    message = field ? `Duplicate value for ${field}` : 'Duplicate record';
  } else if (err?.type === 'entity.parse.failed') {
    status = 400; code = 'BAD_REQUEST'; message = 'Malformed JSON body';
  } else if (err?.type === 'entity.too.large') {
    status = 413; code = 'PAYLOAD_TOO_LARGE'; message = 'Request is too large';
  } else if (err?.code === 'LIMIT_FILE_SIZE') {
    status = 413; code = 'FILE_TOO_LARGE'; message = 'File is too large (max 5 MB)';
  }
  if (status >= 500 && !(err instanceof ApiError)) {
    console.error(err);
    message = 'Internal server error';
    details = undefined;
  }
  res.status(status).json({ error: { code: code || (status >= 500 ? 'INTERNAL' : 'ERROR'), message, ...(details ? { details } : {}) } });
}
