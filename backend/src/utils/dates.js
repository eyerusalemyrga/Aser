export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
