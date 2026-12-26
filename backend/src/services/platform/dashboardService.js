import { Organization, PlatformContract, PlatformPayment, User } from '../../models/index.js';
import { runAsSystem } from '../../utils/tenant.js';
import { D, round2, sum } from '../../utils/money.js';
import { startOfDay } from '../../utils/dates.js';
import { contractPaymentSummary } from './common.js';

export async function platformDashboard() {
  const today = startOfDay();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  const out = {};

  const byStatus = await Organization.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
  out.clients = { total: byStatus.reduce((a, r) => a + r.n, 0), ...Object.fromEntries(['ACTIVE', 'PENDING', 'SUSPENDED', 'CLOSED'].map((s) => [s.toLowerCase(), byStatus.find((r) => r._id === s)?.n || 0])) };

  out.organizationUsers = await runAsSystem(() => User.countDocuments({ organizationId: { $ne: null } }));

  const contracts = await PlatformContract.find({ status: { $in: ['ACTIVE', 'SUSPENDED'] } }).populate('organizationId', 'organizationCode name').lean();
  const summaries = await Promise.all(contracts.map(async (c) => {
    const s = await contractPaymentSummary(c);
    return { c, s, toPay: s.nextPayment?.amount ?? s.outstanding }; 
  }));

  const net = async (match) => {
    const rows = await PlatformPayment.aggregate([{ $match: match }, { $group: { _id: '$kind', t: { $sum: '$amount' } } }]);
    return round2(D(rows.find((r) => r._id === 'PAYMENT')?.t).minus(D(rows.find((r) => r._id === 'REVERSAL')?.t))).toFixed(2);
  };
  out.payments = {
    collectedAllTime: await net({}),
    collectedThisMonth: await net({ paymentDate: { $gte: monthStart, $lt: monthEnd } }),
    expectedThisMonth: round2(sum(summaries.filter(({ c }) => c.paymentDueDate >= monthStart && c.paymentDueDate < monthEnd).map(({ toPay }) => toPay))).toFixed(2),
    overdueAmount: round2(sum(summaries.filter(({ s }) => s.paymentStatus === 'OVERDUE').map(({ s }) => s.outstanding))).toFixed(2)
  };
  out.futurePayments = summaries.filter(({ toPay }) => D(toPay).greaterThan(0))
    .sort((a, b) => a.c.paymentDueDate - b.c.paymentDueDate).slice(0, 10)
    .map(({ c, s, toPay }) => ({ organization: c.organizationId, contractNumber: c.contractNumber, dueDate: c.paymentDueDate, amount: toPay, paymentStatus: s.paymentStatus === 'PAID' ? 'UPCOMING' : s.paymentStatus }));
  out.awaitingPayment = await Organization.find({ status: 'PENDING' }).sort('createdAt').limit(10).select('organizationCode name email createdAt').lean();
  out.newestOrganizations = await Organization.find().sort('-createdAt').limit(5).select('organizationCode name status createdAt').lean();
  return out;
}
