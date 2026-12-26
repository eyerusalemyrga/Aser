import { Organization, PlatformContract, PlatformPayment } from '../../models/index.js';
import { nextCode } from '../../models/Counter.js';
import { ApiError } from '../../utils/errors.js';
import { paginate } from '../../utils/pagination.js';
import { toDec128, D } from '../../utils/money.js';
import { startOfDay, addDays, isoDate } from '../../utils/dates.js';
import { contractPaymentSummary, syncMonth, nextMonth, addWholeMonths, wholeMonths } from './common.js';
import { reactivateIfPaid } from './organizationService.js';

const lifecycle = (ctx, action, effectiveDate, reason) => ({ action, effectiveDate: effectiveDate || new Date(), reason, performedBy: ctx.user?._id, recordedAt: new Date() });

function termFor(start, due) {
  if (startOfDay(due) <= startOfDay(start)) throw ApiError.badRequest(`The due date must be after ${isoDate(start)}`);
  return wholeMonths(startOfDay(start), startOfDay(due));
}

async function firstMonthAfterSwitch(contract, startDate, hasPayments) {
  if (!hasPayments) return startOfDay(startDate);
  if ((await contractPaymentSummary(contract)).paymentStatus !== 'PAID') return startOfDay();
  let next = nextMonth(startOfDay(startDate));
  while (next <= startOfDay()) next = nextMonth(next);
  return next;
}

const withSummary = async (c) => ({ ...c, ...await contractPaymentSummary(c) });

export async function listContracts(query) {
  const filter = {};
  ['organizationId', 'status'].forEach((k) => { if (query[k]) filter[k] = query[k]; });
  const page = await paginate(PlatformContract, filter, query, { populate: { path: 'organizationId', select: 'organizationCode name status' } });
  page.items = await Promise.all(page.items.map((c) => withSummary(c)));
  return page;
}

export async function getContract(id) {
  const c = await PlatformContract.findById(id).populate('organizationId', 'organizationCode name status').populate('lifecycleHistory.performedBy', 'fullName').lean();
  if (!c) throw ApiError.notFound('Contract not found');
  return withSummary(c);
}

export async function createContract(ctx, data) {
  const org = await Organization.findById(data.organizationId);
  if (!org) throw ApiError.badRequest('Organization does not exist');
  if (org.status === 'CLOSED') throw ApiError.conflict('The organization is closed');
  if (await PlatformContract.exists({ organizationId: org._id, status: 'ACTIVE' })) throw ApiError.conflict('This organization already has an active contract. Cancel it first');
  const start = startOfDay(data.startDate);
  const termMonths = data.endDate ? termFor(start, data.endDate) : 1;
  const contract = await PlatformContract.create({
    ...data,
    contractNumber: await nextCode('PCT', { yearly: true, width: 4 }),
    startDate: start,
    billingCycle: 'MONTHLY',
    billingStart: start,
    periodStart: start,
    termMonths,
    endDate: addWholeMonths(start, termMonths),
    paymentDueDate: addDays(start, 7), 
    contractAmount: toDec128(data.contractAmount),
    status: 'ACTIVE',
    createdBy: ctx.user._id
  });
  org.activeContractId = contract._id;
  await org.save();
  return contract;
}

export async function updateContract(ctx, id, data) {
  const c = await PlatformContract.findById(id);
  if (!c) throw ApiError.notFound('Contract not found');
  if (['CANCELLED', 'EXPIRED'].includes(c.status)) throw ApiError.conflict(`A ${c.status.toLowerCase()} contract cannot be changed`);
  const changed = Object.keys(data).filter((k) => k !== 'reason');
  const hasPayments = Boolean(await PlatformPayment.exists({ contractId: c._id }));
  const wasMonthly = c.billingCycle === 'MONTHLY';
  const monthly = wasMonthly || data.billingCycle === 'MONTHLY';
  if (data.contractAmount !== undefined && (wasMonthly || !monthly)) {
    const { totalPaid, paidThisMonth } = await contractPaymentSummary(c);
    const paid = wasMonthly ? paidThisMonth : totalPaid;
    if (D(data.contractAmount).lessThan(D(paid))) throw ApiError.badRequest(`The amount cannot be below what was already paid${wasMonthly ? ' for this month' : ''} (${paid})`);
  }
  if (data.contractAmount !== undefined) {
    data.contractAmount = toDec128(data.contractAmount);
  }
  ['startDate', 'endDate', 'paymentDueDate'].forEach((k) => { if (data[k]) data[k] = startOfDay(data[k]); });
  if (!monthly && data.startDate && !data.paymentDueDate) data.paymentDueDate = addDays(data.startDate, 7);
  if (monthly) {
    if (data.startDate && +data.startDate !== +startOfDay(c.startDate) && hasPayments) throw ApiError.conflict('The start date cannot change after a payment was recorded');
    delete data.paymentDueDate; 
    if (!wasMonthly) {
      c.termMonths = hasPayments && (await contractPaymentSummary(c)).paymentStatus === 'PAID' ? 0 : 1;
      c.billingStart = await firstMonthAfterSwitch(c, data.startDate || c.startDate, hasPayments);
    }
    else if (data.startDate && !hasPayments) c.billingStart = data.startDate;
  }
  Object.assign(c, data);
  if (monthly) {
    const m = await syncMonth(c);
    if (data.endDate && +data.endDate !== +c.endDate) {
      if (m.paidMonths && data.endDate < m.periodStart) throw ApiError.badRequest(`The client has already paid until ${isoDate(m.periodStart)}; the due date cannot be earlier`);
      c.termMonths = m.paidMonths + (m.paidMonths && +data.endDate === +m.periodStart ? 0 : termFor(m.periodStart, data.endDate));
      await syncMonth(c);
    }
  }
  c.lifecycleHistory.push(lifecycle(ctx, 'MODIFY', new Date(), data.reason || `Changed ${changed.join(', ')}`));
  await c.save();
  await reactivateIfPaid(c.organizationId); 
  return c;
}

const TRANSITIONS = { suspend: ['ACTIVE', 'SUSPENDED', 'SUSPEND'], reactivate: ['SUSPENDED', 'ACTIVE', 'REACTIVATE'], cancel: [null, 'CANCELLED', 'CANCEL'] };

export async function changeStatus(ctx, id, action, { reason, effectiveDate }) {
  const [from, to, lifecycleAction] = TRANSITIONS[action];
  if (action !== 'reactivate' && !reason?.trim()) throw ApiError.badRequest('A reason is required');
  const c = await PlatformContract.findById(id);
  if (!c) throw ApiError.notFound('Contract not found');
  if (from && c.status !== from) throw ApiError.conflict(`Only ${from.toLowerCase()} contracts can be ${action === 'suspend' ? 'suspended' : 'reactivated'}`);
  if (action === 'cancel' && !['ACTIVE', 'SUSPENDED'].includes(c.status)) throw ApiError.conflict(`Contract is already ${c.status.toLowerCase()}`);
  if (action === 'reactivate' && await PlatformContract.exists({ organizationId: c.organizationId, status: 'ACTIVE', _id: { $ne: c._id } })) throw ApiError.conflict('The organization already has another active contract');
  c.status = to;
  c.lifecycleHistory.push(lifecycle(ctx, lifecycleAction, effectiveDate ? startOfDay(effectiveDate) : new Date(), reason));
  await c.save();
  const org = await Organization.findById(c.organizationId);
  if (org) {
    if (to === 'ACTIVE') org.activeContractId = c._id;
    else if (String(org.activeContractId) === String(c._id) && to === 'CANCELLED') org.activeContractId = undefined;
    await org.save();
  }
  return c;
}
