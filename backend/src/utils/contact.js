export const PHONE_RE = /^\+251[79]\d{8}$/;
export const PHONE_MESSAGE = 'Phone must be +251 followed by 9 digits starting with 9 or 7';

export function normalizePhone(value) {
  const raw = String(value ?? '').trim();
  const m = raw.replace(/[\s()-]/g, '').match(/^(?:\+?251|0)?([79]\d{8})$/);
  return m ? `+251${m[1]}` : raw;
}
