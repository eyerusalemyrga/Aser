import { PlatformPayment, PlatformContract, Organization } from '../../models/index.js';
import { nextCode } from '../../models/Counter.js';
import { ApiError } from '../../utils/errors.js';
import { paginate, searchRegex } from '../../utils/pagination.js';
import { withTransaction } from '../../utils/transaction.js';
import { D, toDec128, round2 } from '../../utils/money.js';
import { isoDate } from '../../utils/dates.js';
import { storeEvidence, signEvidenceLink } from '../evidenceService.js';
import { contractPaymentSummary, syncMonth, allocateMonths } from './common.js';
import { activatePaidOrganization, reactivateIfPaid } from './organizationService.js';

const POPULATE = [{ path: 'organizationId', select: 'organizationCode name' }, { path: 'contractId', select: 'contractNumber contractAmount' }, { path: 'recordedBy', select: 'fullName' }, { path: 'reversesPaymentId', select: 'paymentReference' }];

export async function listPayments(query) {
  const filter = {};
  ['organizationId', 'contractId', 'kind', 'status'].forEach((k) => { if (query[k]) filter[k] = query[k]; });
  if (query.search) filter.$or = [{ paymentReference: searchRegex(query.search) }, { transactionReference: searchRegex(query.search) }];
  return paginate(PlatformPayment, filter, query, { populate: POPULATE });
}

export async function evidenceLink(id) {
  const p = await PlatformPayment.findById(id).select('+evidence.storageKey').lean();
  if (!p) throw ApiError.notFound('Payment not found');
  if (!p.evidence?.storageKey) throw ApiError.notFound('No evidence uploaded for this payment');
  return signEvidenceLink(p.evidence.storageKey, p.evidence.fileName, p.evidence.fileType);
}

export async function getPayment(id) {
  const p = await PlatformPayment.findById(id).populate(POPULATE).lean();
  if (!p) throw ApiError.notFound('Payment not found');
  return p;
}

export async function recordPayment(ctx, data, file, idempotencyKey) {
  if (!idempotencyKey) throw ApiError.badRequest('The Idempotency-Key header is required');
  const existing = await PlatformPayment.findOne({ recordedBy: ctx.user._id, idempotencyKey }).lean();
  if (existing) return { payment: existing, duplicate: true };
  const amount = round2(data.amount);
  if (amount.lessThanOrEqualTo(0)) throw ApiError.badRequest('Amount must be greater than zero');
  if (new Date(data.paymentDate) > new Date()) throw ApiError.badRequest('Payment date cannot be in the future');
  if (data.paymentMethod === 'MOBILE_MONEY') {
    if (!data.transactionReference?.trim()) throw ApiError.badRequest('A mobile money payment needs its transaction reference');
    if (!file) throw ApiError.badRequest('A mobile money payment needs its evidence (receipt or screenshot)');
  }
  if (data.transactionReference && await PlatformPayment.exists({ transactionReference: data.transactionReference, kind: 'PAYMENT' })) {
    throw ApiError.conflict('This transaction reference was already recorded; this looks like a duplicate');
  }
  const evidence = await storeEvidence(file, ctx);
  let result;
  try {
    result = await withTransaction(async (session) => {
      const contract = await PlatformContract.findById(data.contractId).session(session);
      if (!contract) throw ApiError.badRequest('Contract does not exist');
      if (contract.status === 'CANCELLED') throw ApiError.conflict('Cannot record a payment on a cancelled contract');
      const { outstanding } = await contractPaymentSummary(contract);
      const monthly = contract.billingCycle === 'MONTHLY';
      if (!monthly && amount.greaterThan(D(outstanding))) throw ApiError.badRequest(`Amount exceeds the outstanding ETB ${outstanding}`);
      const months = monthly ? await allocateMonths(contract, amount, data.paymentDate, session) : undefined;
      const [payment] = await PlatformPayment.create([{
        paymentReference: await nextCode('PPAY', { session, yearly: true }),
        organizationId: contract.organizationId, contractId: contract._id, kind: 'PAYMENT', amount: toDec128(amount),
        paymentDate: new Date(data.paymentDate), paymentMethod: data.paymentMethod, transactionReference: data.transactionReference || undefined,
        ...(monthly ? { periodStart: months[0].periodStart, periodAmount: contract.contractAmount, months } : {}),
        evidence, status: 'RECORDED', recordedBy: ctx.user._id, idempotencyKey
      }], { session });
      contract.increment();
      const dueBefore = contract.endDate;
      await syncMonth(contract, session); 
      if (contract.billingCycle === 'MONTHLY' && contract.endDate > dueBefore) {
        contract.lifecycleHistory.push({ action: 'RENEW', effectiveDate: new Date(), reason: `Extended from ${isoDate(dueBefore)} to ${isoDate(contract.endDate)} by payment ${payment.paymentReference}`, performedBy: ctx.user._id, recordedAt: new Date() });
      }
      await contract.save({ session });
      return { payment, contract };
    });
  } catch (err) {
    if (err?.code === 11000 && err.keyPattern?.idempotencyKey) {
      const first = await PlatformPayment.findOne({ recordedBy: ctx.user._id, idempotencyKey }).lean();
      if (first) return { payment: first, duplicate: true };
    }
    throw err;
  }
  const org = await Organization.findById(result.contract.organizationId);
  let activation;
  if (org?.status === 'PENDING') activation = { invitations: await activatePaidOrganization(ctx, org) };
  else if (org && await reactivateIfPaid(org._id)) activation = { reactivated: true, invitations: [] };
  return { payment: result.payment, summary: await contractPaymentSummary(result.contract), activation, duplicate: false };
}

export async function reversePayment(ctx, id, { reason }) {
  if (!reason?.trim()) throw ApiError.badRequest('A reason is required to reverse a payment');
  return withTransaction(async (session) => {
    const original = await PlatformPayment.findById(id).session(session);
    if (!original) throw ApiError.notFound('Payment not found');
    if (original.kind !== 'PAYMENT') throw ApiError.badRequest('A reversal cannot itself be reversed');
    const claimed = await PlatformPayment.findOneAndUpdate({ _id: original._id, status: 'RECORDED' }, { $set: { status: 'REVERSED' } }, { new: true, session });
    if (!claimed) throw ApiError.conflict('This payment has already been reversed');
    const [reversal] = await PlatformPayment.create([{
      paymentReference: await nextCode('PREV', { session, yearly: true }),
      organizationId: original.organizationId, contractId: original.contractId, kind: 'REVERSAL', reversesPaymentId: original._id,
      periodStart: original.periodStart, periodAmount: original.periodAmount, months: original.months?.length ? original.months : undefined,
      amount: original.amount, paymentDate: new Date(), paymentMethod: original.paymentMethod, reason, status: 'RECORDED', recordedBy: ctx.user._id
    }], { session });
    const contract = await PlatformContract.findById(original.contractId).session(session);
    if (contract?.billingCycle === 'MONTHLY') {
      contract.increment();
      const dueBefore = contract.endDate;
      await syncMonth(contract, session); 
      if (contract.endDate < dueBefore) {
        contract.lifecycleHistory.push({ action: 'MODIFY', effectiveDate: new Date(), reason: `Due date back from ${isoDate(dueBefore)} to ${isoDate(contract.endDate)}: payment ${original.paymentReference} was reversed`, performedBy: ctx.user._id, recordedAt: new Date() });
      }
      await contract.save({ session });
    }
    return { original: claimed, reversal };
  });
}
