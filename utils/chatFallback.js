// Built-in answers for the website chatbot. Used whenever Claude can't answer
// (no API key, service down, daily cap), so the bot replies 24/7.
// Understands English, Sinhala script and Singlish; prices come from the real catalogs.
const { SERVICES } = require('./serviceCatalog');
const { catalog, TRIAL_DAYS } = require('./productCatalog');
const { salesReply, salesHint } = require('./chatSales');

const fmt = (n) => Number(n).toLocaleString('en-US');
const WA = '[WhatsApp 070 731 2180](https://wa.me/94707312180)';

function language(text) {
  if (/[඀-෿]/.test(text)) return 'si';
  const singlish = /\b(kiyada|keeyada|kiyak|kiyakda|thiyenawada|thiyanawada|thiyenwada|puluwanda|puluwan|mata|mage|oya|oyala|oyage|hadanna|hadaganna|hadala|ganna|gannada|ganan|gana|ekak|ekata|eke|kohomada|mokakda|monawada|mokadda|ona|oney|karanna|karanne|wenawa|wenne|naha|nadda|nedda|ayubowan|sthuthi|isthuthi|hari|koheda|kauda|kawda|denna|balanna|wela|welawa|velawa|da\?|ne\b|machan|aiyo|kiyanna|dawas|masa|masakata)\b/i;
  return singlish.test(text) ? 'sl' : 'en';
}

const has = (t, re) => re.test(t);
const INTENTS = [
  ['thanks', /\b(thank|thanks|thx|sthuthi|isthuthi|stuti)\b|ස්තූති|ස්තුති/i],
  ['mint', /\bmint\b|retail|\bshop\b|\bstore\b|grocery|supermarket|pharmacy|hardware|boutique|clothing|textile|book ?shop|mobile shop|\bkade\b|\bkaday(ak|e)?\b|kadeta|කඩේ|කඩය|කඩයක්|සාප්පු|මින්ට්/i],
  ['resto', /resto|restaurant|hotel|\bkot\b|kitchen|cafe|bakery|කෑම|අවන්හල|රෙස්ටුරන්ට්|හෝටල්/i],
  ['salon', /salon|saloon|beauty|spa\b|barber|සැලෝන්|රූපලාවණ්‍ය/i],
  ['one', /\berp\b|webpoint one|manufactur|factory|furniture|multi.?branch business/i],
  ['lms', /\blms\b|learning|tuition|class(es)?\b|school|student|teacher|පන්ති|ඉගෙන|ටියුෂන්/i],
  ['pos', /\bpos\b|point of sale|billing|cashier|පොස්|බිල්/i],
  ['website', /web ?site|web ?development|web ?page|\bweb\b|e-?commerce|online shop|domain|වෙබ්/i],
  ['design', /flyer|poster|design|\b3d\b|logo|brand|ඩිසයින්|පෝස්ටර්|ෆ්ලයර්/i],
  ['mobile', /mobile|\bapps?\b|android|\bios\b|iphone|ඇප්|ජංගම/i],
  ['software', /software|custom system|system ekak|hospital|pharmacy|inventory|crm|සොෆ්ට්වෙයාර්|පද්ධති/i],
  ['trial', /trial|free|demo|nomile|නොමිලේ|ට්‍රයල්|ට්රයල්|ඩෙමෝ/i],
  ['hours', /\bopen\b|hours|closed?\b|weekend|sunday|saturday|welawa|velawa|wela\b|වේලාව|විවෘත|ඉරිදා|සෙනසුරාදා/i],
  ['location', /where|location|address|office|malabe|rajagiriya|koheda|\bkohe\b|ලිපින|කොහෙද|කාර්යාල|ස්ථාන/i],
  ['contact', /contact|phone|call|whatsapp|number|email|mail|ammata|katha|kathakaranna|අංක|දුරකථන|කතා|ඊමේල්|සම්බන්ධ/i],
  ['order', /order|buy|purchase|\bpay|payment|bank|invoice|how to (get|start)|ganna|gannay|ගන්නේ|ගන්න|මිලදී|ගෙවන්|ඕඩර්/i],
  ['about', /about (you|webpoint|your company|the company|us)|who are you|your (company|team)|oyala (gana|kauda|kawda)|\b(ceo|founder|owner)\b|ape gana|webpoint gana|ඔයාලා කවුද|ඔබ කවුද|ආයතනය ගැන|සමාගම ගැන/i],
  ['services', /service|what (do|can) you|offer|monawada karanne|mokakda karanne|සේවා|මොනවද/i],
  ['price', /price|pricing|cost|how much|rate|package|plan|kiyada|keeyada|kiyak|\bgana\b|ganan|මිල|කීය|ගාන|පැකේජ/i],
  ['greeting', /^\s*(hi+|hello|hey|hai|helo|ayubowan|good (morning|afternoon|evening))\b|ආයුබෝවන්|හායි|හෙලෝ/i],
];

function detect(text) {
  const found = INTENTS.filter(([, re]) => has(text, re)).map(([k]) => k);
  return found;
}

// ---------- reusable pieces ----------
const svc = (key) => SERVICES[key];
const planLines = (key) => Object.entries(svc(key).plans)
  .map(([n, p]) => `- **${n}**: **${p.currency || 'USD'} ${fmt(p.amount)}** — ${p.features.slice(0, 3).join(', ')}`).join('\n');
const prod = (key) => catalog.find((p) => p.key === key);
const prodLines = (key) => prod(key).plans
  .map((p) => `- **${p.name}**: **LKR ${fmt(p.monthly)}**/month${p.annual ? ` (LKR ${fmt(p.annual)}/year)` : ''} — ${p.summary}`).join('\n');

const T = {
  greeting: {
    en: "Hi! 👋 I'm WebPoint AI. Ask me about websites, POS systems, prices, free trials or how to contact us.",
    si: 'ආයුබෝවන්! 👋 මම WebPoint AI. වෙබ් අඩවි, POS පද්ධති, මිල ගණන්, නොමිලේ trial හෝ අපිව සම්බන්ධ කරගන්න විදිහ ගැන අහන්න.',
    sl: 'Ayubowan! 👋 Mama WebPoint AI. Websites, POS systems, prices, free trial, contact details gana ona deyak ahanna.',
  },
  thanks: {
    en: "You're welcome! 😊 Anything else I can help with?",
    si: 'ස්තූතියි! 😊 තවත් මොනවා හරි දැනගන්න ඕනද?',
    sl: 'Welcome! 😊 Thawa mokak hari danaganna onada?',
  },
  services: {
    en: `We offer:\n- **Website Development** (from **LKR ${fmt(svc('website').plans.Starter.amount)}**, 48-hour delivery available)\n- **Concept Flyers & 3D Design** (from **USD 20**)\n- **Custom Software** (from **USD 450**)\n- **Mobile Apps** (from **USD 600**)\n- Ready-made systems: **Mint POS, RestoMaster, SalonFlow, Webpoint One ERP, LMS System** with a ${TRIAL_DAYS}-day free trial\n\nSee [Services](/service) and [Systems](/systems).`,
    si: `අපේ සේවා:\n- **වෙබ් අඩවි නිර්මාණය** (**LKR ${fmt(svc('website').plans.Starter.amount)}** සිට, පැය 48න් ලබාදීමත් පුළුවන්)\n- **Flyers සහ 3D Design** (**USD 20** සිට)\n- **Custom Software** (**USD 450** සිට)\n- **Mobile Apps** (**USD 600** සිට)\n- සූදානම් පද්ධති: **Mint POS, RestoMaster, SalonFlow, Webpoint One ERP, LMS System** — දින ${TRIAL_DAYS}ක නොමිලේ trial එකක් සමඟ\n\nබලන්න: [Services](/service), [Systems](/systems).`,
    sl: `Ape services:\n- **Website Development** (**LKR ${fmt(svc('website').plans.Starter.amount)}** idan, paya 48n denna puluwan)\n- **Flyers & 3D Design** (**USD 20** idan)\n- **Custom Software** (**USD 450** idan)\n- **Mobile Apps** (**USD 600** idan)\n- Ready systems: **Mint POS, RestoMaster, SalonFlow, Webpoint One ERP, LMS System** — dawas ${TRIAL_DAYS}ka free trial ekak ekka\n\nBalanna: [Services](/service), [Systems](/systems).`,
  },
  website: {
    en: `**Website Development** plans (one-time):\n${planLines('website')}\n\nIncludes responsive design, SEO and a FREE .lk domain. 48-hour delivery is available. Order from [Services](/service).`,
    si: `**වෙබ් අඩවි** පැකේජ (එක් වරක් ගෙවීම):\n${planLines('website')}\n\nResponsive design, SEO සහ නොමිලේ .lk domain එකක් ඇතුළත්. පැය 48න් ලබාදීමත් පුළුවන්. [Services](/service) පිටුවෙන් ඕඩර් කරන්න.`,
    sl: `**Website** packages (ekaparak gewanna):\n${planLines('website')}\n\nResponsive design, SEO saha FREE .lk domain ekak thiyenawa. Paya 48n hadala denna puluwan. [Services](/service) eken order karanna.`,
  },
  design: {
    en: `**Concept Flyers & 3D Design** plans:\n${planLines('design')}\n\nFilm and concert posters, 3D designs and brand identity. See our work on [Digital solutions](/digital-solution).`,
    si: `**Flyers සහ 3D Design** පැකේජ:\n${planLines('design')}\n\nචිත්‍රපට සහ ප්‍රසංග පෝස්ටර්, 3D designs සහ brand identity. අපේ වැඩ [මෙතනින්](/digital-solution) බලන්න.`,
    sl: `**Flyers & 3D Design** packages:\n${planLines('design')}\n\nFilm, concert posters, 3D designs, branding. Ape wada [methanin](/digital-solution) balanna.`,
  },
  software: {
    en: `**Custom Software** plans:\n${planLines('software')}\n\nWe build systems for any industry (business, healthcare, education, e-commerce, AI and more). See [Systems](/systems).`,
    si: `**Custom Software** පැකේජ:\n${planLines('software')}\n\nව්‍යාපාර, සෞඛ්‍ය, අධ්‍යාපන, e-commerce, AI ඇතුළු ඕනෑම ක්ෂේත්‍රයකට පද්ධති හදනවා. [Systems](/systems) බලන්න.`,
    sl: `**Custom Software** packages:\n${planLines('software')}\n\nBusiness, hospital, school, e-commerce, AI wage ona field ekakata system hadanawa. [Systems](/systems) balanna.`,
  },
  mobile: {
    en: `**Mobile App** plans:\n${planLines('mobile')}\n\niOS and Android, including publishing. Order from [Services](/service).`,
    si: `**Mobile App** පැකේජ:\n${planLines('mobile')}\n\niOS සහ Android දෙකටම, store එකට publish කිරීමත් සමඟ. [Services](/service) බලන්න.`,
    sl: `**Mobile App** packages:\n${planLines('mobile')}\n\niOS, Android dekatama, store ekata publish karala denawa. [Services](/service) balanna.`,
  },
  mint: {
    en: `**Mint POS** — retail & business POS:\n${prodLines('mint-pos')}\n\nEvery plan has selling, stock, customers, reports and an Android register that works offline. ${TRIAL_DAYS}-day free trial with every feature. See [Mint POS](/mint-pos) or [start a trial](/order?product=mint-pos).`,
    si: `**Mint POS** — කඩ සහ ව්‍යාපාර සඳහා POS:\n${prodLines('mint-pos')}\n\nදින ${TRIAL_DAYS}ක නොමිලේ trial එකක් තියෙනවා. [Mint POS](/mint-pos) බලන්න, නැත්නම් [trial එක පටන් ගන්න](/order?product=mint-pos).`,
    sl: `**Mint POS** — shop/business POS:\n${prodLines('mint-pos')}\n\nDawas ${TRIAL_DAYS}ka free trial ekak thiyenawa. [Mint POS](/mint-pos) balanna, nathnam [trial eka start karanna](/order?product=mint-pos).`,
  },
  resto: {
    en: `**RestoMaster** — restaurant management:\n${prodLines('restomaster')}\n\nOne open bill for each table, KOT printing, kitchen screen, recipes and food cost. ${TRIAL_DAYS}-day free trial: [RestoMaster](/restomaster).`,
    si: `**RestoMaster** — අවන්හල් කළමනාකරණය:\n${prodLines('restomaster')}\n\nBilling, KOT print, kitchen display, recipes සහ food cost. දින ${TRIAL_DAYS}ක නොමිලේ trial: [RestoMaster](/restomaster).`,
    sl: `**RestoMaster** — restaurant system eka:\n${prodLines('restomaster')}\n\nBilling, KOT print, kitchen display, recipes, food cost okkoma. Dawas ${TRIAL_DAYS} free trial: [RestoMaster](/restomaster).`,
  },
  salon: {
    en: `**SalonFlow** — salon management:\n${prodLines('salonflow')}\n\nOnline booking, appointments, POS checkout and stock. ${TRIAL_DAYS}-day free trial: [SalonFlow](/salonflow).`,
    si: `**SalonFlow** — සැලෝන් කළමනාකරණය:\n${prodLines('salonflow')}\n\nOnline booking, appointments, POS checkout සහ stock. දින ${TRIAL_DAYS}ක නොමිලේ trial: [SalonFlow](/salonflow).`,
    sl: `**SalonFlow** — salon system eka:\n${prodLines('salonflow')}\n\nOnline booking, appointments, POS checkout, stock. Dawas ${TRIAL_DAYS} free trial: [SalonFlow](/salonflow).`,
  },
  one: {
    en: `**Webpoint One ERP** starts at **LKR ${fmt(prod('webpoint-one').plans[0].monthly)}/month** — 27 connected apps for sales & POS, purchasing, stock, manufacturing, finance, HR & payroll, CRM, delivery and reports, plus restaurant, hotel and hospital suites, for one branch or many. The final price depends on apps, branches and users. See [Webpoint One](/webpoint-one).`,
    si: `**Webpoint One ERP** මාසයට **LKR ${fmt(prod('webpoint-one').plans[0].monthly)}** සිට — sales & POS, manufacturing, inventory, HR & payroll, finance, CRM, delivery, reports ඇතුළු apps 27ක්, branches කිහිපයකට. අවසාන මිල modules සහ users අනුව. [Webpoint One](/webpoint-one) බලන්න.`,
    sl: `**Webpoint One ERP** masakata **LKR ${fmt(prod('webpoint-one').plans[0].monthly)}** idan — sales, POS, manufacturing, stock, HR, payroll, finance, CRM, delivery wage apps 27k, branches godakata. Final price eka modules, users anuwa. [Webpoint One](/webpoint-one) balanna.`,
  },
  lms: {
    en: `**LMS System** starts at **LKR ${fmt(prod('webpoint-lms').plans[0].monthly)}/month** — lessons and videos, tests that mark themselves, assignments, attendance, progress and reports, with separate views for the school office, teachers, students and parents. See [LMS System](/webpoint-lms).`,
    si: `**LMS System** මාසයට **LKR ${fmt(prod('webpoint-lms').plans[0].monthly)}** සිට — පාඩම් සහ videos, ඉබේම ලකුණු දෙන tests, assignments, පැමිණීම, progress සහ reports. [LMS System](/webpoint-lms) බලන්න.`,
    sl: `**LMS System** masakata **LKR ${fmt(prod('webpoint-lms').plans[0].monthly)}** idan — lessons, videos, auto mark wena tests, assignments, attendance, progress, reports. [LMS System](/webpoint-lms) balanna.`,
  },
  pos: {
    en: `Our POS systems (monthly, ${TRIAL_DAYS}-day free trial):\n- **Mint POS** (shops & retail) from **LKR 2,499**\n- **RestoMaster** (restaurants) from **LKR 4,999**\n- **SalonFlow** (salons) from **LKR 5,999**\n- **Webpoint One ERP** from **LKR 10,999**\n\nWe also have an offline desktop POS: [POS System](/pos-system). Tell me your business type and I'll suggest one.`,
    si: `අපේ POS පද්ධති (මාසිකව, දින ${TRIAL_DAYS}ක නොමිලේ trial):\n- **Mint POS** (කඩ/retail) **LKR 2,499** සිට\n- **RestoMaster** (අවන්හල්) **LKR 4,999** සිට\n- **SalonFlow** (සැලෝන්) **LKR 5,999** සිට\n- **Webpoint One ERP** **LKR 10,999** සිට\n\nInternet නැතුව වැඩ කරන desktop POS එකකුත් තියෙනවා: [POS System](/pos-system). ඔයාගේ ව්‍යාපාරය කියන්න, හොඳම එක කියන්නම්.`,
    sl: `Ape POS systems (masakata, dawas ${TRIAL_DAYS} free trial):\n- **Mint POS** (shop/retail) **LKR 2,499** idan\n- **RestoMaster** (restaurant) **LKR 4,999** idan\n- **SalonFlow** (salon) **LKR 5,999** idan\n- **Webpoint One ERP** **LKR 10,999** idan\n\nInternet nathuwa wada karana desktop POS ekakuth thiyenawa: [POS System](/pos-system). Oyage business eka kiyanna, hoda eka kiyannam.`,
  },
  trial: {
    en: `Yes! Every ready-made system (Mint POS, RestoMaster, SalonFlow, Webpoint One, LMS System) has a **${TRIAL_DAYS}-day free trial**. Register free, open [Order](/order), pick the system and plan, and submit. The team sets it up and emails your sign-in details.`,
    si: `ඔව්! හැම සූදානම් පද්ධතියකටම (Mint POS, RestoMaster, SalonFlow, Webpoint One, LMS System) **දින ${TRIAL_DAYS}ක නොමිලේ trial** එකක් තියෙනවා. නොමිලේ register වෙලා [Order](/order) පිටුවේ පද්ධතිය සහ පැකේජය තෝරලා submit කරන්න. අපේ කණ්ඩායම setup කරලා login විස්තර email කරනවා.`,
    sl: `Ow! Hama ready system ekatama (Mint POS, RestoMaster, SalonFlow, Webpoint One, LMS System) **dawas ${TRIAL_DAYS}ka free trial** ekak thiyenawa. Free register wela [Order](/order) page eke system eka saha plan eka thoorala submit karanna. Team eka setup karala login details email karanawa.`,
  },
  contact: {
    en: `You can reach us on:\n- Phone: **070 731 2180** / **071 664 6377**\n- ${WA}\n- Email: **info@webpoint.lk**\n- Office: Jana Jaya City Mall, Rajagiriya, Colombo\n\nOr send a message from [Contact](/contact) — we reply within 24 hours.`,
    si: `අපිව සම්බන්ධ කරගන්න:\n- දුරකථන: **070 731 2180** / **071 664 6377**\n- ${WA}\n- Email: **info@webpoint.lk**\n- කාර්යාලය: Jana Jaya City Mall, රාජගිරිය, කොළඹ\n\n[Contact](/contact) පිටුවෙනුත් පණිවිඩයක් එවන්න පුළුවන් — පැය 24ක් ඇතුළත පිළිතුරු දෙනවා.`,
    sl: `Apiwa contact karanna:\n- Phone: **070 731 2180** / **071 664 6377**\n- ${WA}\n- Email: **info@webpoint.lk**\n- Office: Jana Jaya City Mall, Rajagiriya, Colombo\n\n[Contact](/contact) page eken message ekak dannath puluwan — paya 24n reply karanawa.`,
  },
  hours: {
    en: 'Our office hours: **Monday–Friday 9:00 AM – 6:00 PM**, **Saturday 9:00 AM – 1:00 PM**, Sunday closed. I (WebPoint AI) am here 24/7.',
    si: 'කාර්යාල වේලාව: **සඳුදා–සිකුරාදා පෙ.ව. 9:00 – ප.ව. 6:00**, **සෙනසුරාදා පෙ.ව. 9:00 – ප.ව. 1:00**, ඉරිදා වසා ඇත. මම (WebPoint AI) පැය 24ම ඉන්නවා.',
    sl: 'Office welawa: **Monday–Friday 9:00 AM – 6:00 PM**, **Saturday 9:00 AM – 1:00 PM**, Sunday close. Mama (WebPoint AI) paya 24ma innawa.',
  },
  location: {
    en: 'Our office is at **Jana Jaya City Mall, Rajagiriya, Colombo**, Sri Lanka. The map is on [Contact](/contact).',
    si: 'අපේ කාර්යාලය **Jana Jaya City Mall, රාජගිරිය, කොළඹ**. සිතියම [Contact](/contact) පිටුවේ තියෙනවා.',
    sl: 'Ape office eka **Jana Jaya City Mall, Rajagiriya, Colombo**. Map eka [Contact](/contact) page eke thiyenawa.',
  },
  order: {
    en: `How to order:\n- **Systems** (Mint POS, RestoMaster…): open [Order](/order), choose the system and plan — starts with a ${TRIAL_DAYS}-day free trial.\n- **Services** (website, design, software, apps): pick a plan on [Services](/service) and submit. You get an invoice right away and the team confirms the final quote. Payment can be made by **bank transfer**.\n\nYou'll need a free account: [Register](/register).`,
    si: `ඕඩර් කරන විදිහ:\n- **පද්ධති** (Mint POS, RestoMaster…): [Order](/order) පිටුවේ පද්ධතිය සහ පැකේජය තෝරන්න — දින ${TRIAL_DAYS}ක නොමිලේ trial එකකින් පටන් ගන්නවා.\n- **සේවා** (වෙබ් අඩවි, design, software, apps): [Services](/service) පිටුවේ පැකේජයක් තෝරලා submit කරන්න. Invoice එක එවෙලේම ලැබෙනවා, අවසාන මිල කණ්ඩායම තහවුරු කරනවා. **Bank transfer** මගින් ගෙවන්න පුළුවන්.\n\nනොමිලේ account එකක් ඕනේ: [Register](/register).`,
    sl: `Order karana widiha:\n- **Systems** (Mint POS, RestoMaster…): [Order](/order) page eke system eka, plan eka thoorala — dawas ${TRIAL_DAYS} free trial ekakin patan gannawa.\n- **Services** (website, design, software, apps): [Services](/service) eke plan ekak thoorala submit karanna. Invoice eka ewelema enawa, final price eka team eka confirm karanawa. **Bank transfer** walin gewanna puluwan.\n\nFree account ekak ona: [Register](/register).`,
  },
  about: {
    en: 'WebPoint.lk is a Sri Lankan software and digital solutions company founded in **2020** in Colombo, now based at Jana Jaya City Mall, Rajagiriya, Colombo. We have delivered 50+ projects, grown to a 15+ member team, serve international clients and won the **Best Tech Startup Award 2024**. CEO & Lead Developer: **Buddhika Kaveeja**. More on [About](/about).',
    si: 'WebPoint.lk කියන්නේ **2020** දී කොළඹ ආරම්භ කළ ශ්‍රී ලාංකීය software සහ digital solutions සමාගමක්. දැන් කාර්යාලය රාජගිරියේ Jana Jaya City Mall එකේ. ව්‍යාපෘති 50+ක්, 15+ක කණ්ඩායමක්, විදේශීය ගනුදෙනුකරුවන් සහ **Best Tech Startup Award 2024**. CEO සහ Lead Developer: **බුද්ධික කවීජ**. වැඩි විස්තර: [About](/about).',
    sl: 'WebPoint.lk kiyanne **2020** Colombo wala patan gaththa Sri Lankan software company ekak. Dan office eka Rajagiriya Jana Jaya City Mall eke. Projects 50+, team eka 15+, foreign clients, **Best Tech Startup Award 2024** labuna. CEO & Lead Developer: **Buddhika Kaveeja**. Wadi wisthara: [About](/about).',
  },
  price: null, // built from the topics below
  unknown: {
    en: `I can help with our services, systems, prices, free trials, ordering and contact details. For anything else, the team is happy to help on ${WA} or **info@webpoint.lk**.`,
    si: `අපේ සේවා, පද්ධති, මිල ගණන්, නොමිලේ trial, ඕඩර් කිරීම සහ සම්බන්ධතා විස්තර ගැන මට උදව් කරන්න පුළුවන්. වෙනත් දෙයක් නම් ${WA} හෝ **info@webpoint.lk** හරහා අපේ කණ්ඩායමෙන් අහන්න.`,
    sl: `Ape services, systems, prices, free trial, order karana widiha, contact details gana mata kiyanna puluwan. Wena deyak nam ${WA} eken hari **info@webpoint.lk** ekata hari team eken ahanna.`,
  },
};

const PRICE = {
  en: () => `Our main prices:\n- **Websites** from **LKR ${fmt(svc('website').plans.Starter.amount)}**\n- **Flyers & 3D design** from **USD 20**\n- **Custom software** from **USD 450**\n- **Mobile apps** from **USD 600**\n- **POS systems** from **LKR 2,499/month** (Mint POS)\n\nAsk me about any one for the full plan list, or see [Services](/service).`,
  si: () => `ප්‍රධාන මිල ගණන්:\n- **වෙබ් අඩවි** **LKR ${fmt(svc('website').plans.Starter.amount)}** සිට\n- **Flyers සහ 3D design** **USD 20** සිට\n- **Custom software** **USD 450** සිට\n- **Mobile apps** **USD 600** සිට\n- **POS පද්ධති** මාසයට **LKR 2,499** සිට (Mint POS)\n\nඕනෑම එකක සම්පූර්ණ පැකේජ ලැයිස්තුව මගෙන් අහන්න, නැත්නම් [Services](/service) බලන්න.`,
  sl: () => `Main prices:\n- **Websites** **LKR ${fmt(svc('website').plans.Starter.amount)}** idan\n- **Flyers & 3D design** **USD 20** idan\n- **Custom software** **USD 450** idan\n- **Mobile apps** **USD 600** idan\n- **POS systems** masakata **LKR 2,499** idan (Mint POS)\n\nOna ekaka full packages list eka mangen ahanna, nathnam [Services](/service) balanna.`,
};

const TOPICS = ['mint', 'resto', 'salon', 'one', 'lms', 'website', 'design', 'mobile', 'software', 'pos'];
const EXTRAS = ['trial', 'order', 'contact', 'hours', 'location', 'about', 'services'];

/** Builds a reply to the last visitor message (uses earlier messages for language and topic). */
function fallbackReply(messages) {
  const users = messages.filter((m) => m.role === 'user');
  const text = users[users.length - 1]?.content || '';
  // Short answers like "2 branches" keep the language of the conversation
  const lang = 'en'; // the assistant chats in English only (it still understands Sinhala/Singlish keywords)
  let found = detect(text);

  // Sales consultant: ask about the business, then recommend one best-fit plan
  const infoOnly = found.some((k) => EXTRAS.includes(k) && k !== 'services') && !found.some((k) => TOPICS.includes(k));
  const inSalesChat = users.length > 1 && salesHint(text);
  if (!infoOnly || inSalesChat || /expensive|mila wadi|ganan wadi|discount|මිල වැඩි/i.test(text)) {
    const sale = salesReply(messages, lang, detect);
    if (sale) return sale;
  }
  // "How much is it?" after talking about a topic → reuse the earlier topic
  if (!found.some((k) => TOPICS.includes(k)) && found.includes('price') && users.length > 1) {
    const earlier = detect(users[users.length - 2].content).filter((k) => TOPICS.includes(k));
    if (earlier.length) found = [...earlier, ...found];
  }

  const parts = [];
  const topics = found.filter((k) => TOPICS.includes(k));
  // "pos" is the overview; drop it when a specific POS product was named
  const named = topics.filter((k) => !(k === 'pos' && topics.some((t) => ['mint', 'resto', 'salon', 'one'].includes(t))));
  named.slice(0, 2).forEach((k) => parts.push(T[k][lang]));
  // Asked about a service or system → answer only about that, nothing extra.
  // Otherwise answer the question that was asked; company background only when it's the only thing asked.
  if (!named.length) {
    let extras = found.filter((k) => EXTRAS.includes(k));
    if (extras.length > 1) extras = extras.filter((k) => k !== 'about');
    extras.slice(0, 2).forEach((k) => parts.push(T[k][lang]));
  }
  if (!parts.length && found.includes('price')) parts.push(PRICE[lang]());
  if (!parts.length && found.includes('thanks')) parts.push(T.thanks[lang]);
  if (!parts.length && found.includes('greeting')) parts.push(T.greeting[lang]);
  if (!parts.length) parts.push(T.unknown[lang]);
  return parts.join('\n\n');
}

module.exports = { fallbackReply, language, detect };
