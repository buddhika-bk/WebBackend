// Single source of truth for orderable WebPoint systems and their plan prices (LKR).
// The frontend reads this through GET /api/orders/catalog; orders are always priced from here.

const TRIAL_DAYS = 14;

const catalog = [
  {
    key: 'mint-pos',
    name: 'Mint POS',
    tagline: 'Retail & business POS',
    path: '/mint-pos',
    accent: '#22c55e',
    plans: [
      { name: 'Starter', monthly: 2499, annual: null, summary: 'Selling, stock, customer credit and finance summary · 1 store' },
      { name: 'Growth', monthly: 5999, annual: null, summary: 'Accounting, invoices and quotations · 5 stores', featured: true },
      { name: 'Enterprise', monthly: 12999, annual: null, summary: 'Loyalty, detailed cash flow and sales tax · 25 stores' },
    ],
  },
  {
    key: 'restomaster',
    name: 'RestoMaster',
    tagline: 'Restaurant management',
    path: '/restomaster',
    accent: '#ddb34a',
    plans: [
      { name: 'Starter', monthly: 4999, annual: 49998, summary: 'Table bills, KOT printing and kitchen display · 1 outlet' },
      { name: 'Growth', monthly: 9999, annual: 99999, summary: 'Recipes, food cost, purchasing and accounting · 5 outlets', featured: true },
      { name: 'Enterprise', monthly: 14999, annual: 149999, summary: 'HR & payroll, advanced finance, loyalty · 25 outlets' },
    ],
  },
  {
    key: 'salonflow',
    name: 'SalonFlow',
    tagline: 'Salon management',
    path: '/salonflow',
    accent: '#f97316',
    plans: [
      { name: 'Starter', monthly: 5999, annual: null, summary: 'Online booking and scheduling · 3 staff logins' },
      { name: 'Growth', monthly: 11999, annual: null, summary: 'POS checkout, inventory and reports · 12 staff logins', featured: true },
      { name: 'Enterprise', monthly: 19999, annual: null, summary: 'Up to 5 branches and 40 staff logins' },
    ],
  },
  {
    key: 'webpoint-one',
    name: 'Webpoint One',
    tagline: 'ERP business suite',
    path: '/webpoint-one',
    accent: '#6366f1',
    plans: [{ name: 'Standard', monthly: 10999, annual: null, summary: 'Starting price · up to 27 connected apps, multi-branch', featured: true }],
  },
  {
    key: 'webpoint-lms',
    name: 'LMS System',
    tagline: 'Schools & classes',
    path: '/webpoint-lms',
    accent: '#2bc48a',
    plans: [{ name: 'Standard', monthly: 8999, annual: null, summary: 'Starting price · lessons, tests, attendance and progress', featured: true }],
  },
];

function findProduct(key) {
  return catalog.find((p) => p.key === key) || null;
}

/** Returns { product, plan, amount } or throws an Error with a user-facing message. */
function priceFor(productKey, planName, billingCycle = 'monthly') {
  const product = findProduct(productKey);
  if (!product) throw new Error('Please choose a valid WebPoint system.');
  const plan = product.plans.find((p) => p.name === planName);
  if (!plan) throw new Error(`Please choose a valid ${product.name} plan.`);
  if (!['monthly', 'annual'].includes(billingCycle)) throw new Error('Billing cycle must be monthly or annual.');
  const amount = billingCycle === 'annual' ? plan.annual : plan.monthly;
  if (!amount) throw new Error(`${product.name} ${plan.name} is not available with ${billingCycle} billing.`);
  return { product, plan, amount };
}

module.exports = { catalog, findProduct, priceFor, TRIAL_DAYS };
