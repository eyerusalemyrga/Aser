import * as orgs from '../services/platform/organizationService.js';
import * as contracts from '../services/platform/contractService.js';
import * as pay from '../services/platform/paymentService.js';
import { platformDashboard } from '../services/platform/dashboardService.js';
import { asyncHandler } from '../utils/errors.js';
import { handle, page, ok, ctxFrom } from './_respond.js';

export const platformCtrl = {
  dashboard: handle(() => platformDashboard()),
  organizations: {
    list: handle(async (req) => page(await orgs.listOrganizations(req.query))),
    get: handle((req) => orgs.getOrganization(req.params.id)),
    create: handle((req, ctx) => orgs.registerOrganization(ctx, req.body), 201),
    update: handle((req, ctx) => orgs.updateOrganization(ctx, req.params.id, req.body)),
    status: handle((req, ctx) => orgs.setOrganizationStatus(ctx, req.params.id, req.body)),
    resendAdminCode: handle((req, ctx) => orgs.resendAdministratorCode(ctx, req.params.id, req.params.userId))
  },
  contracts: {
    list: handle(async (req) => page(await contracts.listContracts(req.query))),
    get: handle((req) => contracts.getContract(req.params.id)),
    create: handle((req, ctx) => contracts.createContract(ctx, req.body), 201),
    update: handle((req, ctx) => contracts.updateContract(ctx, req.params.id, req.body)),
    suspend: handle((req, ctx) => contracts.changeStatus(ctx, req.params.id, 'suspend', req.body)),
    reactivate: handle((req, ctx) => contracts.changeStatus(ctx, req.params.id, 'reactivate', req.body)),
    cancel: handle((req, ctx) => contracts.changeStatus(ctx, req.params.id, 'cancel', req.body))
  },
  payments: {
    list: handle(async (req) => page(await pay.listPayments(req.query))),
    get: handle((req) => pay.getPayment(req.params.id)),
    record: asyncHandler(async (req, res) => {
      const r = await pay.recordPayment(ctxFrom(req), req.body, req.file, req.get('Idempotency-Key'));
      ok(res, r.payment, r.duplicate ? 200 : 201, { duplicate: r.duplicate, ...(r.summary ? { contract: r.summary } : {}), ...(r.activation ? { activation: r.activation } : {}) });
    }),
    reverse: handle((req, ctx) => pay.reversePayment(ctx, req.params.id, req.body), 201),
    evidenceLink: handle((req) => pay.evidenceLink(req.params.id))
  }
};
