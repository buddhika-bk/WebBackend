// Role-based access for company staff. Admins always have every permission;
// staff get the permissions of their role (editable by admins in the dashboard).

// Admins can give any permission to any role. sensitive: true = customer, money or approval access;
// the dashboard marks these so admins grant them knowingly.
const PERMISSIONS = [
  { key: 'overview.view',   group: 'Dashboard', label: 'View overview & analytics', sensitive: true },
  { key: 'traffic.view',    group: 'Dashboard', label: 'View website traffic: pages, sources and countries (no personal details)' },
  { key: 'orders.view',     group: 'Orders & trials', label: 'View orders and trials', sensitive: true },
  { key: 'orders.manage',   group: 'Orders & trials', label: 'Start trials, activate, cancel, approve plan changes', sensitive: true },
  { key: 'users.view',      group: 'Customers', label: 'View customer accounts', sensitive: true },
  { key: 'users.manage',    group: 'Customers', label: 'Activate, deactivate and delete customers', sensitive: true },
  { key: 'packages.view',   group: 'Projects', label: 'View assigned projects' },
  { key: 'projects.client', group: 'Projects', label: 'See project price and client details', sensitive: true },
  { key: 'packages.manage', group: 'Projects', label: 'Create projects, set progress directly and hold status', sensitive: true },
  { key: 'members.manage',  group: 'Projects', label: 'Manage the project team and view the activity log', sensitive: true },
  { key: 'progress.submit', group: 'Progress updates', label: 'Submit progress updates (with files)' },
  { key: 'progress.verify', group: 'Progress updates', label: 'Verify submitted progress (supervisor check)' },
  { key: 'progress.approve', group: 'Progress updates', label: 'Approve verified progress and publish it to the client', sensitive: true },
  { key: 'invoices.view',   group: 'Invoices & payments', label: 'View invoices and payment status', sensitive: true },
  { key: 'invoices.manage', group: 'Invoices & payments', label: 'Add invoices and confirm payments', sensitive: true },
  { key: 'agreements.view', group: 'Agreements', label: 'View agreements and signatures', sensitive: true },
  { key: 'agreements.manage', group: 'Agreements', label: 'Upload agreements for customers to sign', sensitive: true },
  { key: 'messages.view',   group: 'Customer messages', label: 'Read customer conversations', sensitive: true },
  { key: 'messages.reply',  group: 'Customer messages', label: 'Reply to customers', sensitive: true },
  { key: 'diary.viewAll',   group: 'Daily diary', label: "See every staff member's daily diary (everyone can write their own)", sensitive: true },
  // onlyRoles: no other role can be given this, not even by an admin
  { key: 'accounts.manage', group: 'Accounts', label: 'Company accounts: money in and out, staff payments, project profit', sensitive: true, onlyRoles: ['project-manager', 'general-manager'] },
];
const KEYS = PERMISSIONS.map((p) => p.key);

// What a permission needs to be usable: "manage"/"reply" needs its "view",
// and everything that happens inside a project needs "View assigned projects".
const IN_PROJECT = ['invoices', 'agreements', 'progress', 'projects', 'members'];
for (const p of PERMISSIONS) {
  const [area, action] = p.key.split('.');
  p.needs = [
    ...(action !== 'view' && KEYS.includes(`${area}.view`) ? [`${area}.view`] : []),
    ...(IN_PROJECT.includes(area) ? ['packages.view'] : []),
  ];
}

const DEFAULT_ROLES = [
  {
    key: 'project-manager', name: 'Project Manager', color: '#0a84ff',
    description: 'Owns customer projects end to end: clients, orders, progress approval, invoices and agreements.',
    permissions: ['overview.view', 'orders.view', 'orders.manage', 'users.view', 'packages.view', 'projects.client', 'packages.manage', 'members.manage',
      'progress.submit', 'progress.verify', 'progress.approve', 'invoices.view', 'invoices.manage', 'agreements.view', 'agreements.manage', 'messages.view', 'messages.reply', 'accounts.manage'],
  },
  {
    key: 'general-manager', name: 'General Manager', color: '#ff375f',
    description: "Oversees the team and the company accounts: reads everyone's daily diary, records payments and sees project profit.",
    permissions: ['diary.viewAll', 'accounts.manage'],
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

// May this role ever have this permission?
const allowedFor = (roleKey, key) => { const only = PERMISSIONS.find((p) => p.key === key)?.onlyRoles; return !only || only.includes(roleKey); };

// Keep only known permissions this role may have, and add whatever they need
const clean = (list, roleKey) => {
  const set = new Set((Array.isArray(list) ? list : []).filter((p) => KEYS.includes(p) && allowedFor(roleKey, p)));
  for (const p of PERMISSIONS) if (set.has(p.key)) p.needs.forEach((n) => set.add(n));
  return [...set];
};

// Roles saved before invoices/agreements had their own permissions get them once:
// built-in roles take the new defaults, custom roles inherit from their package access.
const PERM_VERSION = 5;
const PM_ROLE = 'project-manager';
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
  if (from < 3 && role.key === PM_ROLE) perms.add('members.manage');
  // v4: dashboard/customer areas and price/client details are PM only; progress review workflow
  if (from < 4) {
    if (def && role.builtIn) def.permissions.filter((p) => /^(progress|projects)\./.test(p)).forEach((p) => perms.add(p));
    else if (perms.has('packages.manage')) perms.add('progress.submit');
  }
  // v5: company accounts, for the Project Manager and General Manager only
  if (!allowedFor(role.key, 'accounts.manage')) perms.delete('accounts.manage');
  else if (from < 5) perms.add('accounts.manage');
  // Access an admin has given since v4 stays as it is
  if (from >= 4) return [...perms];
  // Upgrading never hands out sensitive access by itself; admins grant it in the dashboard
  const sensitive = PERMISSIONS.filter((p) => p.sensitive).map((p) => p.key);
  return role.key === PM_ROLE ? [...perms] : [...perms].filter((p) => !sensitive.includes(p) || (p === 'accounts.manage'));
};

module.exports = { PERMISSIONS, KEYS, DEFAULT_ROLES, clean, PERM_VERSION, migrate, PM_ROLE, allowedFor };
