import { Resolver } from 'node:dns/promises';
import { env } from '../config/env.js';
import { ApiError } from '../utils/errors.js';

const MISSING = new Set(['ENOTFOUND', 'ENODATA']);
const lookup = async (fn) => { try { return await fn(); } catch (e) { if (MISSING.has(e.code)) return []; throw e; } };

export async function domainTakesMail(domain, dns = new Resolver({ timeout: 2000, tries: 2 })) {
  try {
    const mx = await lookup(() => dns.resolveMx(domain));
    if (mx.length) return mx.some((r) => r.exchange && r.exchange !== '.'); 
    return (await lookup(() => dns.resolve4(domain))).length > 0 || (await lookup(() => dns.resolve6(domain))).length > 0;
  } catch { return null; }
}

const answers = new Map();
const DAY = 86400000;


export async function mailboxExists(email, { key = env.verimailKey, request = fetch } = {}) {
  if (!key) return { exists: null };
  const known = answers.get(email);
  if (known && known.until > Date.now()) return known.answer;
  try {
    const res = await request('https://api.verimail.io/v3/verify', {
      method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: new URLSearchParams({ email, timeout: '10000' }), signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) { 
      console.warn(`[email-check] verimail.io answered ${res.status}; mailboxes are not being checked`);
      return { exists: null };
    }
    const r = await res.json();
    const exists = r.suggested_action === 'reject' ? false : r.verdict === 'deliverable' ? true : null;
    const answer = { exists, suggestion: r.did_you_mean || '', disposable: !!r.flags?.disposable };
    if (answers.size > 1000) answers.clear();
    if (exists !== null) answers.set(email, { answer, until: Date.now() + DAY });
    return answer;
  } catch (e) {
    console.warn(`[email-check] verimail.io could not be reached (${e.name})`);
    return { exists: null };
  }
}

export async function assertRealEmail(email, current) {
  if (!email || email === current || env.nodeEnv === 'test') return;
  const domain = email.split('@')[1];
  if (await domainTakesMail(domain) === false) throw ApiError.badRequest(`Check the e-mail address: ${domain} does not exist or cannot receive e-mail`);
  const { exists, suggestion, disposable } = await mailboxExists(email);
  if (exists !== false) return;
  if (disposable) throw ApiError.badRequest(`${email} is a temporary address. Enter a permanent one`);
  throw ApiError.badRequest(`The e-mail address ${email} does not exist${suggestion ? `. Did you mean ${suggestion}?` : ''}`);
}
