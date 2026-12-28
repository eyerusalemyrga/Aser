import { Router } from 'express';
import { platformCtrl } from '../controllers/platform.controller.js';
import {
  registerOrganizationSchema, updateOrganizationSchema, organizationStatusSchema, createPlatformContractSchema, updatePlatformContractSchema,
  recordPlatformPaymentSchema, brandingSchema, reasonSchema, lifecycleSchema
} from '../validators/index.js';
import { moduleRouter, validate, doc, evidenceUpload } from './_helpers.js';
import { handle } from '../controllers/_respond.js';
import { updatePlatformBranding } from '../services/brandingService.js';

const organizations = moduleRouter();
organizations.get('/', doc('List client organizations', { query: ['status'] }), platformCtrl.organizations.list);
organizations.post('/', doc('Register a client and its first System Administrator'), validate(registerOrganizationSchema), platformCtrl.organizations.create);
organizations.get('/:id', doc('View a client'), platformCtrl.organizations.get);
organizations.patch('/:id', doc('Update a client'), validate(updateOrganizationSchema), platformCtrl.organizations.update);
organizations.patch('/:id/status', doc('Activate, suspend or close'), validate(organizationStatusSchema), platformCtrl.organizations.status);
organizations.post('/:id/administrators/:userId/resend-code', doc('Send a client administrator a new sign-in code'), platformCtrl.organizations.resendAdminCode);

const contracts = moduleRouter();
contracts.get('/', doc('List platform contracts', { query: ['organizationId', 'status'] }), platformCtrl.contracts.list);
contracts.post('/', doc('Create a platform contract'), validate(createPlatformContractSchema), platformCtrl.contracts.create);
contracts.get('/:id', doc('View a platform contract'), platformCtrl.contracts.get);
contracts.patch('/:id', doc('Update a platform contract'), validate(updatePlatformContractSchema), platformCtrl.contracts.update);
contracts.post('/:id/suspend', doc('Suspend'), validate(reasonSchema), platformCtrl.contracts.suspend);
contracts.post('/:id/reactivate', doc('Reactivate'), validate(lifecycleSchema), platformCtrl.contracts.reactivate);
contracts.post('/:id/cancel', doc('Cancel'), validate(reasonSchema), platformCtrl.contracts.cancel);

const payments = moduleRouter();
payments.get('/', doc('List client payments', { query: ['organizationId', 'contractId', 'kind', 'status'] }), platformCtrl.payments.list);
payments.post('/', doc('Record a client payment', { headers: ['Idempotency-Key'] }), evidenceUpload, validate(recordPlatformPaymentSchema), platformCtrl.payments.record);
payments.get('/:id', doc('View a client payment'), platformCtrl.payments.get);
payments.get('/:id/evidence', doc('Short-lived link to the evidence file'), platformCtrl.payments.evidenceLink);
payments.post('/:id/reverse', doc('Reverse a client payment'), validate(reasonSchema), platformCtrl.payments.reverse);

const branding = moduleRouter();
branding.patch('/', doc('Change the platform name and logo (null removes the logo)'), validate(brandingSchema), handle((req, ctx) => updatePlatformBranding(ctx, req.body)));

const dashboard = Router();
dashboard.get('/', doc('Owner dashboard'), platformCtrl.dashboard);

export const platformUrlpatterns = [
  ['/dashboard', dashboard],
  ['/organizations', organizations],
  ['/contracts', contracts],
  ['/payments', payments],
  ['/branding', branding]
];
