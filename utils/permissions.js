// Role-based access for company staff. Admins always have every permission;
// staff get the permissions of their role (editable by admins in the dashboard).

// fixed: true = reserved for admins and the Project Manager role (cannot be given to other roles)
const PERMISSIONS = [
  { key: 'overview.view',   group: 'Dashboard', label: 'View overview & analytics', fixed: true },
  { key: 'orders.view',     group: 'Orders & trials', label: 'View orders and trials', fixed: true },
  { key: 'orders.manage',   group: 'Orders & trials', label: 'Start trials, activate, cancel, approve plan changes', fixed: true },
  { key: 'users.view',      group: 'Customers', label: 'View customer accounts', fixed: true },
  { key: 'users.manage',    group: 'Customers', label: 'Activate, deactivate and delete customers', fixed: true },
  { key: 'packages.view',   group: 'Projects', label: 'View assigned projects' },
  { key: 'projects.client', group: 'Projects', label: 'See project price and client details', fixed: true },
  { key: 'packages.manage', group: 'Projects', label: 'Create projects, set progress directly and hold status', fixed: true },
  { key: 'members.manage',  group: 'Projects', label: 'Manage the project team and view the activity log', fixed: true },
  { key: 'progress.submit', group: 'Progress updates', label: 'Submit progress updates (with files)' },
  { key: 'progress.verify', group: 'Progress updates', label: 'Verify submitted progress (supervisor check)' },
  { key: 'progress.approve', group: 'Progress updates', label: 'Approve verified progress and publish it to the client', fixed: true },
  { key: 'invoices.view',   group: 'Invoices & payments', label: 'View invoices and payment status', fixed: true },
  { key: 'invoices.manage', group: 'Invoices & payments', label: 'Add invoices and confirm payments', fixed: true },
  { key: 'agreements.view', group: 'Agreements', label: 'View agreements and signatures', fixed: true },
  { key: 'agreements.manage', group: 'Agreements', label: 'Upload agreements for customers to sign', fixed: true },
  { key: 'messages.view',   group: 'Customer messages', label: 'Read customer conversations', fixed: true },
  { key: 'messages.reply',  group: 'Customer messages', label: 'Reply to customers', fixed: true },
];
const KEYS = PERMISSIONS.map((p) => p.key);

// Confidential and approval permissions are reserved for admins and the Project Manager role.
// They cannot be given to any other role, built-in or custom (enforced on save and on every check).
const FIXED_ROLE = 'project-manager';
const FIXED_KEYS = PERMISSIONS.filter((p) => p.fixed).map((p) => p.key);
const allowedFor = (roleKey, perms) => (roleKey === FIXED_ROLE ? perms : perms.filter((p) => !FIXED_KEYS.includes(p)));

const DEFAULT_ROLES = [
  {
    key: 'project-manager', name: 'Project Manager', color: '#0a84ff',
    description: 'Owns customer projects end to end: clients, orders, progress approval, invoices and agreements.',
    permissions: ['overview.view', 'orders.view', 'orders.manage', 'users.view', 'packages.view', 'projects.client', 'packages.manage', 'members.manage',
      'progress.submit', 'progress.verify', 'progress.approve', 'invoices.view', 'invoices.manage', 'agreements.view', 'agreements.manage', 'messages.view', 'messages.reply'],
  },
  {
    key: 'supervisor', name: 'Supervisor', color: '#ff9f0a',
    description: 'Checks and verifies the progress developers submit before the project manager approves it.',
    permissions: ['packages.view', 'progress.verify'],
  },
  {
    key: 'developer', name: 'Developer', color: '#30d158',
    description: 'Builds the project and submits progress updates with files.',
    permissions: ['packages.view', 'progress.submit'],
  },
  {
    key: 'designer', name: 'Designer', color: '#bf5af2',
    description: 'Works on design deliverables and submits progress updates with files.',
    permissions: ['packages.view', 'progress.submit'],
  },
];

// Keep permissions consistent: "manage"/"reply" needs its "view", and invoices/agreements live inside packages.
const clean = (list) => {
  const set = new Set((list || []).filter((p) => KEYS.includes(p)));
  for (const p of [...set]) {
    const [area, action] = p.split('.');
    if (action !== 'view' && KEYS.includes(`${area}.view`)) set.add(`${area}.view`);
    if (['invoices', 'agreements', 'progress', 'projects'].includes(area)) set.add('packages.view');
  }
  return [...set];
};

// Roles saved before invoices/agreements had their own permissions get them once:
// built-in roles take the new defaults, custom roles inherit from their package access.
const PERM_VERSION = 4;
const migrate = (role) => {
  const perms = new Set(role.permissions || []);
  const from = role.permVersion || 1;
  const def = DEFAULT_ROLES.find((r) => r.key === role.key);
  // v2: invoices & agreements got their own permissions
  if (from < 2) {
    const added = def && role.builtIn
      ? def.permissions.filter((p) => /^(invoices|agreements)\./.test(p))
      : [
          ...(perms.has('packages.view') ? ['invoices.view', 'agreements.view'] : []),
          ...(perms.has('packages.manage') ? ['invoices.manage', 'agreements.manage'] : []),
        ];
    added.forEach((p) => perms.add(p));
  }
  // v3: confidential/approval keys are Project Manager only; PM manages the project team
  if (from < 3 && role.key === FIXED_ROLE) perms.add('members.manage');
  // v4: dashboard/customer areas and price/client details are PM only; progress review workflow
  if (from < 4) {
    if (def && role.builtIn) def.permissions.filter((p) => /^(progress|projects)\./.test(p)).forEach((p) => perms.add(p));
    else if (perms.has('packages.manage')) perms.add('progress.submit');
  }
  return allowedFor(role.key, [...perms]);
};

module.exports = { PERMISSIONS, KEYS, DEFAULT_ROLES, clean, PERM_VERSION, migrate, FIXED_KEYS, FIXED_ROLE, allowedFor };
