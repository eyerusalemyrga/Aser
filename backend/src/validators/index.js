import { z } from 'zod';
import { ORGANIZATION_STATUS } from '../constants/enums.js';
import { normalizePhone, PHONE_RE, PHONE_MESSAGE } from '../utils/contact.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const str = (max = 200) => z.string().trim().max(max);
const optStr = (max = 200) => str(max).optional().or(z.literal('').transform(() => undefined));
const email = z.string().trim().toLowerCase().email().max(200);
const phone = z.string({ required_error: PHONE_MESSAGE }).max(40).transform(normalizePhone).refine((v) => PHONE_RE.test(v), PHONE_MESSAGE);
const money = z.union([z.string(), z.number()]).transform(String).refine((v) => /^\d+(\.\d{1,2})?$/.test(v.trim()), 'Amount must be a non-negative number with at most 2 decimals');
const date = z.coerce.date({ invalid_type_error: 'Invalid date' });

const personName = str(80).min(1);
export const loginSchema = z.object({ email, password: z.string().min(1).max(200) }).strict();
export const forgotPasswordSchema = z.object({ email }).strict();
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(10).max(200) }).strict();
const image = z.string().max(400_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'The logo must be a JPEG, PNG or WebP image');
export const brandingSchema = z.object({ name: str(200).min(2).optional(), logo: image.nullable().optional() }).strict();
export const activateSchema = z.object({ email, code: z.string().trim().min(6).max(20), newPassword: z.string().min(10).max(200) }).strict();

export const lifecycleSchema = z.object({ effectiveDate: date.optional(), reason: optStr(1000) }).strict();
export const reasonSchema = z.object({ reason: str(1000).min(3) }).strict();

export const registerOrganizationSchema = z.object({
  name: str(200).min(2), ownerFirstName: personName, ownerLastName: personName, phone, email, address: str(300).min(2), remarks: optStr(2000),
  admin: z.object({ firstName: personName, lastName: personName, email, phone }).strict().optional()
}).strict();
export const updateOrganizationSchema = z.object({
  name: str(200).min(2), ownerFirstName: personName, ownerLastName: personName, phone, email, address: str(300).min(2), remarks: optStr(2000)
}).partial().strict();
export const organizationStatusSchema = z.object({ status: z.enum(ORGANIZATION_STATUS), reason: optStr(1000) }).strict();
export const createPlatformContractSchema = z.object({
  organizationId: objectId, planName: optStr(100), startDate: date, endDate: date.optional(), contractAmount: money, remarks: optStr(2000)
}).strict();
export const updatePlatformContractSchema = z.object({
  billingCycle: z.literal('MONTHLY').optional(), 
  planName: optStr(100), startDate: date.optional(), endDate: date.optional(), contractAmount: money.optional(), paymentDueDate: date.optional(), remarks: optStr(2000), reason: optStr(500)
}).strict();
export const recordPlatformPaymentSchema = z.object({
  contractId: objectId, amount: money, paymentDate: date, paymentMethod: optStr(50), transactionReference: optStr(100)
}).strict();
