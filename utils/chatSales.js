// Sales-consultant logic for the built-in chatbot answers.
// Instead of listing every package, it asks 1–2 quick questions (branches, staff, needs),
// then recommends ONE best-fit plan per need, with benefits and a clear next step.
const { SERVICES } = require('./serviceCatalog');
const { catalog, TRIAL_DAYS } = require('./productCatalog');

const fmt = (n) => Number(n).toLocaleString('en-US');
const L = (lang, en, si, sl) => ({ en, si, sl }[lang] ?? en);
const prodPlan = (key, name) => catalog.find((p) => p.key === key).plans.find((p) => p.name === name);
const fromProd = (key) => fmt(catalog.find((p) => p.key === key).plans[0].monthly);
const svcPlan = (key, name) => SERVICES[key].plans[name];
const svcPrice = (key, name) => { const p = svcPlan(key, name); return `${p.currency || 'USD'} ${fmt(p.amount)}`; };
const fromSvc = (key) => svcPrice(key, Object.keys(SERVICES[key].plans)[0]);
const WA = '[WhatsApp 070 731 2180](https://wa.me/94707312180)';

// ---------- reading what the customer told us ----------
const NUMWORDS = {
  one: 1, single: 1, eka: 1, ekai: 1, ekak: 1, 'එකයි': 1, 'එකක්': 1, 'එක': 1,
  two: 2, deka: 2, dekak: 2, dekai: 2, 'දෙකක්': 2, 'දෙකයි': 2, 'දෙක': 2,
  three: 3, thuna: 3, thunak: 3, 'තුනක්': 3, 'තුන': 3,
  four: 4, hathara: 4, hatharak: 4, 'හතරක්': 4, 'හතර': 4,
  five: 5, paha: 5, pahak: 5, 'පහක්': 5, 'පහ': 5,
  six: 6, haya: 6, hayak: 6, seven: 7, hatha: 7, eight: 8, ata: 8, atak: 8, ten: 10, dahaya: 10, dahayak: 10,
};
const NW = '(\\d+|one|single|two|three|four|five|six|seven|eight|ten|ekai|ekak|eka|dekai|dekak|deka|thunak|thuna|hatharak|hathara|pahak|paha|hayak|haya|atak|ata|dahayak|dahaya|එකයි|එකක්|දෙකක්|දෙකයි|තුනක්|හතරක්|පහක්|එක|දෙක|තුන|හතර|පහ)';
const toNum = (w) => (/^\d+$/.test(w) ? Number(w) : NUMWORDS[String(w).toLowerCase()]);
const BRANCH = '(?:branch(?:es)?|barch(?:es)?|brach(?:es)?|branc|bransh(?:es)?|branh|outlets?|shops?|locations?|shakha|ශාඛා|ශාඛාවක්|ශාඛා\\S*)';
const STAFF = '(?:staff|employees?|workers?|people|members?|stylists?|beauticians?|cashiers?|users?|sevakayo|sewakayo|sevaka|denek|denekuth|dena|දෙනෙක්|දෙනා|සේවකයින්|සේවක\\S*)';

function readDetails(text) {
  const t = text.toLowerCase();
  const d = {};
  const pick = (word) => {
    const m = t.match(new RegExp(`(?<![a-z0-9])${NW}\\s*(?:k\\s+)?${word}`, 'u'))
      || t.match(new RegExp(`${word}\\s*(?:ekak|eka|count|gana|gaana|ගණන)?\\s*[:=-]?\\s*${NW}(?![a-z0-9])`, 'u'));
    return m ? toNum(m[1]) : undefined;
  };
  d.branches = pick(BRANCH);
  d.staff = pick(STAFF);
  if (d.branches === undefined && /no (other )?branch|branch(es)? (na[hy]e|nehe|naha)|ශාඛා නැ|only one (shop|salon|place|location)|single (shop|salon|location|branch)|ekai thiyenne|eka witharai|එකයි තියෙන්නේ/.test(t)) d.branches = 1;
  if (d.branches === undefined && d.staff === undefined) {
    const nums = (t.match(/(?<![a-z0-9.,])\d{1,3}(?![a-z0-9.,])/g) || []).map(Number);
    if (nums.length >= 2) { d.branches = nums[0]; d.staff = nums[1]; } else if (nums.length === 1 && t.trim().length <= 12) d.branches = nums[0];
  }
  if (/online (booking|appointment)|book online|booking/.test(t)) d.booking = true;
  if (/e-?commerce|online (shop|store|sell|order)|sell online|sell products|products? online|cart|bandu wikunanna|බඩු විකුණ/.test(t)) d.shop = true;
  if (/many pages|20 pages|custom feature|\bapi\b|large|big (site|website)|portal/.test(t)) d.big = true;
  if (/profile|simple|basic|company site|introduce|just (a )?(site|website)|information/.test(t)) d.simple = true;
  if (/invoice|quotation|accounting|accounts|ginum|ගිණුම්|ඉන්වොයිස්/.test(t)) d.accounting = true;
  if (/loyalty|\btax\b|\bvat\b|advanced (report|finance)/.test(t)) d.advanced = true;
  if (/recipe|food cost|stock|inventory|purchas|supplier|bandu|බඩු|තොග/.test(t)) d.stock = true;
  if (/billing only|just billing|bill witharai|kot witharai|billing witharai|only billing|(billing|stock)\s*(and|saha|ha|&)\s*(billing|stock)\s*(thamai|witharai|withrai|only|ekai)|(billing|stock)\s*(thamai|witharai|withrai|only)/.test(t)) d.basic = true;
  if (/both|ios and android|android and ios|iphone|\bios\b|dekatama|දෙකටම/.test(t)) d.both = true;
  if (/android only|only android|android witharai|android විතරයි|just android/.test(t)) d.android = true;
  if (/campaign|full (set|package)|branding|brand identity/.test(t)) d.campaign = true;
  else if (/few|multiple|several|some designs|designs? (2|3|4|5)|dekak|thunak/.test(t)) d.multi = true;
  else if (/single|one poster|ek(a|ak) poster|poster ekak|flyer ekak|one flyer/.test(t)) d.single = true;
  if (/inventory|billing|hr|payroll|crm|booking|hospital|school|pharmacy|clinic|garage|hotel|attendance|warehouse|delivery|manage/.test(t) && t.split(/\s+/).length > 3) d.described = true;
  if (/(?<![a-z])(no|nope|naha|nehe|epa|one naha|ona naha)(?![a-z])|එපා|නැහැ|ඕන නෑ/.test(t)) d.no = true;
  if (/(not sure|don'?t know|dannemma|danne naha|danna naha|දන්නේ නැ|sure naha|kiyanna baha)/.test(t)) d.unsure = true;
  return d;
}

const merge = (texts) => texts.reduce((acc, t) => {
  const d = readDetails(t);
  Object.entries(d).forEach(([k, v]) => { if (v !== undefined && acc[k] === undefined) acc[k] = v; });
  return acc;
}, {});

// ---------- per-need knowledge ----------
// has(d): enough detail to recommend · ask: the qualifying question · pick(d): the plan
const NEEDS = {
  salon: {
    has: (d) => d.branches !== undefined || d.staff !== undefined,
    hook: (l) => L(l, `**SalonFlow** starts at **LKR ${fromProd('salonflow')}/month**`, `**SalonFlow** මාසයට **LKR ${fromProd('salonflow')}** සිට`, `**SalonFlow** masakata **LKR ${fromProd('salonflow')}** idan`),
    ask: (l) => L(l, 'How many branches do you have, and how many staff will use the system?', 'ඔයාගේ සැලෝන් එකට ශාඛා කීයක් තියෙනවද, සහ system එක පාවිච්චි කරන්නේ staff කී දෙනෙක්ද?', 'Oyage salon ekata branches kiyak thiyenawada, system eka use karanne staff kiyadenekda?'),
    pick: (d) => {
      if (d.branches > 1) return ['salonflow', 'Enterprise'];
      if (d.staff > 3 || d.stock) return ['salonflow', 'Growth'];
      if (d.staff !== undefined && d.staff <= 3) return ['salonflow', 'Starter'];
      return ['salonflow', 'Growth'];
    },
  },
  resto: {
    has: (d) => d.branches !== undefined || d.stock || d.basic,
    hook: (l) => L(l, `**RestoMaster** starts at **LKR ${fromProd('restomaster')}/month**`, `**RestoMaster** මාසයට **LKR ${fromProd('restomaster')}** සිට`, `**RestoMaster** masakata **LKR ${fromProd('restomaster')}** idan`),
    ask: (l) => L(l, 'How many outlets do you have, and do you need stock & recipe costing too, or just billing and KOT?', 'Outlets කීයක් තියෙනවද? Billing සහ KOT විතරද, නැත්නම් stock සහ recipe costing එකත් ඕනද?', 'Outlets kiyak thiyenawada? Billing saha KOT witharada, nathnam stock saha recipe costing ekath onada?'),
    pick: (d) => {
      if (d.branches > 5) return ['restomaster', 'Enterprise'];
      if (d.branches > 1 || d.stock || d.staff > 5) return ['restomaster', 'Growth'];
      if (d.basic || d.no || d.branches === 1) return ['restomaster', 'Starter'];
      return ['restomaster', 'Growth'];
    },
  },
  mint: {
    has: (d) => d.branches !== undefined || d.accounting || d.advanced || d.no || d.stock || d.basic,
    hook: (l) => L(l, `**Mint POS** starts at **LKR ${fromProd('mint-pos')}/month**`, `**Mint POS** මාසයට **LKR ${fromProd('mint-pos')}** සිට`, `**Mint POS** masakata **LKR ${fromProd('mint-pos')}** idan`),
    ask: (l) => L(l, 'How many branches do you have, and do you need invoices & accounting too, or just billing and stock?', 'ශාඛා කීයක් තියෙනවද? Billing සහ stock විතරද, නැත්නම් invoices සහ accounting එකත් ඕනද?', 'Branches kiyak thiyenawada? Billing saha stock witharada, nathnam invoices saha accounting ekath onada?'),
    pick: (d) => {
      if (d.advanced || d.branches > 5 || d.staff > 25) return ['mint-pos', 'Enterprise'];
      if (d.accounting || d.branches > 1 || d.staff > 5) return ['mint-pos', 'Growth'];
      if (d.no || d.basic || d.stock || d.branches === 1) return ['mint-pos', 'Starter'];
      return ['mint-pos', 'Growth'];
    },
  },
  website: {
    has: (d) => d.shop || d.big || d.simple || d.booking || d.no,
    hook: (l) => L(l, `websites start at **${fromSvc('website')}** with a FREE .lk domain`, `වෙබ් අඩවි **${fromSvc('website')}** සිට, නොමිලේ .lk domain එකක් සමඟ`, `websites **${fromSvc('website')}** idan, FREE .lk domain ekath ekka`),
    ask: (l) => L(l, 'Is it a business profile website, or do you want to sell products or take bookings online?', 'ව්‍යාපාරය හඳුන්වා දෙන profile website එකක්ද, නැත්නම් online බඩු විකුණන්න හෝ bookings ගන්න ඕනද?', 'Business eka introduce karana profile website ekakda, nathnam online bandu wikunanna hari bookings ganna onada?'),
    pick: (d) => {
      if (d.big) return ['website', 'Enterprise'];
      if (d.shop || (d.booking && !d.withSystem)) return ['website', 'Professional'];
      return ['website', 'Starter'];
    },
  },
  mobile: {
    has: (d) => d.both || d.android,
    hook: (l) => L(l, `apps start at **${fromSvc('mobile')}**`, `apps **${fromSvc('mobile')}** සිට`, `apps **${fromSvc('mobile')}** idan`),
    ask: (l) => L(l, 'Do you need Android only, or both Android and iPhone?', 'Android විතරද, නැත්නම් Android සහ iPhone දෙකටම ඕනද?', 'Android witharada, nathnam Android saha iPhone dekatama onada?'),
    pick: (d) => (d.both ? ['mobile', 'Pro App'] : ['mobile', 'Basic App']),
  },
  design: {
    has: (d) => d.campaign || d.multi || d.single,
    hook: (l) => L(l, `designs start at **${fromSvc('design')}**`, `designs **${fromSvc('design')}** සිට`, `designs **${fromSvc('design')}** idan`),
    ask: (l) => L(l, 'Do you need one poster, a few designs, or a full campaign?', 'එක poster එකක්ද, designs කිහිපයක්ද, නැත්නම් සම්පූර්ණ campaign එකක්ද?', 'Ekama poster ekakda, designs kihipayakda, nathnam full campaign ekakda?'),
    pick: (d) => (d.campaign ? ['design', 'Enterprise'] : d.multi ? ['design', 'Professional'] : d.single ? ['design', 'Basic Design'] : ['design', 'Professional']),
  },
  software: {
    has: (d) => d.described,
    hook: (l) => L(l, `custom systems start at **${fromSvc('software')}**`, `custom systems **${fromSvc('software')}** සිට`, `custom systems **${fromSvc('software')}** idan`),
    ask: (l) => L(l, 'What should the system do for you (for example billing, stock, HR or bookings)?', 'System එකෙන් මොනවද කරන්න ඕනේ (උදා: billing, stock, HR, bookings)?', 'System eken monawada karanna one (udaharanayak widiyata billing, stock, HR, bookings)?'),
    pick: () => ['software', 'Professional'],
  },
  one: { has: () => true, pick: () => ['webpoint-one', 'Standard'] },
  lms: { has: () => true, pick: () => ['webpoint-lms', 'Standard'] },
};

// Why this plan fits — short benefit lines
function why(lang, key, plan, d) {
  const staff = d.staff !== undefined ? d.staff : null;
  const br = d.branches !== undefined ? d.branches : null;
  const fit = L(lang,
    [br && `${br} branch${br > 1 ? 'es' : ''}`, staff && `${staff} staff`].filter(Boolean).join(' and '),
    [br && `ශාඛා ${br}`, staff && `staff ${staff} දෙනෙක්`].filter(Boolean).join(' සහ '),
    [br && `branches ${br}`, staff && `staff ${staff} denek`].filter(Boolean).join(' saha '));
  const forFit = fit ? L(lang, ` — perfect for ${fit}`, ` — ${fit}ට හරියටම ගැලපෙනවා`, ` — ${fit}ta hariyatama galapenawa`) : '';
  const B = {
    'salonflow:Starter': L(lang, 'online booking link, appointment calendar and customer profiles (3 staff logins)', 'online booking link, appointment calendar සහ customer profiles (staff logins 3)', 'online booking link, appointment calendar, customer profiles (staff logins 3)'),
    'salonflow:Growth': L(lang, 'bookings plus POS checkout, stock alerts and sales reports for up to 12 staff', 'bookings එක්ක POS checkout, stock alerts සහ sales reports — staff 12 දක්වා', 'bookings ekka POS checkout, stock alerts, sales reports — staff 12 wenakan'),
    'salonflow:Enterprise': L(lang, 'all branches in one owner login — up to 5 branches, 40 staff, per-branch stock and combined reports', 'එක owner login එකකින් ශාඛා 5 දක්වා, staff 40, branch-wise stock සහ එකතු reports', 'eka owner login ekakin branches 5 wenakan, staff 40, branch-wise stock saha combined reports'),
    'restomaster:Starter': L(lang, 'fast billing, KOT printing and kitchen display for 1 outlet', 'outlet 1කට fast billing, KOT print සහ kitchen display', 'outlet 1kata fast billing, KOT print, kitchen display'),
    'restomaster:Growth': L(lang, 'recipes with automatic stock deduction, food cost and full accounting — up to 5 outlets', 'recipes, automatic stock අඩු වීම, food cost සහ accounting — outlets 5 දක්වා', 'recipes, automatic stock deduction, food cost, accounting — outlets 5 wenakan'),
    'restomaster:Enterprise': L(lang, 'HR & payroll with EPF/ETF, advanced finance and loyalty — up to 25 outlets', 'HR & payroll (EPF/ETF), advanced finance සහ loyalty — outlets 25 දක්වා', 'HR & payroll (EPF/ETF), advanced finance, loyalty — outlets 25 wenakan'),
    'mint-pos:Starter': L(lang, 'quick billing, stock, customer credit and a finance summary for 1 store and up to 5 team members', 'ඉක්මන් billing, stock, customer credit සහ finance summary', 'ikman billing, stock, customer credit, finance summary'),
    'mint-pos:Growth': L(lang, 'billing and stock plus full accounting, invoices and quotations for up to 5 stores and 25 team members', 'billing, stock එක්ක accounting, invoices සහ quotations', 'billing, stock ekka accounting, invoices, quotations'),
    'mint-pos:Enterprise': L(lang, 'loyalty points, detailed cash flow and sales tax for up to 25 stores and 100 team members', 'advanced tax & finance reports සහ customer loyalty', 'advanced tax & finance reports, customer loyalty'),
    'website:Starter': d.withSystem
      ? L(lang, '5 pages, mobile-friendly, SEO and a FREE .lk domain — bookings come from your system\'s online booking link', 'පිටු 5, mobile-friendly, SEO සහ නොමිලේ .lk domain — bookings system එකේ online booking link එකෙන්', 'pages 5, mobile-friendly, SEO, FREE .lk domain — bookings system eke online booking link eken')
      : L(lang, '5 pages, mobile-friendly, SEO and a FREE .lk domain, ready in as little as 48 hours', 'පිටු 5, mobile-friendly, SEO සහ නොමිලේ .lk domain — පැය 48න් ලබාදිය හැක', 'pages 5, mobile-friendly, SEO, FREE .lk domain — paya 48n denna puluwan'),
    'website:Professional': L(lang, '10 pages, e-commerce ready, CMS and advanced SEO', 'පිටු 10, e-commerce ready, CMS සහ advanced SEO', 'pages 10, e-commerce ready, CMS, advanced SEO'),
    'website:Enterprise': L(lang, '20 pages, custom features, API integration and full SEO', 'පිටු 20, custom features, API integration සහ full SEO', 'pages 20, custom features, API integration, full SEO'),
    'mobile:Basic App': L(lang, 'one platform with a simple backend and 6 months of updates', 'එක platform එකක්, simple backend සහ මාස 6ක updates', 'eka platform ekak, simple backend, masa 6k updates'),
    'mobile:Pro App': L(lang, 'Android and iPhone, custom backend and 1 year of updates', 'Android සහ iPhone දෙකටම, custom backend සහ අවුරුද්දක updates', 'Android saha iPhone dekatama, custom backend, awuruddak updates'),
    'design:Basic Design': L(lang, 'one eye-catching poster with 2 revisions', 'ලස්සන poster එකක්, revisions 2ක් සමඟ', 'lassana poster ekak, revisions 2k ekka'),
    'design:Professional': L(lang, 'multiple designs with 3D elements, print-ready, 5 revisions', 'designs කිහිපයක්, 3D elements, print-ready, revisions 5', 'designs kihipayak, 3D elements, print-ready, revisions 5'),
    'design:Enterprise': L(lang, 'a full campaign with 3D design, brand guidelines and unlimited revisions', '3D design, brand guidelines සහ unlimited revisions සමඟ full campaign එකක්', '3D design, brand guidelines, unlimited revisions ekka full campaign ekak'),
    'software:Professional': L(lang, 'multiple modules, custom features and 1 year support — the team confirms the final quote after a quick chat', 'modules කිහිපයක්, custom features සහ අවුරුද්දක support — අවසාන මිල කණ්ඩායම තහවුරු කරනවා', 'modules kihipayak, custom features, awuruddak support — final price eka team eka confirm karanawa'),
    'webpoint-one:Standard': L(lang, '27 connected apps (POS, stock, manufacturing, HR & payroll, finance, CRM) for every branch', 'branches සියල්ලටම apps 27ක් (POS, stock, manufacturing, HR & payroll, finance, CRM)', 'branches okkotama apps 27k (POS, stock, manufacturing, HR & payroll, finance, CRM)'),
    'webpoint-lms:Standard': L(lang, 'lessons, tests that mark themselves, attendance, progress and parent access', 'පාඩම්, ඉබේම ලකුණු දෙන tests, පැමිණීම, progress සහ දෙමාපිය පිවිසුම', 'lessons, auto mark wena tests, attendance, progress, parent access'),
  };
  return `${B[`${key}:${plan}`] || ''}${isSystem(key) ? forFit : ''}`;
}

const NAME = { salonflow: 'SalonFlow', restomaster: 'RestoMaster', 'mint-pos': 'Mint POS', 'webpoint-one': 'Webpoint One', 'webpoint-lms': 'LMS System', website: 'Website', mobile: 'Mobile App', design: 'Design', software: 'Custom Software' };
const isSystem = (key) => catalog.some((p) => p.key === key);

function priceOf(lang, key, plan) {
  if (isSystem(key)) {
    const p = prodPlan(key, plan);
    const start = key === 'webpoint-one' || key === 'webpoint-lms';
    return L(lang, `LKR ${fmt(p.monthly)}/month${start ? ' (starting price)' : ''}`, `මාසයට LKR ${fmt(p.monthly)}${start ? ' සිට' : ''}`, `masakata LKR ${fmt(p.monthly)}${start ? ' idan' : ''}`);
  }
  return svcPrice(key, plan);
}

// ---------- the conversation ----------
function askReply(lang, needs) {
  const hooks = needs.map((n) => NEEDS[n].hook?.(lang)).filter(Boolean);
  const open = needs.length > 1
    ? L(lang, 'Great idea — that combo can really grow your business! 🚀', 'නියම අදහසක් — ඒකෙන් ඔයාගේ ව්‍යාපාරය ලොකුවට දියුණු කරන්න පුළුවන්! 🚀', 'Niyama adahasak — eken oyage business eka hondata diyunu karanna puluwan! 🚀')
    : ['salon', 'resto', 'mint'].includes(needs[0])
      ? L(lang, 'Great choice — the right system saves you hours every day! 🚀', 'නියම තීරණයක් — හරි system එකෙන් දවසට පැය ගණනක් ඉතුරු වෙනවා! 🚀', 'Niyama decision ekak — hari system eken dawasata paya ganak ithuru wenawa! 🚀')
      : L(lang, 'Happy to help! 😊', 'සතුටින් උදව් කරන්නම්! 😊', 'Santhoshen udaw karannam! 😊');
  const qs = needs.filter((n) => NEEDS[n].ask && !(n === 'website' && needs.some((x) => ['salon', 'resto', 'mint'].includes(x)))).map((n) => NEEDS[n].ask(lang));
  const lead = L(lang, 'To suggest the best package for you:', 'ඔයාට හොඳම package එක කියන්න, පොඩි ප්‍රශ්නයක්:', 'Oyata hodama package eka kiyanna, podi prashnayak:');
  const h = hooks.join(L(lang, ', and ', ', සහ ', ', saha '));
  return `${open} ${h.charAt(0).toUpperCase()}${h.slice(1)}.\n\n${lead} ${qs.slice(0, 2).join(' ')}`;
}

function recommendReply(lang, needs, d) {
  const withSystem = needs.some((n) => ['salon', 'resto'].includes(n));
  const dd = { ...d, withSystem };
  const picks = needs.map((n) => NEEDS[n].pick(dd));
  const label = (key, plan) => (plan === 'Standard' ? NAME[key] : /App|Design/.test(plan) ? plan : `${NAME[key]} ${plan}`);
  const lines = picks.map(([key, plan]) => `- **${label(key, plan)} — ${priceOf(lang, key, plan)}**: ${why(lang, key, plan, dd)}.`);
  const intro = d.unsure
    ? L(lang, 'No problem! Most businesses like yours start with this:', 'ප්‍රශ්නයක් නෑ! ඔයා වගේ ගොඩක් ව්‍යාපාර පටන් ගන්නේ මේකෙන්:', 'Prashnayak na! Oya wage godak business patan ganne meken:')
    : L(lang, 'Here\'s the best fit for you:', 'ඔයාට හොඳටම ගැලපෙන්නේ මේකයි:', 'Oyata hodatama galapenne meka:');
  const sys = picks.find(([k]) => isSystem(k) && k !== 'webpoint-one' && k !== 'webpoint-lms');
  const svc = picks.find(([k]) => !isSystem(k));
  const cta = [];
  if (sys) cta.push(L(lang, `Try ${NAME[sys[0]]} **free for ${TRIAL_DAYS} days** — [start your free trial](/order?product=${sys[0]}).`, `${NAME[sys[0]]} **දින ${TRIAL_DAYS}ක් නොමිලේ** try කරන්න — [free trial එක පටන් ගන්න](/order?product=${sys[0]}).`, `${NAME[sys[0]]} **dawas ${TRIAL_DAYS}k free** try karanna — [free trial eka start karanna](/order?product=${sys[0]}).`));
  if (svc) cta.push(L(lang, `Order the ${NAME[svc[0]].toLowerCase()} on [Services](/service) and you get an invoice straight away.`, `[Services](/service) පිටුවෙන් ඕඩර් කරන්න — invoice එක එවෙලේම ලැබෙනවා.`, `[Services](/service) eken order karanna — invoice eka ewelema enawa.`));
  if (!sys && !svc) cta.push(L(lang, `Chat with the team on ${WA} for a quick demo.`, `ඉක්මන් demo එකකට ${WA} කරන්න.`, `Ikman demo ekakata ${WA} karanna.`));
  const close = L(lang, 'Shall I help you get started?', 'පටන් ගන්න උදව් කරන්නද?', 'Patan ganna udaw karannada?');
  return `${intro}\n${lines.join('\n')}\n\n${cta.join(' ')} ${close}`;
}

function nextSteps(lang, history) {
  const prod = (history.match(/\/order\?product=([a-z-]+)/) || [])[1];
  return L(lang,
    `Awesome! 🎉 Here's how to start:\n- [Register free](/register) (takes a minute)\n- ${prod ? `Open [your free trial](/order?product=${prod}) and submit` : 'Pick your plan on [Order](/order) or [Services](/service) and submit'}\n- Our team sets everything up and contacts you\n\nPrefer to talk first? ${WA} — we're happy to help.`,
    `නියමයි! 🎉 පටන් ගන්න විදිහ:\n- [නොමිලේ register වෙන්න](/register)\n- ${prod ? `[Free trial එක](/order?product=${prod}) open කරලා submit කරන්න` : '[Order](/order) හෝ [Services](/service) පිටුවෙන් plan එක තෝරලා submit කරන්න'}\n- අපේ කණ්ඩායම setup කරලා ඔයාව සම්බන්ධ කරගන්නවා\n\nමුලින් කතා කරන්න කැමතිද? ${WA}`,
    `Niyamai! 🎉 Patan ganna widiha:\n- [Free register wenna](/register)\n- ${prod ? `[Free trial eka](/order?product=${prod}) open karala submit karanna` : '[Order](/order) hari [Services](/service) eken plan eka thoorala submit karanna'}\n- Ape team eka setup karala oyawa contact karanawa\n\nMulin katha karanna kamathida? ${WA}`);
}

function objectionReply(lang) {
  return L(lang,
    `I understand — budget matters! 💡 That's why every system has a **${TRIAL_DAYS}-day free trial**, so you can see the value before paying anything. You can also start on a smaller plan and upgrade any time as you grow. Want me to suggest the most affordable option, or connect you with the team on ${WA}?`,
    `තේරෙනවා — budget එක වැදගත්! 💡 ඒ නිසා හැම system එකකටම **දින ${TRIAL_DAYS}ක නොමිලේ trial** එකක් තියෙනවා, සල්ලි ගෙවන්න කලින් වටිනාකම බලන්න පුළුවන්. පොඩි plan එකකින් පටන් අරන් ඕනෑම වෙලාවක upgrade කරන්නත් පුළුවන්. අඩුම මිලට තියෙන option එක කියන්නද, නැත්නම් ${WA} හරහා කණ්ඩායමට සම්බන්ධ කරන්නද?`,
    `Therenawa — budget eka wadagath! 💡 E nisa hama system ekatama **dawas ${TRIAL_DAYS}ka free trial** ekak thiyenawa, salli gewanna kalin value eka balanna puluwan. Podi plan ekakin patan aran ona welawaka upgrade karannath puluwan. Adu mila option eka kiyannada, nathnam ${WA} eken team ekata connect karannada?`);
}


// ---------- "Is the 2,499 / Starter plan OK for me?" ----------
function plansOf(key) {
  if (isSystem(key)) return catalog.find((p) => p.key === key).plans.map((p) => ({ name: p.name, amount: p.monthly }));
  return Object.entries(SERVICES[key].plans).map(([name, p]) => ({ name, amount: p.amount }));
}
// Which plan of the current need did the customer name (by price or plan name)?
function mentionedPlan(text, key) {
  const t = text.toLowerCase();
  const plans = plansOf(key);
  const nums = (t.match(/\d[\d,]*/g) || []).map((n) => Number(n.replace(/,/g, '')));
  const byPrice = plans.find((p) => nums.includes(p.amount));
  if (byPrice) return byPrice.name;
  const byName = plans.find((p) => new RegExp(`(?<![a-z])${p.name.toLowerCase().split(' ')[0]}(?![a-z])`).test(t));
  return byName ? byName.name : null;
}
const PLAN_Q = /(suit|enough|okay|ok for|good for|right for|fit|hari(yanna|yanne|yida|da)|hariyanawa|athi(da|ne)|ethi(da|ne)|madi(da|we)|galapen|ganna puluwan|gannada|madida|හරියනවද|හරියන්නේ|ඇතිද|ගැලපෙනවද|මදිද|\?)/i;

// What a plan usually suits, and the question that decides it (used when the visitor hasn't said yet)
const NEEDS_Q = {
  'mint-pos': ['a single shop that mainly needs billing and stock', 'how many branches do you have, and do you need invoices & accounting too?'],
  'restomaster': ['a single restaurant or café', 'how many branches do you have, and do you need kitchen display, tables and delivery orders?'],
  'salonflow': ['a single salon with a small team', 'how many branches and staff do you have?'],
};

function planAnswer(lang, key, asked, best, d) {
  const plans = plansOf(key);
  const ia = plans.findIndex((p) => p.name === asked);
  const ib = plans.findIndex((p) => p.name === best);
  const nameOf = (plan) => (plan === 'Standard' ? NAME[key] : /App|Design/.test(plan) ? plan : `${NAME[key]} ${plan}`);
  const A = `**${nameOf(asked)} — ${priceOf(lang, key, asked)}**`;
  const Bn = `**${nameOf(best)} — ${priceOf(lang, key, best)}**`;
  const featA = why(lang, key, asked, d).replace(/ — (perfect for|.*ගැලපෙනවා|.*galapenawa).*$/, '');
  const featB = why(lang, key, best, d).replace(/ — (perfect for|.*ගැලපෙනවා|.*galapenawa).*$/, '');
  const trial = isSystem(key) && key !== 'webpoint-one' && key !== 'webpoint-lms'
    ? L(lang, ` Try it **free for ${TRIAL_DAYS} days** — [start your free trial](/order?product=${key}).`, ` **දින ${TRIAL_DAYS}ක් නොමිලේ** try කරන්න — [free trial එක පටන් ගන්න](/order?product=${key}).`, ` **Dawas ${TRIAL_DAYS}k free** try karanna — [free trial eka start karanna](/order?product=${key}).`)
    : L(lang, ' Order it on [Services](/service).', ' [Services](/service) පිටුවෙන් ඕඩර් කරන්න.', ' [Services](/service) eken order karanna.');
  const close = L(lang, ' Shall I help you get started?', ' පටන් ගන්න උදව් කරන්නද?', ' Patan ganna udaw karannada?');
  // Nothing known about their business yet: answer honestly, then ask what decides it
  const known = Object.entries(d || {}).some(([k, v]) => k !== 'described' && v !== undefined && v !== false);
  if (!known && NEEDS_Q[key]) {
    return `${A} gives you ${featA}. It's usually enough for ${NEEDS_Q[key][0]}. To be sure it fits you: ${NEEDS_Q[key][1]}`;
  }
  if (ia === ib) {
    const next = plans[ia + 1];
    const up = next ? L(lang,
      ` You'd only need ${nameOf(next.name)} (${priceOf(lang, key, next.name)}) for ${why(lang, key, next.name, {}).replace(/ — .*/, '')}.`,
      ` ${nameOf(next.name)} (${priceOf(lang, key, next.name)}) ඕනේ ${why(lang, key, next.name, {}).replace(/ — .*/, '')} ඕන නම් විතරයි.`,
      ` ${nameOf(next.name)} (${priceOf(lang, key, next.name)}) ona wenne ${why(lang, key, next.name, {}).replace(/ — .*/, '')} ona nam witharai.`) : '';
    return L(lang, `Yes! ✅ ${A} is the right plan for you — ${featA}.`, `ඔව්! ✅ ${A} ඔයාට හරියටම ඇති — ${featA}.`, `Ow! ✅ ${A} oyata hariyatama athi — ${featA}.`) + up + trial + close;
  }
  if (ia < ib) {
    return L(lang,
      `${A} gives you ${featA}. For what you told me, ${Bn} is the better fit because it adds ${featB}. If you don't need that, ${nameOf(asked)} is fine to start — you can upgrade any time.`,
      `${A} එකේ ${featA} තියෙනවා. ඔයා කිව්ව විදිහට ${Bn} වඩා හොඳයි, මොකද ඒකේ ${featB} තියෙනවා. ඒවා ඕන නැත්නම් ${nameOf(asked)} එකෙන් පටන් ගන්න පුළුවන් — ඕනෑම වෙලාවක upgrade කරන්නත් පුළුවන්.`,
      `${A} eke ${featA} thiyenawa. Oya kiyapu widiyata ${Bn} hodai, mokada eke ${featB} thiyenawa. Ewa ona nathnam ${nameOf(asked)} eken patan ganna puluwan — ona welawaka upgrade karannath puluwan.`) + trial + close;
  }
  return L(lang,
    `${A} works too, but you don't need it right now — ${Bn} already covers what you told me and costs less. Choose ${nameOf(asked)} if you also want ${featA}.`,
    `${A} එකත් හරි, හැබැයි දැනට ඕනේ නෑ — ඔයා කිව්ව දේවල් ${Bn} එකෙන් ලැබෙනවා, මිලත් අඩුයි. ${featA} ඕන නම් විතරක් ${nameOf(asked)} ගන්න.`,
    `${A} ekath hari, habai danata one na — oya kiyapu de ${Bn} eken labenawa, milath adui. ${featA.charAt(0).toUpperCase()}${featA.slice(1)} ona nam witharak ${nameOf(asked)} ganna.`) + trial + close;
}

const SALES_KEYS = { salon: 'salon', resto: 'resto', mint: 'mint', website: 'website', mobile: 'mobile', design: 'design', software: 'software', one: 'one', lms: 'lms' };
const AFFIRM = /^\s*(yes|yeah|yep|ok(ay)?|sure|please|go ahead|let'?s (do|start)|ow|ou|hari|ela|elakiri|ow karanna|ow puluwan|kamathi|ඔව්|හරි|එළ|කැමතියි)\b/i;
const OBJECTION = /expensive|too much|costly|cheaper|discount|budget|mila wadi|ganan wadi|wadi wadi|adu karanna|adu karala|adu mila|ganan adu|මිල වැඩි|ගණන් වැඩි|අඩු කරන්න|අඩු මිල/i;
const LIST = /all (plans|packages|prices)|price list|full list|every package|okkoma|sabba|siyalu|සියලු|ඔක්කොම|compare/i;

/**
 * Sales flow. Returns a reply string, or null when the generic answers should handle it.
 * `found` = intents of the last message, `TOPIC_OF` maps intent → need.
 */
function salesReply(messages, lang, detect) {
  const last = messages[messages.length - 1]?.content || '';
  const prevBot = [...messages].reverse().find((m) => m.role === 'assistant')?.content || '';
  if (OBJECTION.test(last)) return objectionReply(lang);
  if (AFFIRM.test(last) && last.split(/\s+/).length <= 6 && /\/order|\[Services\]\(\/service\)/.test(prevBot)) {
    return nextSteps(lang, prevBot);
  }

  // Which message started the current need? (the last one, or an earlier one if this is an answer)
  let start = -1; let needs = [];
  for (let i = messages.length - 1, seen = 0; i >= 0 && seen < 4; i -= 1) {
    if (messages[i].role !== 'user') continue;
    seen += 1;
    const found = detect(messages[i].content);
    const n = found.filter((k) => SALES_KEYS[k]).map((k) => SALES_KEYS[k]);
    // a generic "POS" need with no business type → ask the business type
    if (!n.length && found.includes('pos') && /\bpos\b|point of sale|පොස්/i.test(messages[i].content)) {
      if (i === messages.length - 1) {
        return L(lang,
          `Sure! Our POS systems start at **LKR ${fromProd('mint-pos')}/month** with a ${TRIAL_DAYS}-day free trial. 😊 What kind of business is it — a shop, restaurant, salon or something else?`,
          `හරි! අපේ POS පද්ධති මාසයට **LKR ${fromProd('mint-pos')}** සිට, දින ${TRIAL_DAYS}ක නොමිලේ trial එකක් සමඟ. 😊 මොන වගේ ව්‍යාපාරයක්ද — කඩයක්, restaurant එකක්, salon එකක්ද නැත්නම් වෙනත් දෙයක්ද?`,
          `Hari! Ape POS systems masakata **LKR ${fromProd('mint-pos')}** idan, dawas ${TRIAL_DAYS} free trial ekak ekka. 😊 Mona wage business ekakda — kadayak, restaurant ekak, salon ekakda nathnam wena deyakda?`);
      }
      break;
    }
    if (n.length) { start = i; needs = n; break; }
    // stop looking back when the message isn't an answer to our question
    const d = readDetails(messages[i].content);
    if (i === messages.length - 1 && !Object.keys(d).some((k) => d[k] !== undefined) && messages[i].content.split(/\s+/).length > 8) break;
  }
  if (start < 0) return null;
  needs = [...new Set(needs)];
  // a named system beats the generic 'custom software' guess ("salon system ekak")
  if (needs.some((n) => ['salon', 'resto', 'mint', 'one', 'lms'].includes(n))) needs = needs.filter((n) => n !== 'software');
  needs = needs.slice(0, 2);
  // specific product beats the generic overview
  const texts = messages.slice(start).filter((m) => m.role === 'user').map((m) => m.content);
  const d = merge(texts);
  if (LIST.test(last)) return null; // they asked for the full list → generic answer shows all plans
  // "Is the 2,499 package OK for me?" → answer that plan directly
  if (start < messages.length - 1 || PLAN_Q.test(last)) {
    for (const n of needs) {
      if (!NEEDS[n].pick) continue;
      const [key, best] = NEEDS[n].pick({ ...d, withSystem: needs.some((x) => ['salon', 'resto'].includes(x)) });
      const asked = mentionedPlan(last, key);
      if (asked && (PLAN_Q.test(last) || start < messages.length - 1)) return planAnswer(lang, key, asked, best, d);
    }
  }
  const askedAlready = messages.slice(start + 1).some((m) => m.role === 'assistant');
  const missing = needs.some((n) => !NEEDS[n].has(d) && !(n === 'website' && needs.some((x) => ['salon', 'resto', 'mint'].includes(x))));
  if (missing && !askedAlready) return askReply(lang, needs);
  if (missing && askedAlready && !Object.values(d).some((v) => v !== undefined)) d.unsure = true;
  return recommendReply(lang, needs, d);
}

// Does this message look like an answer in a sales chat (details or a plan name/price)?
function salesHint(text) {
  const d = readDetails(text);
  if (['branches', 'staff', 'accounting', 'advanced', 'stock', 'basic', 'shop', 'booking', 'both', 'android'].some((k) => d[k] !== undefined)) return true;
  return /\b(starter|growth|enterprise|professional|basic|pro)\b|\d,?\d{3}/i.test(text);
}

module.exports = { salesReply, readDetails, salesHint };
