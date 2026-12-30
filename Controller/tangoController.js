// Tango Product: investors, stock, shops, delivery routes and reports
const bcrypt = require('bcryptjs');
const { isValidObjectId } = require('mongoose');
const T = require('../models/Tango');
const { signTango } = require('../middleware/tangoAuth');
const { today, isDay, addDays } = require('../utils/localDay');
const R = require('../utils/tangoRules');
const { round2 } = R;

class Stop extends Error { constructor(message, code = 'bad', status = 400, more = {}) { super(message); Object.assign(this, { code, status, more }); } }
const stop = (...a) => { throw new Stop(...a); };
exports.wrap = (fn) => async (req, res, next) => {
  try { res.json({ success: true, ...(await fn(req)) }); } catch (e) {
    if (e instanceof Stop) return res.status(e.status).json({ success: false, code: e.code, message: e.message, ...e.more });
    return next(e);
  }
};

// ── Reading what was typed ──
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const need = (v, what, max = 80) => str(v, max) || stop(`Type the ${what}.`, 'missing');
const money = (v, what = 'amount', zero = false) => { const n = typeof v === 'string' && !v.trim() ? NaN : round2(v); return Number.isFinite(n) && n <= 1e9 && (zero ? n >= 0 : n > 0) && v !== null && v !== true && !Array.isArray(v) ? n : stop(`Type a correct ${what}.`, 'amount'); };
const pastDay = (v) => { const d = v || today(); return isDay(d) && d <= today() ? d : stop('Choose today or an earlier day.', 'day'); };
const oid = (v, what) => (typeof v === 'string' && isValidObjectId(v) ? v : stop(`Choose the ${what}.`, 'missing'));
const find = async (M, id, what, more = {}) => (await M.findOne({ _id: oid(id, what), ...more })) || stop(`That ${what} was not found.`, 'gone', 404);
const reqId = (v) => (typeof v === 'string' && /^[\w-]{8,60}$/.test(v) ? v : stop('Please refresh the page and try again.'));
const range = (q) => { const to = q.to || today(); const from = q.from || `${to.slice(0, 7)}-01`; if (!isDay(from) || !isDay(to) || from > to || addDays(from, 400) < to) stop('Choose a start day before the end day, up to 400 days.'); return { from, to, day: { $gte: from, $lte: to } }; };
const twice = (e) => e.code === 11000;
const sum = (list, f) => round2(list.reduce((s, x) => s + f(x), 0));

// ── Log in ──
const tries = new Map(); const NOBODY = bcrypt.hashSync('nobody', 10);
exports.login = async (req) => {
  const username = str(req.body?.username, 60).toLowerCase(); const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : ''; const role = req.body?.role;
  if (!username || !password || !['investor', 'employee'].includes(role)) stop('Type your username and password.', 'missing');
  const now = Date.now(); if (tries.size > 5000) for (const [k, v] of tries) if (now - v.at > 9e5) tries.delete(k);
  let t = tries.get(username); if (!t || now - t.at > 9e5) { t = { at: now, n: 0 }; tries.set(username, t); }
  if (t.n >= 8) stop('Too many wrong tries. Wait 15 minutes and try again.', 'wait', 429);
  t.n += 1;
  const p = await T.Person.findOne({ username, role }).select('+password');
  const right = await bcrypt.compare(password, p?.password || NOBODY);
  if (!p || !right || !p.active) stop('The username or password is not correct.', 'wrong', 401);
  tries.delete(username);
  return { token: signTango(p), person: { name: p.name, role: p.role } };
};
const goodPassword = (v) => (typeof v === 'string' && v.length >= 8 && v.length <= 72 ? v : stop('Use a password with 8 or more characters.', 'password'));
exports.changePassword = async (req) => {
  const p = await T.Person.findById(req.person._id).select('+password');
  if (!(await bcrypt.compare(String(req.body?.current || ''), p.password))) stop('Your current password is not correct.', 'wrong');
  p.password = await bcrypt.hash(goodPassword(req.body?.password), 10); p.session += 1; await p.save();
  return { token: signTango(p) };
};

// ── Shared pieces ──
const sizeName = (i) => (i.kind === 'loose' ? 'Loose, by kilo' : `${i.grams} g packet`);
const viewItem = (i, products, full) => { const p = products.find((x) => String(x._id) === String(i.product)); return {
  id: String(i._id), product: String(i.product), name: p?.name || '', nameSi: p?.nameSi || '', kind: i.kind, grams: i.grams, size: sizeName(i), price: i.price, stock: R.fromUnits(i, i.stock), active: i.active && p?.active !== false,
  ...(full ? { cost: i.cost, low: R.fromUnits(i, i.low), isLow: i.active && i.stock <= i.low } : {}) }; };
const debts = async (shops) => {
  const m = shops ? { shop: { $in: shops } } : {};
  const [a, b] = await Promise.all([T.Sale.aggregate([{ $match: { ...m, state: 'ok' } }, { $group: { _id: '$shop', n: { $sum: '$credit' } } }]), T.Payment.aggregate([{ $match: { ...m, state: 'ok' } }, { $group: { _id: '$shop', n: { $sum: '$amount' } } }])]);
  const o = {}; for (const x of a) o[x._id] = x.n; for (const x of b) o[x._id] = (o[x._id] || 0) - x.n; for (const k in o) o[k] = round2(o[k]); return o;
};
const viewShop = (s, owes) => ({ id: String(s._id), name: s.name, owner: s.owner, phone: s.phone, area: s.area, address: s.address, active: s.active, owes: owes[s._id] || 0 });
const viewRoute = (r, day) => ({ id: String(r._id), name: r.name, area: r.area, days: r.days, everyWeeks: r.everyWeeks, startDay: r.startDay, shops: r.shops.map(String), employees: r.employees.map(String), vehicle: r.vehicle ? String(r.vehicle) : '', active: r.active, today: R.runsOn(r, day), next: r.active ? R.nextRun(r, day) : null });
const viewSale = (s, full) => ({ id: String(s._id), shop: String(s.shop), day: s.day, at: s.createdAt, by: s.by, total: s.total, cash: s.cash, credit: s.credit, state: s.state, cancelledBy: s.cancelledBy,
  lines: s.lines.map((l) => ({ item: String(l.item), name: l.name, size: l.size, kind: l.kind, qty: R.fromUnits(l, l.units), total: l.total, ...(full ? { cost: l.cost } : {}) })) });
const viewPay = (p) => ({ id: String(p._id), shop: String(p.shop), day: p.day, at: p.createdAt, by: p.by, amount: p.amount, state: p.state });
// Packets, kilos and money for a list of sales
const count = (sales, payments = []) => ({
  packets: sales.reduce((s, x) => s + x.lines.reduce((a, l) => a + (l.kind === 'packet' ? l.units : 0), 0), 0), kilos: Math.round(sales.reduce((s, x) => s + x.lines.reduce((a, l) => a + R.gramsOf(l, l.units), 0), 0)) / 1000,
  total: sum(sales, (x) => x.total), cash: sum(sales, (x) => x.cash), credit: sum(sales, (x) => x.credit), collected: sum(payments, (x) => x.amount), shops: new Set(sales.map((x) => String(x.shop))).size,
});

// Saves a sale and takes the goods from stock. If any size runs out, everything is put back.
const makeSale = async ({ b, shop, day, by, employee, route }) => {
  const requestId = reqId(b.requestId); const old = await T.Sale.findOne({ requestId }); if (old) return old;
  const want = new Map(); for (const l of Array.isArray(b.lines) ? b.lines.slice(0, 100) : []) { if (Number(l?.qty) === 0) continue; const id = oid(l?.item, 'goods'); if (want.has(id)) stop('The same goods are listed twice.'); want.set(id, l.qty); }
  if (!want.size) stop('Add the goods you gave to the shop.', 'empty');
  const items = await T.Item.find({ _id: { $in: [...want.keys()] }, active: true }); const products = await T.Product.find({ _id: { $in: items.map((i) => i.product) }, active: true });
  const lines = [...want].map(([id, qty]) => {
    const i = items.find((x) => String(x._id) === id); const p = i && products.find((x) => String(x._id) === String(i.product)); if (!p) stop('Some goods are no longer sold. Refresh and try again.', 'gone');
    const units = R.toUnits(i, qty); if (!units) stop('Type whole packets, or kilos for loose goods.', 'amount');
    return { item: i._id, name: p.name, size: sizeName(i), kind: i.kind, grams: i.grams, units, price: i.price, cost: i.cost, total: R.worth(i, units, i.price) };
  });
  const total = sum(lines, (l) => l.total); const cash = money(b.cash ?? 0, 'cash amount', true); if (cash > total) stop('The cash is more than the total.', 'cash');
  let sale;
  try { sale = await T.Sale.create({ requestId, shop: shop._id, route, day, lines, total, cash, credit: round2(total - cash), employee, by }); } catch (e) { if (twice(e)) return T.Sale.findOne({ requestId }); throw e; }
  const taken = [];
  const undo = async () => { await Promise.all(taken.map((l) => T.Item.updateOne({ _id: l.item }, { $inc: { stock: l.units } }))); await T.Sale.deleteOne({ _id: sale._id }); };
  try {
    for (const l of lines) {
      const r = await T.Item.updateOne({ _id: l.item, stock: { $gte: l.units } }, { $inc: { stock: -l.units } });
      if (!r.modifiedCount) { const i = await T.Item.findById(l.item); stop(`Not enough ${l.name} (${l.size}). In stock: ${R.fromUnits(l, i.stock)}.`, 'stock', 409, { item: String(l.item), left: R.fromUnits(l, i.stock) }); }
      taken.push(l);
    }
    await T.Move.insertMany(lines.map((l) => ({ item: l.item, units: -l.units, reason: 'sold', cost: l.cost, day, by, sale: sale._id })));
    sale.state = 'ok'; await sale.save(); return sale;
  } catch (e) { await undo(); await T.Move.deleteMany({ sale: sale._id }); throw e; }
};
const cancelSale = async (filter, by) => {
  const s = await T.Sale.findOne({ ...filter, state: 'ok' }) || stop('This sale was not found or is already cancelled.', 'gone', 404);
  if (s.credit > 0 && ((await debts([s.shop]))[s.shop] || 0) < s.credit) stop('The shop has already paid some of this credit. Cancel that payment first.', 'paid', 409);
  const done = await T.Sale.updateOne({ _id: s._id, state: 'ok' }, { state: 'cancelled', cancelledBy: by }); if (!done.modifiedCount) stop('This sale is already cancelled.', 'gone', 409);
  await Promise.all(s.lines.map((l) => T.Item.updateOne({ _id: l.item }, { $inc: { stock: l.units } })));
  await T.Move.insertMany(s.lines.map((l) => ({ item: l.item, units: l.units, reason: 'sale cancelled', cost: l.cost, day: today(), by, sale: s._id })));
  return {};
};
const takePayment = async ({ b, shop, day, by, employee }) => {
  const requestId = reqId(b.requestId); if (await T.Payment.exists({ requestId })) return {};
  const amount = money(b.amount); const owes = (await debts([shop._id]))[shop._id] || 0; if (amount > owes) stop(`This shop owes LKR ${owes}.`, 'owes', 400, { owes });
  let p; try { p = await T.Payment.create({ requestId, shop: shop._id, amount, day, by, employee }); } catch (e) { if (twice(e)) return {}; throw e; }
  if (((await debts([shop._id]))[shop._id] || 0) < 0) { await T.Payment.deleteOne({ _id: p._id }); stop('This shop was paid up a moment ago. Refresh and check.', 'owes', 409); }
  return {};
};
const shopData = (b) => ({ name: need(b?.name, 'shop name', 100), owner: str(b?.owner, 80), phone: str(b?.phone, 30), area: str(b?.area, 80), address: str(b?.address) });

// ── Employee ──
const myRoutes = (p) => T.Route.find({ employees: p._id, active: true }).sort('name');
const myShopIds = async (p) => [...new Set([...(await myRoutes(p)).flatMap((r) => r.shops.map(String)), ...(await T.Shop.find({ addedBy: p._id }).select('_id')).map((s) => String(s._id))])];
const myShop = async (req) => { const s = await find(T.Shop, req.body?.shop, 'shop', { active: true }); if (!(await myShopIds(req.person)).includes(String(s._id))) stop('This shop is not on your route.', 'gone', 403); return s; };
exports.work = async (req) => {
  const day = today(); const me = req.person; const [routes, ids, products, items, sales, payments] = await Promise.all([myRoutes(me), myShopIds(me), T.Product.find(), T.Item.find({ active: true }).sort('kind grams'), T.Sale.find({ employee: me._id, day, state: 'ok' }).sort('-createdAt'), T.Payment.find({ employee: me._id, day, state: 'ok' }).sort('-createdAt')]);
  const shops = await T.Shop.find({ _id: { $in: ids }, active: true }).sort('name'); const owes = await debts(shops.map((s) => s._id)); const vehicles = await T.Vehicle.find({ _id: { $in: routes.map((r) => r.vehicle).filter(Boolean) } });
  return { day, name: me.name, items: items.map((i) => viewItem(i, products)).filter((i) => i.active), shops: shops.map((s) => viewShop(s, owes)),
    routes: routes.map((r) => ({ ...viewRoute(r, day), employees: undefined, vehicle: vehicles.find((v) => String(v._id) === String(r.vehicle))?.number || '' })), sales: sales.map((s) => viewSale(s)), payments: payments.map(viewPay), totals: count(sales, payments) };
};
exports.workShop = async (req) => {
  const d = shopData(req.body); let route; if (req.body?.route) route = await find(T.Route, req.body.route, 'route', { employees: req.person._id, active: true });
  const s = await T.Shop.create({ ...d, addedBy: req.person._id }); if (route) await T.Route.updateOne({ _id: route._id }, { $addToSet: { shops: s._id } });
  return { id: String(s._id) };
};
exports.workSale = async (req) => { const shop = await myShop(req); const r = (await myRoutes(req.person)).find((x) => x.shops.some((s) => String(s) === String(shop._id))); return { sale: viewSale(await makeSale({ b: req.body, shop, day: today(), by: req.person.name, employee: req.person._id, route: r?._id })) }; };
exports.workCancel = (req) => cancelSale({ _id: oid(req.params.id, 'sale'), employee: req.person._id, day: today() }, req.person.name);
exports.workPayment = async (req) => takePayment({ b: req.body, shop: await myShop(req), day: today(), by: req.person.name, employee: req.person._id });

// ── Investor ──
const investorView = async (id) => {
  const day = today(); const [inv, asks, pays] = await Promise.all([T.Investment.find({ investor: id, status: { $ne: 'cancelled' } }).sort('startDay'), T.Ask.find({ investor: id }).sort('-createdAt').limit(30), T.Payout.find({ investor: id }).sort('-day -createdAt')]);
  const investments = inv.map((i) => R.viewInvestment(i, day)); const active = investments.filter((i) => i.status === 'active'); const paid = sum(pays.filter((p) => p.state === 'ok'), (p) => p.amount); const earned = sum(investments, (i) => i.earned);
  return { day, investments, invested: sum(active, (i) => i.amount), monthly: sum(active, (i) => i.perPeriod), earned, paid, balance: round2(earned - paid), next: active.map((i) => i.nextDay).sort()[0] || null,
    asks: asks.map((a) => ({ id: String(a._id), amount: a.amount, note: a.note, status: a.status, answer: a.answer, at: a.createdAt })), payouts: pays.map((p) => ({ id: String(p._id), amount: p.amount, day: p.day, note: p.note, state: p.state })) };
};
exports.investor = async (req) => { const v = await investorView(req.person._id); return { name: req.person.name, rules: R.RULES, ...v, payouts: v.payouts.filter((p) => p.state === 'ok') }; };
exports.ask = async (req) => {
  const amount = money(req.body?.amount); if (await T.Ask.countDocuments({ investor: req.person._id, status: 'waiting' }) >= 3) stop('You already have 3 requests waiting.');
  await T.Ask.create({ investor: req.person._id, amount, note: str(req.body?.note) }); return {};
};
exports.unask = async (req) => { const r = await T.Ask.updateOne({ _id: oid(req.params.id, 'request'), investor: req.person._id, status: 'waiting' }, { status: 'withdrawn' }); if (!r.modifiedCount) stop('This request was already answered.', 'gone', 409); return {}; };

// ── Admin: people ──
exports.people = async () => ({ people: (await T.Person.find().sort('name')).map((p) => ({ id: String(p._id), role: p.role, name: p.name, username: p.username, phone: p.phone, note: p.note, active: p.active })) });
exports.savePerson = async (req) => {
  const b = req.body || {}; const p = req.params.id ? await find(T.Person, req.params.id, 'person') : new T.Person({ role: ['investor', 'employee'].includes(b.role) ? b.role : stop('Choose investor or employee.') });
  p.name = need(b.name, 'name'); p.phone = str(b.phone, 30); p.note = str(b.note, 300); const u = str(b.username, 40).toLowerCase(); if (!/^[a-z0-9._-]{3,40}$/.test(u)) stop('Use 3 or more letters or numbers for the username, with no spaces.'); p.username = u;
  if (b.password || p.isNew) { p.password = await bcrypt.hash(goodPassword(b.password), 10); if (!p.isNew) p.session += 1; }
  if (typeof b.active === 'boolean') { if (p.active && !b.active) p.session += 1; p.active = b.active; }
  try { await p.save(); } catch (e) { if (twice(e)) stop('That username is already used. Choose another.', 'taken', 409); throw e; }
  return { id: String(p._id) };
};

// ── Admin: products and stock ──
exports.basics = async () => {
  const day = today(); const [products, items, shops, routes, vehicles, people, owes, waiting] = await Promise.all([T.Product.find().sort('name'), T.Item.find().sort('kind grams'), T.Shop.find().sort('name'), T.Route.find().sort('name'), T.Vehicle.find().sort('number'), T.Person.find({ role: 'employee' }).sort('name'), debts(), T.Ask.countDocuments({ status: 'waiting' })]);
  return { day, waiting, products: products.map((p) => ({ id: String(p._id), name: p.name, nameSi: p.nameSi, active: p.active })), items: items.map((i) => viewItem(i, products, true)), shops: shops.map((s) => viewShop(s, owes)), routes: routes.map((r) => viewRoute(r, day)),
    vehicles: vehicles.map((v) => ({ id: String(v._id), number: v.number, about: v.about, active: v.active })), employees: people.map((p) => ({ id: String(p._id), name: p.name, active: p.active })) };
};
const on = (doc, b) => { if (typeof b.active === 'boolean') doc.active = b.active; };
exports.saveProduct = async (req) => { const b = req.body || {}; const p = req.params.id ? await find(T.Product, req.params.id, 'product') : new T.Product(); p.name = need(b.name, 'product name'); p.nameSi = str(b.nameSi, 80); on(p, b); await p.save(); return { id: String(p._id) }; };
exports.saveItem = async (req) => {
  const b = req.body || {}; let i;
  if (req.params.id) i = await find(T.Item, req.params.id, 'size');
  else {
    const p = await find(T.Product, b.product, 'product'); const kind = b.kind === 'loose' ? 'loose' : 'packet'; const grams = kind === 'loose' ? 0 : Number(b.grams); if (kind === 'packet' && !(grams > 0 && grams <= 50000)) stop('Type the grams in one packet.');
    if (await T.Item.exists({ product: p._id, kind, grams })) stop('This product already has that size.', 'taken', 409); i = new T.Item({ product: p._id, kind, grams });
  }
  i.price = money(b.price, 'price'); i.cost = money(b.cost, 'cost', true); const low = R.toUnits(i, b.low || 0); if (low === null) stop('Type a correct low stock number.'); i.low = low; on(i, b); await i.save(); return { id: String(i._id) };
};
const OUT = ['damaged', 'expired', 'sample', 'own use']; exports.OUT = OUT;
exports.stock = async (req) => {
  const b = req.body || {}; const requestId = reqId(b.requestId); if (await T.Move.exists({ requestId })) return {};
  const i = await find(T.Item, b.item, 'goods'); const u = R.toUnits(i, b.qty); if (u === null || (!u && b.reason !== 'counted') || b.qty === '' || b.qty === null) stop('Type whole packets, or kilos for loose goods.', 'amount');
  let units; if (b.reason === 'made') units = u; else if (OUT.includes(b.reason)) units = -u; else if (b.reason === 'counted') units = u - i.stock; else stop('Choose a reason.');
  if (!units) return {}; const day = pastDay(b.day);
  let m; try { m = await T.Move.create({ requestId, item: i._id, units, reason: b.reason, cost: i.cost, day, note: str(b.note), by: 'Admin' }); } catch (e) { if (twice(e)) return {}; throw e; }
  const r = await T.Item.updateOne({ _id: i._id, stock: b.reason === 'counted' ? i.stock : { $gte: units < 0 ? -units : 0 } }, { $inc: { stock: units } });
  if (!r.modifiedCount) { await T.Move.deleteOne({ _id: m._id }); stop(b.reason === 'counted' ? 'The stock changed while you were counting. Try again.' : `Only ${R.fromUnits(i, i.stock)} in stock.`, 'stock', 409); }
  return {};
};
exports.moves = async (req) => { const q = req.query.item ? { item: oid(req.query.item, 'goods') } : {}; const [list, items] = await Promise.all([T.Move.find(q).sort('-createdAt').limit(200), T.Item.find()]); const at = new Map(items.map((i) => [String(i._id), i])); return { moves: list.map((m) => ({ id: String(m._id), item: String(m.item), qty: R.fromUnits(at.get(String(m.item)) || {}, m.units), reason: m.reason, day: m.day, at: m.createdAt, note: m.note, by: m.by })) }; };

// ── Admin: shops, vehicles, routes ──
exports.saveShop = async (req) => { const s = req.params.id ? await find(T.Shop, req.params.id, 'shop') : new T.Shop(); s.set(shopData(req.body)); on(s, req.body); await s.save(); return { id: String(s._id) }; };
exports.saveVehicle = async (req) => { const b = req.body || {}; const v = req.params.id ? await find(T.Vehicle, req.params.id, 'vehicle') : new T.Vehicle(); v.number = need(b.number, 'vehicle number', 30); v.about = str(b.about, 80); on(v, b); await v.save(); return { id: String(v._id) }; };
exports.saveRoute = async (req) => {
  const b = req.body || {}; const r = req.params.id ? await find(T.Route, req.params.id, 'route') : new T.Route(); const ids = (l, w) => [...new Set((Array.isArray(l) ? l : []).slice(0, 500).map((x) => oid(x, w)))];
  r.name = need(b.name, 'route name'); r.area = str(b.area, 120); r.days = [...new Set((Array.isArray(b.days) ? b.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(); if (!r.days.length) stop('Choose at least one delivery day.');
  r.everyWeeks = [1, 2, 3, 4].includes(b.everyWeeks) ? b.everyWeeks : 1; r.startDay = isDay(b.startDay) ? b.startDay : today(); const shops = ids(b.shops, 'shop'), staff = ids(b.employees, 'employee');
  if (await T.Shop.countDocuments({ _id: { $in: shops } }) !== shops.length) stop('One of the shops was not found.', 'gone'); if (await T.Person.countDocuments({ _id: { $in: staff }, role: 'employee' }) !== staff.length) stop('One of the employees was not found.', 'gone');
  r.shops = shops; r.employees = staff; r.vehicle = b.vehicle ? (await find(T.Vehicle, b.vehicle, 'vehicle'))._id : undefined; on(r, b); await r.save(); return { id: String(r._id) };
};

// ── Admin: sales and money ──
exports.sales = async (req) => {
  const { from, to, day } = range(req.query); const q = { day, ...(req.query.shop ? { shop: oid(req.query.shop, 'shop') } : {}) };
  const [s, p] = await Promise.all([T.Sale.find({ ...q, state: { $ne: 'saving' } }).sort('-day -createdAt').limit(1000), T.Payment.find(q).sort('-day -createdAt').limit(1000)]);
  return { from, to, sales: s.map((x) => viewSale(x, true)), payments: p.map(viewPay), totals: count(s.filter((x) => x.state === 'ok'), p.filter((x) => x.state === 'ok')) };
};
exports.addSale = async (req) => ({ sale: viewSale(await makeSale({ b: req.body || {}, shop: await find(T.Shop, req.body?.shop, 'shop', { active: true }), day: pastDay(req.body?.day), by: 'Admin' })) });
exports.cancelSale = (req) => cancelSale({ _id: oid(req.params.id, 'sale') }, 'Admin');
exports.addPayment = async (req) => takePayment({ b: req.body || {}, shop: await find(T.Shop, req.body?.shop, 'shop'), day: pastDay(req.body?.day), by: 'Admin' });
const cancel = (M, what) => async (req) => { const r = await M.updateOne({ _id: oid(req.params.id, what), state: 'ok' }, { state: 'cancelled', ...(M === T.Payment ? { cancelledBy: 'Admin' } : {}) }); if (!r.modifiedCount) stop(`This ${what} is already cancelled.`, 'gone', 409); return {}; };
exports.cancelPayment = cancel(T.Payment, 'payment');
const EXPENSES = ['Fuel', 'Salary', 'Vehicle repair', 'Tax', 'Electricity and rent', 'Packing', 'Other'];
exports.expenses = async (req) => { const { from, to, day } = range(req.query); const l = await T.Expense.find({ day }).sort('-day -createdAt'); return { from, to, types: EXPENSES, total: sum(l.filter((x) => x.state === 'ok'), (x) => x.amount), expenses: l.map((x) => ({ id: String(x._id), type: x.type, amount: x.amount, day: x.day, note: x.note, state: x.state })) }; };
exports.addExpense = async (req) => { const b = req.body || {}; if (!EXPENSES.includes(b.type)) stop('Choose the type.'); try { await T.Expense.create({ requestId: reqId(b.requestId), type: b.type, amount: money(b.amount), day: pastDay(b.day), note: str(b.note) }); } catch (e) { if (!twice(e)) throw e; } return {}; };
exports.cancelExpense = cancel(T.Expense, 'expense');

// ── Admin: investors ──
exports.investors = async () => { const list = await T.Person.find({ role: 'investor' }).sort('name'); return { day: today(), rules: R.RULES, investors: await Promise.all(list.map(async (p) => ({ id: String(p._id), name: p.name, username: p.username, phone: p.phone, note: p.note, active: p.active, ...(await investorView(p._id)) }))) }; };
const invest = async (b, investor, amount, requestId) => {
  const rate = b.rate === undefined || b.rate === '' ? R.RULES.rate : Number(b.rate); if (!(rate >= 0 && rate <= 100)) stop('Type a profit rate from 0 to 100.');
  try { await T.Investment.create({ requestId, investor, amount, rate, startDay: pastDay(b.day), note: str(b.note) }); } catch (e) { if (!twice(e)) throw e; } return {};
};
exports.addInvestment = async (req) => { const b = req.body || {}; const p = await find(T.Person, b.investor, 'investor', { role: 'investor' }); return invest(b, p._id, money(b.amount), reqId(b.requestId)); };
exports.answerAsk = async (req) => {
  const b = req.body || {}; const a = await find(T.Ask, req.params.id, 'request'); if (a.status !== 'waiting') stop('This request was already answered.', 'gone', 409);
  if (b.accept) { await invest(b, a.investor, money(b.amount ?? a.amount), `ask-${a._id}`); }
  await T.Ask.updateOne({ _id: a._id, status: 'waiting' }, { status: b.accept ? 'accepted' : 'declined', answer: str(b.answer) }); return {};
};
exports.returnInvestment = async (req) => {
  const i = await find(T.Investment, req.params.id, 'investment'); const day = pastDay(req.body?.day); const until = R.heldUntil(i.startDay); if (day < until) stop(`This money is held until ${until}.`, 'held', 409);
  const r = await T.Investment.updateOne({ _id: i._id, status: 'active' }, { status: 'returned', endDay: day }); if (!r.modifiedCount) stop('This investment is already closed.', 'gone', 409); return {};
};
exports.cancelInvestment = async (req) => { // only for one typed by mistake, before any of its profit was paid out
  const i = await find(T.Investment, req.params.id, 'investment', { status: 'active' }); const v = await investorView(i.investor); if (round2(v.balance - R.earned(i, today())) < 0) stop('Profit from this investment was already paid out. Cancel that payment first.', 'paid', 409);
  await T.Investment.updateOne({ _id: i._id, status: 'active' }, { status: 'cancelled' }); return {};
};
exports.addPayout = async (req) => {
  const b = req.body || {}; const p = await find(T.Person, b.investor, 'investor', { role: 'investor' }); const requestId = reqId(b.requestId); if (await T.Payout.exists({ requestId })) return {}; const amount = money(b.amount); const { balance } = await investorView(p._id); if (amount > balance) stop(`The profit waiting to be paid is LKR ${balance}.`, 'owes');
  let x; try { x = await T.Payout.create({ requestId, investor: p._id, amount, day: pastDay(b.day), note: str(b.note) }); } catch (e) { if (twice(e)) return {}; throw e; }
  if ((await investorView(p._id)).balance < 0) { await T.Payout.deleteOne({ _id: x._id }); stop('Another payment was saved a moment ago. Refresh and check.', 'owes', 409); } return {};
};
exports.cancelPayout = cancel(T.Payout, 'payment');

// ── Admin: report ──
exports.report = async (req) => {
  const { from, to, day } = range(req.query); const ok = { day, state: 'ok' };
  const [sales, payments, expenses, lost, inv, payouts, shops, people, routes, items, owes] = await Promise.all([T.Sale.find(ok).lean(), T.Payment.find(ok).lean(), T.Expense.find(ok).lean(), T.Move.find({ day, reason: { $in: [...OUT, 'counted'] } }).lean(), T.Investment.find({ status: { $ne: 'cancelled' } }).lean(), T.Payout.find({ state: 'ok' }).lean(), T.Shop.find().lean(), T.Person.find().lean(), T.Route.find().lean(), T.Item.find().lean(), debts()]);
  const at = new Map(items.map((i) => [String(i._id), i])); const cost = (l) => R.worth(l, l.units, l.cost); const saleCost = (s) => sum(s.lines, cost); const name = (list, id, none) => list.find((x) => String(x._id) === String(id))?.name || none;
  const total = sum(sales, (s) => s.total), goods = sum(sales, saleCost), spent = sum(expenses, (e) => e.amount), lostCost = round2(-sum(lost, (m) => R.worth(at.get(String(m.item)) || {}, m.units, m.cost || 0)));
  const profit = round2(total - goods - lostCost - spent); const investors = sum(inv, (i) => R.earnedBetween(i, from, to)); const earnedAll = sum(inv, (i) => R.earned(i, today())); const paidAll = sum(payouts, (p) => p.amount);
  const group = (key, label) => { const o = {}; for (const s of sales) { const k = key(s); (o[k] = o[k] || []).push(s); } return Object.entries(o).map(([k, l]) => ({ name: label(k), ...count(l), profit: round2(sum(l, (s) => s.total) - sum(l, saleCost)) })).sort((a, b) => b.total - a.total); };
  const byItem = {}; for (const s of sales) for (const l of s.lines) { const o = byItem[l.item] = byItem[l.item] || { name: l.name, size: l.size, kind: l.kind, units: 0, grams: 0, total: 0, cost: 0 }; o.units += l.units; o.grams += R.gramsOf(l, l.units); o.total += l.total; o.cost += cost(l); }
  const types = {}; for (const e of expenses) types[e.type] = round2((types[e.type] || 0) + e.amount); const byDay = {}; for (const s of sales) byDay[s.day] = round2((byDay[s.day] || 0) + s.total); const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push({ day: d, total: byDay[d] || 0 });
  return { from, to, totals: { ...count(sales, payments), received: round2(sum(sales, (s) => s.cash) + sum(payments, (p) => p.amount)), goods, lost: lostCost, spent, profit, investors, after: round2(profit - investors) }, owed: sum(Object.values(owes), (x) => x), investorsWaiting: round2(earnedAll - paidAll), invested: sum(inv.filter((i) => i.status === 'active'), (i) => i.amount),
    days, items: Object.values(byItem).map((o) => ({ name: o.name, size: o.size, kind: o.kind, qty: R.fromUnits(o, o.units), kilos: o.grams / 1000, total: round2(o.total), profit: round2(o.total - o.cost) })).sort((a, b) => b.total - a.total),
    shops: group((s) => s.shop, (k) => name(shops, k, 'Removed shop')), employees: group((s) => s.employee || 'admin', (k) => name(people, k, 'Admin')), routes: group((s) => s.route || 'none', (k) => name(routes, k, 'No route')), expenses: Object.entries(types).map(([n, t]) => ({ name: n, total: t })).sort((a, b) => b.total - a.total) };
};
