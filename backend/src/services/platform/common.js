import { PlatformPayment } from '../../models/index.js';
import { ApiError } from '../../utils/errors.js';
import { D, round2, sum, toDec128 } from '../../utils/money.js';
import { startOfDay, addDays, isoDate } from '../../utils/dates.js';

const netPaid = (rows) => round2(sum(rows.filter((r) => r.kind === 'PAYMENT').map((r) => r.amount)).minus(sum(rows.filter((r) => r.kind === 'REVERSAL').map((r) => r.amount))));
const paymentRows = (contract, session) => PlatformPayment.find({ contractId: contract._id }).select('kind amount paymentDate periodStart periodAmount months').sort('createdAt').session(session || null).lean();

const perMonth = (rows) => rows.flatMap((r) => (r.months?.length ? r.months.map((m) => ({ ...r, months: undefined, periodStart: m.periodStart, amount: m.amount })) : [r]));

export const MONTH_DAYS = 30;
export const nextMonth = (start) => addDays(start, MONTH_DAYS);
export const MAX_MONTHS = 120; 

export const addWholeMonths = (start, n) => addDays(start, n * MONTH_DAYS);

export function wholeMonths(start, due) {
  const days = Math.round((due - start) / 86400000);
  if (days % MONTH_DAYS) throw ApiError.badRequest(`The due date must be whole months of ${MONTH_DAYS} days after ${isoDate(start)} (1 month is ${MONTH_DAYS} days, 2 months ${2 * MONTH_DAYS} days). This is ${days} days`);
  if (days / MONTH_DAYS > MAX_MONTHS) throw ApiError.badRequest(`The due date can be at most ${MAX_MONTHS} months ahead`);
  return days / MONTH_DAYS;
}


export function currentMonth(contract, payments) {
  const rows = perMonth(payments);
  const price = D(contract.contractAmount);
  const billingStart = startOfDay(contract.billingStart || contract.startDate);
  const known = [...new Set(rows.filter((r) => r.periodStart).map((r) => +r.periodStart))].sort((a, b) => a - b);
  let start = billingStart;
  const term = contract.termMonths ?? 1;
  const termEnd = addWholeMonths(billingStart, term);
  for (let paidMonths = 0; ; paidMonths += 1) {
    const mine = rows.filter((r) => r.periodStart && +r.periodStart === +start);
    const paid = netPaid(mine);
    const made = mine.filter((r) => r.kind === 'PAYMENT');
    const priceThen = made.length ? D(made[made.length - 1].periodAmount ?? price) : price;
    const settled = paid.greaterThan(0) && (paid.greaterThanOrEqualTo(price) || paid.greaterThanOrEqualTo(priceThen));
    if (!settled) {
      const owed = Math.max(0, term - paidMonths); 
      return { periodStart: start, paid, owed, payBy: paidMonths === 0 && term > 0 ? addDays(start, 7) : start, endDate: addWholeMonths(start, owed), paidMonths };
    }
    const paidOn = startOfDay(new Date(Math.max(...made.map((r) => +r.paymentDate))));
    let next = nextMonth(start);
    const later = known.find((t) => t > +start);
    if (later) next = new Date(later);
    else if (paidOn > next && paidOn > termEnd) next = nextMonth(paidOn);
    start = next;
  }
}

export async function allocateMonths(contract, amount, paymentDate, session) {
  const rows = await paymentRows(contract, session);
  const price = D(contract.contractAmount);
  if (!price.greaterThan(0)) throw ApiError.badRequest('Set the amount per month on the contract first');
  const months = [];
  let left = D(amount);
  while (left.greaterThan(0)) {
    if (months.length >= MAX_MONTHS) throw ApiError.badRequest(`The amount covers more than ${MAX_MONTHS} months. Check it`);
    const m = currentMonth(contract, rows);
    const due = round2(price.minus(m.paid));
    const take = left.lessThan(due) ? left : due;
    months.push({ periodStart: m.periodStart, amount: toDec128(take) });
    rows.push({ kind: 'PAYMENT', amount: take, periodAmount: price, periodStart: m.periodStart, paymentDate: new Date(paymentDate) });
    left = round2(left.minus(take));
  }
  return months;
}

export async function syncMonth(contract, session) {
  if (contract.billingCycle !== 'MONTHLY') return null;
  const m = currentMonth(contract, await paymentRows(contract, session));
  contract.periodStart = m.periodStart;
  contract.paymentDueDate = m.payBy;
  contract.endDate = m.endDate;
  return m;
}

function monthlySummary(contract, rows, now) {
  const m = currentMonth(contract, rows);
  const price = D(contract.contractAmount);
  const months = Math.max(1, m.owed);
  const left = round2(price.times(months).minus(m.paid)); 
  const ended = ['CANCELLED', 'EXPIRED'].includes(contract.status);
  const cancelled = ended && [...(contract.lifecycleHistory || [])].reverse().find((h) => h.action === 'CANCEL');
  const until = startOfDay(cancelled ? Math.min(+new Date(cancelled.effectiveDate), +now) : now);
  const started = m.owed > 0 || m.periodStart <= until;
  let paymentStatus = !started ? 'PAID' : m.paid.isZero() && (!m.paidMonths || !m.owed) ? 'UNPAID' : 'PARTIALLY_PAID';
  if (started && !ended && left.greaterThan(0) && m.payBy < startOfDay(now)) paymentStatus = 'OVERDUE';
  return {
    totalPaid: netPaid(rows).toFixed(2),
    outstanding: (started ? left : D(0)).toFixed(2),
    paymentStatus,
    paidThisMonth: m.paid.toFixed(2),
    nextPayment: ended ? null : { amount: left.toFixed(2), months, owed: m.owed, periodStart: m.periodStart, dueDate: m.payBy }
  };
}

export async function contractPaymentSummary(contract, now = new Date()) {
  if (!contract) return null;
  const rows = await paymentRows(contract);
  if (contract.billingCycle === 'MONTHLY') return monthlySummary(contract, rows, now);
  const paid = netPaid(rows);
  const outstanding = round2(D(contract.contractAmount).minus(paid));
  let paymentStatus = paid.isZero() ? 'UNPAID' : outstanding.greaterThan(0) ? 'PARTIALLY_PAID' : 'PAID';
  if (outstanding.greaterThan(0) && contract.paymentDueDate < startOfDay(now) && contract.status !== 'CANCELLED') paymentStatus = 'OVERDUE';
  return { totalPaid: paid.toFixed(2), outstanding: (outstanding.lessThan(0) ? D(0) : outstanding).toFixed(2), paymentStatus };
}
