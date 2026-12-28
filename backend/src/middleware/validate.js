import { ApiError } from '../utils/errors.js';


export const validate = (schema, source = 'body') => Object.assign((req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return next(ApiError.badRequest('Validation failed', details));
  }
  if (source === 'query') req.validatedQuery = result.data;
  else req[source] = result.data;
  next();
}, { schema, source });

export function validObjectId(req, _res, next) {
  for (const [k, v] of Object.entries(req.params)) {
    if (k === 'contractServiceId') continue; 
    if ((k === 'id' || k.endsWith('Id')) && !/^[a-f0-9]{24}$/i.test(v)) return next(ApiError.badRequest(`Invalid ${k}`));
  }
  next();
}
