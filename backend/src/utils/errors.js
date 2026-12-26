import { runForRequest } from './tenant.js';

export class ApiError extends Error {
  constructor(status, message, details, code) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
  static badRequest(msg, details) { return new ApiError(400, msg, details, 'BAD_REQUEST'); }
  static unauthorized(msg = 'Authentication required') { return new ApiError(401, msg, undefined, 'UNAUTHORIZED'); }
  static forbidden(msg = 'You do not have permission to perform this action') { return new ApiError(403, msg, undefined, 'FORBIDDEN'); }
  static notFound(msg = 'Resource not found') { return new ApiError(404, msg, undefined, 'NOT_FOUND'); }
  static conflict(msg, details) { return new ApiError(409, msg, details, 'CONFLICT'); }
  static tooMany(msg = 'Too many attempts; try again later') { return new ApiError(429, msg, undefined, 'RATE_LIMITED'); }
}

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve()
  .then(() => runForRequest(req, () => fn(req, res, next)))
  .catch(next);
