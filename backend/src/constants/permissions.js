export const PERMISSIONS = {
  'users.view': 'View employee accounts',
  'users.manage': 'Invite and update employees, resend codes, reset passwords, change status',
  'roles.view': 'View roles and permissions',
  'roles.manage': 'Create, update, deactivate and delete roles',
  'potentialCustomers.view': 'View potential customers',
  'potentialCustomers.create': 'Register potential customers',
  'potentialCustomers.update': 'Update potential customers',
  'customers.view': 'View registered customers',
  'customers.create': 'Register customers',
  'customers.update': 'Update customers and their status',
  'services.view': 'View the service catalogue',
  'services.manage': 'Manage services and standard charges',
  'contracts.view': 'View contracts',
  'contracts.manage': 'Create and modify contracts and contracted services',
  'contracts.lifecycle': 'Suspend, reactivate, cancel and renew contracts',
  'funds.view': 'View funds and utilization',
  'funds.manage': 'Create and update funds and assignments',
  'billing.view': 'View the charges on contracts',
  'billing.run': 'Add due charges to contracts now instead of waiting for the nightly run',
  'payments.view': 'View payments',
  'payments.record': 'Record customer payments and upload evidence',
  'payments.reverse': 'Reverse a recorded payment',
  'financeTransactions.view': 'View other income, sponsorships, expenses and transfers',
  'financeTransactions.manage': 'Record, void and transfer finance transactions',
  'reports.view': 'Run and export reports',
  'settings.view': 'View system settings',
  'settings.manage': 'Update system settings',
  'audit.view': 'View audit records'
};
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS);
const viewOnly = ALL_PERMISSIONS.filter((p) => p.endsWith('.view'));
const businessView = viewOnly.filter((p) => !['users.view', 'roles.view', 'audit.view'].includes(p));

export const DEFAULT_ROLES = [
  {
    code: 'SYSTEM_ADMINISTRATOR',
    name: 'System Administrator',
    description: 'Full access including users, roles, settings and audit records. Always has every permission',
    permissions: ALL_PERMISSIONS
  },
  {
    code: 'COMPANY_MANAGER',
    name: 'Company Manager',
    description: 'Owns customers, the service catalogue, contracts and funding',
    permissions: [
      ...businessView,
      'potentialCustomers.create', 'potentialCustomers.update', 'customers.create', 'customers.update',
      'services.manage', 'contracts.manage', 'contracts.lifecycle', 'funds.manage'
    ]
  },
  {
    code: 'FINANCE_OFFICER',
    name: 'Finance Officer',
    description: 'Records and reverses payments on contracts, and manages finance transactions',
    permissions: [
      ...businessView,
      'billing.run', 'payments.record', 'payments.reverse', 'financeTransactions.manage'
    ]
  },
  {
    code: 'MANAGEMENT',
    name: 'Management',
    description: 'View and export only',
    permissions: businessView
  }
];
export const ORG_SUPER_ROLE = 'SYSTEM_ADMINISTRATOR';
