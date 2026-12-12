// Service plans and prices, checked on the server so a customer cannot change the price.
// Keep in step with shopfrontend/src/data/serviceCatalog.js (what the site shows).
const SERVICES = {
  website: {
    name: 'Web Development',
    plans: {
      Starter: { amount: 120000, currency: 'LKR', features: ['5 Pages', 'Responsive Design', 'Basic SEO', 'Contact Form', '1 Month Support'] },
      Professional: { amount: 180000, currency: 'LKR', features: ['10 Pages', 'E-commerce Ready', 'Advanced SEO', 'CMS Integration', '3 Months Support'] },
      Enterprise: { amount: 250000, currency: 'LKR', features: ['20 Pages', 'Custom Features', 'Full SEO + Ai Optimization', 'API Integration', '6 Months Support'] },
    },
  },
  design: {
    name: 'Concept Flyers & 3D Design',
    plans: {
      'Basic Design': { amount: 20, features: ['Single Poster', 'Basic Design', '2 Revisions', 'Digital Files'] },
      Professional: { amount: 50, features: ['Multiple Designs', '3D Elements', '5 Revisions', 'Print Ready'] },
      Enterprise: { amount: 150, features: ['Full Campaign', '3D Design', 'Unlimited Revisions', 'Brand Guidelines'] },
    },
  },
  software: {
    name: 'Custom Software',
    plans: {
      Starter: { amount: 450, features: ['Basic Features', 'Single Module', '6 Months Support', 'Basic Reporting'] },
      Professional: { amount: 600, features: ['Multiple Modules', 'Custom Features', '1 Year Support', 'Advanced Analytics'] },
      Enterprise: { amount: 750, features: ['Full Customization', 'All Modules', 'Lifetime Support', 'AI Integration'] },
    },
  },
  mobile: {
    name: 'Mobile Apps',
    plans: {
      'Basic App': { amount: 600, features: ['Single Platform', 'Basic Features', '6 Months Updates', 'Simple Backend'] },
      'Pro App': { amount: 900, features: ['Both Platforms', 'Advanced Features', '1 Year Updates', 'Custom Backend'] },
      'Enterprise App': { amount: 1500, features: ['All Platforms', 'Complex Features', 'Lifetime Updates', 'Full Integration'] },
    },
  },
};
const CURRENCY = 'USD'; // default; a plan can set its own (Web Development is priced in LKR)

const planFor = (serviceKey, planName) => {
  const s = SERVICES[serviceKey];
  const p = s && Object.prototype.hasOwnProperty.call(s.plans, planName) ? s.plans[planName] : null;
  if (!p) return null;
  return { service: { key: serviceKey, name: s.name }, plan: { name: planName, amount: p.amount, currency: p.currency || CURRENCY, features: p.features } };
};

module.exports = { SERVICES, CURRENCY, planFor };
