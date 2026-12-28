import { zodToJsonSchema } from 'zod-to-json-schema';


const SECTIONS = { evidence: 'Platform: payments', branding: 'Platform: branding' };
const PLATFORM_SECTIONS = {
  auth: 'Platform: authentication', dashboard: 'Platform: dashboard', organizations: 'Platform: organizations', contracts: 'Platform: contracts',
  payments: 'Platform: payments', branding: 'Platform: branding'
};

function mountPath(layer) {
  return layer.regexp.source.replace('^\\', '').replace('\\/?(?=\\/|$)', '').replace(/\\\//g, '/').replace(/^\^/, '');
}

function walk(router, prefix, inheritedAuth, out) {
  let protectedFromHere = inheritedAuth;
  for (const layer of router.stack) {
    if (layer.route) {
      const handlers = layer.route.stack.map((l) => l.handle);
      const auth = protectedFromHere || handlers.some((h) => h.isAuthenticate);
      const permission = auth ? 'Signed in' : 'Public';
      const docInfo = handlers.find((h) => h.doc)?.doc || {};
      const validator = handlers.find((h) => h.schema && h.source === 'body');
      const multipartFile = handlers.find((h) => h.multipartFile)?.multipartFile;
      let path = prefix + layer.route.path;
      if (path.length > 1) path = path.replace(/\/$/, '');
      for (const method of Object.keys(layer.route.methods)) {
        out.push({ method: method.toUpperCase(), path, permission, auth, summary: docInfo.summary || '', doc: docInfo, bodySchema: validator?.schema, multipartFile });
      }
    } else if (layer.name === 'router') {
      walk(layer.handle, prefix + mountPath(layer), protectedFromHere, out);
    } else if (layer.handle?.isAuthenticate) {
      protectedFromHere = true; 
    }
  }
  return out;
}

export function listEndpoints(apiRouter) {
  const endpoints = [{ method: 'GET', path: '/api/health', permission: 'Public', auth: false, summary: 'Service and database health', doc: {} }];
  walk(apiRouter, '/api/v1', false, endpoints);
  return endpoints.map((e) => {
    const parts = e.path.split('/');
    if (e.path === '/api/health') return { ...e, section: 'Health' };
    if (parts[3] === 'platform') return { ...e, section: PLATFORM_SECTIONS[parts[4]] || 'Platform' };
    return { ...e, section: SECTIONS[parts[3]] || 'Other' };
  });
}


export const publicList = (endpoints) => endpoints.map(({ method, path, permission, summary, section }) => ({ section, method, path, summary, permission }));

export const operationId = (e) => `${e.method.toLowerCase()}_${e.path.replace(/[/:{}-]+/g, '_').replace(/^_|_$/g, '')}`;


const COMMON_LIST_PARAMS = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 }, description: 'Page number (default 1)' },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200 }, description: 'Items per page (default 20)' },
  { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Free-text search' },
  { name: 'sort', in: 'query', schema: { type: 'string' }, description: 'Sort field, prefix with - for descending, e.g. -createdAt' }
];

function bodyFor(e) {
  if (!e.bodySchema) {
    if (e.doc.example) return { required: true, content: { 'application/json': { schema: { type: 'object' }, example: e.doc.example } } };
    return undefined;
  }
  const schema = zodToJsonSchema(e.bodySchema, { target: 'openApi3', $refStrategy: 'none' });
  delete schema.$schema;
  if (e.multipartFile) {
    const props = { ...schema.properties, [e.multipartFile]: { type: 'string', format: 'binary', description: 'Optional evidence file (PDF/JPEG/PNG/WEBP, max 5 MB)' } };
    return {
      required: true,
      content: {
        'application/json': { schema },
        'multipart/form-data': { schema: { type: 'object', properties: props, required: schema.required } }
      }
    };
  }
  return { required: true, content: { 'application/json': { schema, ...(e.doc.example ? { example: e.doc.example } : {}) } } };
}

export function buildOpenApi(endpoints) {
  const paths = {};
  const tags = [];
  for (const e of endpoints) {
    if (!tags.includes(e.section)) tags.push(e.section);
    const oaPath = e.path.replace(/:(\w+)/g, '{$1}');
    const pathParams = [...e.path.matchAll(/:(\w+)/g)].map(([, name]) => ({
      name, in: 'path', required: true,
      schema: e.doc.enums?.[name] ? { type: 'string', enum: e.doc.enums[name] } : { type: 'string' },
      ...(e.doc.enums?.[name] ? {} : { description: name === 'key' ? 'Setting key, e.g. billing.paymentTermDays' : 'MongoDB ObjectId (24 hex characters)' })
    }));
    const isList = e.method === 'GET' && /^List /.test(e.summary);
    const queryParams = [
      ...(isList ? COMMON_LIST_PARAMS : []),
      ...(e.doc.query || []).map((name) => ({ name, in: 'query', schema: { type: 'string' } }))
    ].filter((q, i, arr) => arr.findIndex((x) => x.name === q.name) === i);
    const headerParams = (e.doc.headers || []).map((name) => ({ name, in: 'header', required: true, schema: { type: 'string' }, description: 'Unique value per submission; a retry with the same key returns the first record' }));
    const op = {
      tags: [e.section],
      summary: e.summary || `${e.method} ${e.path}`,
      description: `**Permission:** ${e.permission}`,
      operationId: operationId(e),
      parameters: [...pathParams, ...queryParams, ...headerParams],
      responses: {
        200: { description: 'OK — `{ "data": ..., "meta"?: ... }`' },
        ...(e.method === 'POST' ? { 201: { description: 'Created' } } : {}),
        400: { description: 'Validation failed' },
        ...(e.auth ? { 401: { description: 'Missing or expired token' }, 403: { description: 'Your role lacks the permission' } } : {}),
        404: { description: 'Not found' },
        409: { description: 'Conflict with the current state' }
      },
      ...(e.auth ? {} : { security: [] })
    };
    const body = bodyFor(e);
    if (body) op.requestBody = body;
    (paths[oaPath] ||= {})[e.method.toLowerCase()] = op;
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'Aser console API',
      version: '2.0.0',
      description: [
        'Client organizations, contracts and payments. Currency: **ETB**.',
        '',
        '### How to test here',
        '1. On the first sign-in, call **POST /api/v1/platform/auth/change-password** before anything else.',
        '2. To sign in, open **POST /api/v1/platform/auth/login**, click **Try it out**, enter e-mail and password, then **Execute**.',
        '3. Copy `accessToken` from the response, click **Authorize** (top right), paste it and confirm.',
        '4. Try any endpoint with **Try it out → Execute**. Access tokens last 15 minutes; log in again on 401.',
        '',
        'Responses are `{ "data", "meta" }`; errors are `{ "error": { "code", "message", "details" } }`. Money is sent and returned as strings with 2 decimals, e.g. "1500.00". Money-creating requests need an `Idempotency-Key` header.'
      ].join('\n')
    },
    servers: [{ url: '/' }],
    tags: tags.map((name) => ({ name })),
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    security: [{ bearerAuth: [] }],
    paths
  };
}


const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderIndexHtml(endpoints, baseUrl) {
  const groups = endpoints.reduce((acc, e) => { (acc[e.section] ||= []).push(e); return acc; }, {});
  const link = (e) => `/api/schema/swagger-ui/#/${encodeURIComponent(e.section)}/${operationId(e)}`;
  const rows = Object.entries(groups).map(([section, list]) => `
    <h2>${esc(section)} <span class="count">${list.length}</span></h2>
    <table><tbody>${list.map((e) => `<tr>
        <td class="m"><span class="method ${e.method.toLowerCase()}">${e.method}</span></td>
        <td class="p"><a href="${esc(link(e))}"><code>${esc(baseUrl + e.path)}</code></a><div class="s">${esc(e.summary)}</div></td>
        <td class="perm">${e.auth ? '🔒 ' : ''}${esc(e.permission)}</td>
      </tr>`).join('')}</tbody></table>`).join('');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aser console API</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; background: #f6f8fa; color: #0f172a; }
  header { background: #0b1f1d; color: #fff; padding: 28px 40px; }
  header h1 { margin: 0 0 6px; font-size: 24px; } header p { margin: 0; color: #94a3b8; } header a { color: #5eead4; }
  .btn { display: inline-block; margin-top: 14px; background: #0f766e; color: #fff !important; padding: 9px 16px; border-radius: 6px; font-weight: 600; }
  main { max-width: 1100px; margin: 0 auto; padding: 24px 40px 60px; }
  h2 { font-size: 16px; margin: 32px 0 10px; } .count { color: #64748b; font-weight: 400; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
  td { padding: 9px 14px; border-bottom: 1px solid #f1f5f9; font-size: 14px; vertical-align: middle; }
  tr:last-child td { border-bottom: 0; } tr:hover { background: #f0fdfa; }
  .m { width: 80px; } .perm { color: #475569; font-size: 13px; width: 300px; } .s { color: #64748b; font-size: 12.5px; margin-top: 2px; }
  code { font-family: ui-monospace, Menlo, monospace; font-size: 13px; } a { color: #0f766e; text-decoration: none; } a:hover code { text-decoration: underline; }
  .method { display: inline-block; min-width: 58px; text-align: center; padding: 3px 0; border-radius: 4px; font-size: 11px; font-weight: 700; color: #fff; }
  .get { background: #2563eb; } .post { background: #16a34a; } .patch { background: #d97706; } .put { background: #9333ea; } .delete { background: #dc2626; }
</style></head>
<body>
<header>
  <h1>Aser console API</h1>
  <p>${endpoints.length} endpoints · Currency ETB · <a href="/api">JSON list</a> · <a href="/api/schema">OpenAPI schema</a></p>
  <a class="btn" href="/api/schema/swagger-ui/">Open Swagger UI: try every endpoint →</a>
</header>
<main>
  <p>Click any URL to open it in Swagger UI, where you can send the request with <strong>Try it out</strong>. 🔒 = needs a Bearer token.</p>
  ${rows}
</main></body></html>`;
}
