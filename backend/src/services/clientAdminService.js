import { User, Role, Organization } from '../models/index.js';
import { nextRoleNumber } from '../models/Role.js';
import { ALL_PERMISSIONS, DEFAULT_ROLES, ORG_SUPER_ROLE } from '../constants/permissions.js';
import { ApiError } from '../utils/errors.js';
import { currentOrganizationId, runAsOrganization, runAsSystem } from '../utils/tenant.js';
import { assertRealEmail } from './emailCheck.js';
import { issueSignInCode } from './signInCodeService.js';

const PUBLIC_FIELDS = 'userCode firstName lastName fullName email phone roleId accountStatus mustChangePassword lastLoginAt createdAt updatedAt organizationId';
const publicUser = (id) => User.findById(id).select(PUBLIC_FIELDS).lean();

export async function seedClientRoles(organizationId) {
  return runAsOrganization(organizationId, async () => {
    for (const r of DEFAULT_ROLES) {
      await Role.updateOne({ code: r.code }, { $setOnInsert: { ...r, scope: 'ORGANIZATION', isSystem: true, status: 'ACTIVE' } }, { upsert: true });
    }
    await Role.updateOne({ code: ORG_SUPER_ROLE }, { $set: { permissions: ALL_PERMISSIONS, isSystem: true, status: 'ACTIVE' } });
    for (const r of await Role.find({ roleNumber: { $exists: false } }).sort('createdAt _id').select('_id').lean()) {
      await Role.updateOne({ _id: r._id, roleNumber: { $exists: false } }, { $set: { roleNumber: await nextRoleNumber(organizationId) } });
    }
  });
}

export async function createClientAdministrator(ctx, data) {
  const role = await Role.findOne({ code: ORG_SUPER_ROLE });
  const taken = await runAsSystem(() => User.exists({ email: data.email.toLowerCase(), organizationId: { $ne: null } }));
  if (taken) throw ApiError.conflict('Email is already registered');
  await assertRealEmail(data.email);
  const user = await User.create({
    firstName: data.firstName, lastName: data.lastName, email: data.email, phone: data.phone, roleId: role._id,
    accountStatus: 'INVITED', mustChangePassword: true, createdBy: ctx.user?._id
  });
  return { user: await publicUser(user._id), codeDeferred: true };
}

export async function sendAdministratorCode(ctx, id) {
  const user = await User.findById(id);
  if (!user) throw ApiError.notFound('Administrator not found');
  if (user.accountStatus === 'DEACTIVATED') throw ApiError.conflict('This account is deactivated');
  const org = await runAsSystem(() => Organization.findById(currentOrganizationId()).select('name').lean());
  const delivery = await issueSignInCode(ctx, user, { purpose: user.accountStatus === 'INVITED' ? 'INVITE' : 'RESET', organizationName: org?.name });
  return { user: await publicUser(user._id), ...delivery };
}
