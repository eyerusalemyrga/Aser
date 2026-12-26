import { Organization, PlatformContract, PlatformPayment, User, Role } from '../../models/index.js';
import { nextCode } from '../../models/Counter.js';
import { ApiError } from '../../utils/errors.js';
import { paginate, searchRegex } from '../../utils/pagination.js';
import { runAsOrganization, runAsSystem } from '../../utils/tenant.js';
import { ORG_SUPER_ROLE } from '../../constants/permissions.js';
import { assertRealEmail } from '../emailCheck.js';
import { seedClientRoles, createClientAdministrator, sendAdministratorCode } from '../clientAdminService.js';
import { revokeAllSessions } from '../authService.js';
import { contractPaymentSummary } from './common.js';
import { env } from '../../config/env.js';
import { addDays, startOfDay, isoDate } from '../../utils/dates.js';
import { sendMail } from '../mailService.js';

async function clientRow(org) {
  const contract = org.activeContractId ? await PlatformContract.findById(org.activeContractId).lean()
    : await PlatformContract.findOne({ organizationId: org._id }).sort('-startDate').lean();
  const pay = await contractPaymentSummary(contract);
  const userCount = await runAsSystem(() => User.countDocuments({ organizationId: org._id }));
  return {
    ...org,
    userCount,
    contract: contract ? { _id: contract._id, contractNumber: contract.contractNumber, startDate: contract.startDate, endDate: contract.endDate, status: contract.status, billingCycle: contract.billingCycle || 'ONE_TIME', paymentDueDate: contract.paymentDueDate } : null,
    contractAmount: contract?.contractAmount,
    ...(pay || {})
  };
}

export async function listOrganizations(query) {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const rx = searchRegex(query.search);
    filter.$or = [{ name: rx }, { organizationCode: rx }, { email: rx }, { ownerFirstName: rx }, { ownerLastName: rx }, { phone: rx }];
  }
  const page = await paginate(Organization, filter, query, { populate: { path: 'registeredBy', select: 'fullName' } });
  page.items = await Promise.all(page.items.map((o) => clientRow(o)));
  return page;
}

export async function getOrganization(id) {
  const org = await Organization.findById(id).populate('registeredBy', 'fullName').lean();
  if (!org) throw ApiError.notFound('Organization not found');
  const row = await clientRow(org);
  const contracts = await PlatformContract.find({ organizationId: org._id }).sort('-startDate').lean();
  row.contracts = await Promise.all(contracts.map(async (c) => ({ ...c, ...await contractPaymentSummary(c) })));
  row.administrators = await runAsOrganization(org._id, async () => {
    const role = await Role.findOne({ code: ORG_SUPER_ROLE }).select('_id').lean();
    return User.find({ roleId: role?._id }).select('firstName lastName fullName email phone accountStatus lastLoginAt').lean();
  });
  return row;
}


export async function registerOrganization(ctx, data) {
  await assertRealEmail(data.email);
  await assertRealEmail(data.admin?.email);
  const { admin, ...fields } = data;
  const org = await Organization.create({ ...fields, organizationCode: await nextCode('ORG', { width: 4 }), status: 'PENDING', registeredBy: ctx.user._id });
  await seedClientRoles(org._id);
  const firstAdmin = admin || { firstName: fields.ownerFirstName, lastName: fields.ownerLastName, email: fields.email, phone: fields.phone };
  let invitation;
  try {
    invitation = await runAsOrganization(org._id, () => createClientAdministrator(ctx, firstAdmin));
  } catch (err) {
    await Organization.deleteOne({ _id: org._id });
    await runAsOrganization(org._id, () => Role.deleteMany({}));
    throw err;
  }
  return { organization: org, invitation };
}

export async function updateOrganization(ctx, id, data) {
  const org = await Organization.findById(id);
  if (!org) throw ApiError.notFound('Organization not found');
  await assertRealEmail(data.email, org.email);
  Object.assign(org, data);
  await org.save();
  return org;
}

const STATUS_FLOW = { PENDING: ['ACTIVE', 'SUSPENDED', 'CLOSED'], ACTIVE: ['SUSPENDED', 'CLOSED'], SUSPENDED: ['ACTIVE', 'CLOSED'], CLOSED: ['ACTIVE'] };

export async function hasRecordedPayment(organizationId) {
  return Boolean(await PlatformPayment.exists({ organizationId, kind: 'PAYMENT', status: 'RECORDED' }));
}

async function inviteWaitingAdministrators(ctx, org) {
  return runAsOrganization(org._id, async () => {
    const role = await Role.findOne({ code: ORG_SUPER_ROLE }).select('_id').lean();
    const waiting = await User.find({ roleId: role?._id, accountStatus: 'INVITED' }).select('_id').lean();
    const out = [];
    for (const u of waiting) out.push(await sendAdministratorCode(ctx, u._id));
    return out;
  });
}


export async function activatePaidOrganization(ctx, org) {
  org.status = 'ACTIVE';
  await org.save();
  return inviteWaitingAdministrators(ctx, org);
}

export async function setOrganizationStatus(ctx, id, { status, reason }) {
  const org = await Organization.findById(id);
  if (!org) throw ApiError.notFound('Organization not found');
  if (org.status === status) return org;
  if (!STATUS_FLOW[org.status]?.includes(status)) throw ApiError.badRequest(`An organization cannot go from ${org.status} to ${status}`);
  if (['SUSPENDED', 'CLOSED'].includes(status) && !reason?.trim()) throw ApiError.badRequest('A reason is required');
  if (org.status === 'PENDING' && status === 'ACTIVE') {
    if (!(await hasRecordedPayment(org._id))) throw ApiError.conflict('Record the client’s first payment before activating it');
    const invitations = await activatePaidOrganization(ctx, org);
    return Object.assign(org.toObject(), { invitations });
  }
  org.status = status;
  org.suspendedForNonPayment = false;
  org.statusReason = reason || undefined;
  await org.save();
  if (['SUSPENDED', 'CLOSED'].includes(status)) {
    const users = await runAsSystem(() => User.find({ organizationId: org._id }).select('_id').lean());
    for (const u of users) await revokeAllSessions(u._id);
  }
  return org;
}

async function administratorEmails(orgId) {
  return runAsOrganization(orgId, async () => {
    const role = await Role.findOne({ code: ORG_SUPER_ROLE }).select('_id').lean();
    return (await User.find({ roleId: role?._id, accountStatus: 'ACTIVATED' }).select('email').lean()).map((u) => u.email);
  });
}


export async function enforcePaymentSuspensions(asOf = new Date()) {
  const cutoff = addDays(startOfDay(asOf), -env.suspendAfterOverdueDays);
  const late = await PlatformContract.find({ status: 'ACTIVE', paymentDueDate: { $lt: cutoff } }).lean();
  const suspended = [];
  for (const c of late) {
    const s = await contractPaymentSummary(c, asOf);
    if (s.paymentStatus !== 'OVERDUE') continue;
    const org = await Organization.findOne({ _id: c.organizationId, status: 'ACTIVE' });
    if (!org) continue;
    const reason = `Payment of ETB ${s.outstanding} was due ${isoDate(c.paymentDueDate)} (contract ${c.contractNumber})`;
    org.status = 'SUSPENDED'; org.suspendedForNonPayment = true; org.statusReason = reason;
    await org.save();
    const users = await runAsSystem(() => User.find({ organizationId: org._id }).select('_id').lean());
    for (const u of users) await revokeAllSessions(u._id);
    for (const to of await administratorEmails(org._id)) {
      await sendMail({ to, subject: `${env.platformName}: access to ${org.name} is suspended`, text: `Access to ${org.name} on ${env.platformName} is suspended because the payment of ETB ${s.outstanding} due ${isoDate(c.paymentDueDate)} has not been received.\n\nAccess returns as soon as the payment is recorded. Please contact ${env.platformName}.` });
    }
    suspended.push(org.organizationCode);
  }
  return suspended;
}

export async function reactivateIfPaid(organizationId) {
  const org = await Organization.findById(organizationId);
  if (!org || org.status !== 'SUSPENDED' || !org.suspendedForNonPayment) return false;
  const contracts = await PlatformContract.find({ organizationId, status: 'ACTIVE' }).lean();
  for (const c of contracts) {
    const s = await contractPaymentSummary(c);
    if (s.paymentStatus === 'OVERDUE' && c.paymentDueDate < addDays(startOfDay(), -env.suspendAfterOverdueDays)) return false;
  }
  org.status = 'ACTIVE'; org.suspendedForNonPayment = false; org.statusReason = undefined;
  await org.save();
  return true;
}

export async function resendAdministratorCode(ctx, id, userId) {
  const org = await Organization.findById(id).select('_id name status').lean();
  if (!org) throw ApiError.notFound('Organization not found');
  if (org.status === 'PENDING') throw ApiError.conflict('The sign-in code is sent when the first payment is recorded');
  return runAsOrganization(org._id, async () => {
    const role = await Role.findOne({ code: ORG_SUPER_ROLE }).select('_id').lean();
    if (!(await User.exists({ _id: userId, roleId: role?._id }))) throw ApiError.notFound('Administrator not found');
    return sendAdministratorCode(ctx, userId);
  });
}
