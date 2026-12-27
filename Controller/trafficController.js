// Website traffic: records page views from the public website and reports them in the admin dashboard
const { Visit, PageView } = require('../models/Traffic');
const User = require('../models/User');
const Order = require('../models/Order');
const ServiceOrder = require('../models/ServiceOrder');
const { permissionsFor } = require('../middleware/authMiddleware');
const { today, toDay, isDay, addDays } = require('../utils/localDay');
const { cleanPath, isTeamPage, sourceOf, countryOf, isBot, deviceOf } = require('../utils/trafficInfo');

const ID = /^[a-z0-9]{16,40}$/;
const fail = (res, message, status = 400) => res.status(status).json({ success: false, message });

// ── Recording (public) ────────────────────────────────
// At most 120 messages a minute from one address. Kept in memory only, never saved.
const hits = new Map();
const tooMany = (req) => {
  const sock = req.socket?.remoteAddress || '';
  const xff = req.headers['x-forwarded-for'];
  const ip = xff && /^(::1|127\.|::ffff:127\.)/.test(sock) ? String(xff).split(',').pop().trim() : sock;
  const now = Date.now(); const h = hits.get(ip);
  if (!h || now - h.at > 60000) { if (hits.size > 5000) for (const [k, v] of hits) if (now - v.at > 60000) hits.delete(k); hits.set(ip, { at: now, n: 1 }); return false; }
  h.n += 1; return h.n > 120;
};
const read = (req) => {
  if (isBot(req.headers['user-agent']) || tooMany(req)) return null;
  try { const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; return b && ID.test(b.id) && ID.test(b.s) ? b : null; } catch { return null; }
};

// POST /api/visits/hit — a page was opened. Always answers 204: the website never waits for or shows an error from this.
exports.hit = async (req, res) => {
  const b = read(req); const path = b && cleanPath(b.p);
  if (!b || !ID.test(b.v) || !path || isTeamPage(path) || await PageView.exists({ _id: b.id })) return res.status(204).end();
  const ua = req.headers['user-agent']; const now = new Date(); const day = toDay(now);
  let own = ''; try { own = new URL(req.headers.origin).hostname; } catch { /* not sent */ }
  const from = sourceOf({ ref: b.r, own, utm: b.u && typeof b.u === 'object' ? b.u : {}, ad: b.ad, ua });
  const who = { country: countryOf(req.headers, b.tz), ...deviceOf(ua) };
  const save = async () => Visit.findOneAndUpdate({ _id: b.s, visitor: b.v }, {
    $setOnInsert: { day, startedAt: now, ...from, ...who, landing: path, firstTime: !(await Visit.exists({ visitor: b.v })) },
    $set: { exit: path, lastAt: now }, $inc: { views: 1 }, $addToSet: { paths: path },
  }, { upsert: true, new: false }).lean();
  let before;
  try { before = await save(); } catch (e) {
    if (e.code !== 11000) throw e;
    // two pages of a new visit arrived together; or the id belongs to someone else, which is ignored
    if (!(await Visit.exists({ _id: b.s, visitor: b.v }))) return res.status(204).end();
    before = await save();
  }
  const v = before || { ...from, ...who };
  await PageView.create({ _id: b.id, visit: b.s, visitor: b.v, at: now, day, hour: new Date(now.getTime() + 19800000).getUTCHours(), path, prev: before?.exit || '', source: v.source, country: v.country, device: v.device })
    .catch((e) => { if (e.code !== 11000) throw e; });
  return res.status(204).end();
};

// POST /api/visits/time — seconds the page was really on screen
exports.time = async (req, res) => {
  const b = read(req); const sec = Math.round(Number(b?.sec));
  if (!b || !(sec > 0)) return res.status(204).end();
  const view = await PageView.findOne({ _id: b.id, visit: b.s }).select('at').lean();
  if (!view) return res.status(204).end();
  const real = Math.min(sec, 1800, Math.round((Date.now() - view.at) / 1000) + 2);
  await Promise.all([PageView.updateOne({ _id: b.id }, { $max: { seconds: real } }), Visit.updateOne({ _id: b.s }, { $max: { lastAt: new Date() } })]);
  return res.status(204).end();
};

// ── Reports (admin, or a role with "traffic.view") ────
const uniq = [{ $group: { _id: '$visitor' } }, { $count: 'n' }];
const n = (r) => r?.[0]?.n || 0;
const top = (field, limit = 12) => [
  { $group: { _id: { k: `$${field}`, v: '$visitor' }, c: { $sum: 1 } } },
  { $group: { _id: '$_id.k', visitors: { $sum: 1 }, visits: { $sum: '$c' } } },
  { $sort: { visitors: -1, visits: -1, _id: 1 } }, { $limit: limit },
];
const totals = async (visitMatch, viewMatch) => {
  const [[v], [p]] = await Promise.all([
    Visit.aggregate([{ $match: visitMatch }, { $facet: { all: [{ $group: { _id: null, visits: { $sum: 1 }, one: { $sum: { $cond: [{ $lte: ['$views', 1] }, 1, 0] } }, fresh: { $sum: { $cond: ['$firstTime', 1, 0] } } } }], people: uniq } }]),
    PageView.aggregate([{ $match: viewMatch }, { $facet: { all: [{ $group: { _id: null, views: { $sum: 1 }, seconds: { $sum: '$seconds' } } }] } }]),
  ]);
  const a = v.all[0] || { visits: 0, one: 0, fresh: 0 }; const q = p.all[0] || { views: 0, seconds: 0 };
  return { visitors: n(v.people), visits: a.visits, views: q.views, newVisitors: a.fresh, seconds: a.visits ? Math.round(q.seconds / a.visits) : 0, onePage: a.visits ? Math.round((a.one / a.visits) * 100) : 0 };
};

exports.report = async (req, res) => {
  const to = req.query.to || today(); const from = req.query.from || addDays(to, -29);
  if (!isDay(from) || !isDay(to) || from > to) return fail(res, 'Choose a start day that is before the end day.');
  const days = Math.round((new Date(to) - new Date(from)) / 864e5) + 1;
  if (days > 400) return fail(res, 'Choose 400 days or less.');
  const pick = (k) => (typeof req.query[k] === 'string' && req.query[k] ? req.query[k].slice(0, 160) : null);
  const page = pick('page'); const same = {};
  for (const k of ['source', 'country', 'device']) { const v = pick(k); if (v) same[k] = v === 'unknown' ? { $in: ['', null] } : v; }
  const range = (a, b) => ({ day: { $gte: a, $lte: b } });
  const inVisit = (a, b) => ({ ...range(a, b), ...same, ...(page ? { paths: page } : {}) });
  const inView = (a, b) => ({ ...range(a, b), ...same, ...(page ? { path: page } : {}) });
  const V = inVisit(from, to); const P = inView(from, to); const single = days === 1;
  const filtered = !!page || Object.keys(same).length > 0;

  const [now, before, [pv], [vv], next, recent, goals] = await Promise.all([
    totals(V, P), totals(inVisit(addDays(from, -days), addDays(from, -1)), inView(addDays(from, -days), addDays(from, -1))),
    PageView.aggregate([{ $match: P }, { $facet: {
      time: [{ $group: { _id: { k: single ? '$hour' : '$day', v: '$visitor' }, c: { $sum: 1 } } }, { $group: { _id: '$_id.k', visitors: { $sum: 1 }, views: { $sum: '$c' } } }],
      hours: [{ $group: { _id: '$hour', views: { $sum: 1 } } }],
      pages: [{ $group: { _id: { p: '$path', v: '$visitor' }, c: { $sum: 1 }, s: { $sum: '$seconds' } } }, { $group: { _id: '$_id.p', visitors: { $sum: 1 }, views: { $sum: '$c' }, s: { $sum: '$s' } } }, { $sort: { views: -1, _id: 1 } }, { $limit: 200 }],
      prev: page ? [{ $match: { prev: { $ne: page } } }, { $group: { _id: '$prev', views: { $sum: 1 } } }, { $sort: { views: -1, _id: 1 } }, { $limit: 8 }] : [{ $limit: 1 }, { $project: { _id: 1 } }],
    } }]),
    Visit.aggregate([{ $match: V }, { $facet: {
      sources: [{ $group: { _id: { k: '$source', c: '$channel', v: '$visitor' }, c: { $sum: 1 } } }, { $group: { _id: { k: '$_id.k', c: '$_id.c' }, visitors: { $sum: 1 }, visits: { $sum: '$c' } } }, { $sort: { visitors: -1, visits: -1, _id: 1 } }, { $limit: 20 }],
      campaigns: [{ $match: { campaign: { $nin: ['', null] } } }, { $group: { _id: { k: '$campaign', s: '$source', v: '$visitor' }, c: { $sum: 1 } } }, { $group: { _id: { k: '$_id.k', s: '$_id.s' }, visitors: { $sum: 1 }, visits: { $sum: '$c' } } }, { $sort: { visitors: -1, _id: 1 } }, { $limit: 20 }],
      countries: top('country', 30), devices: top('device'), browsers: top('browser'), systems: top('os'),
      starts: [{ $group: { _id: '$landing', n: { $sum: 1 } } }], exits: [{ $group: { _id: '$exit', n: { $sum: 1 } } }],
    } }]),
    page ? PageView.aggregate([{ $match: { ...range(from, to), ...same, prev: page, path: { $ne: page } } }, { $group: { _id: '$path', views: { $sum: 1 } } }, { $sort: { views: -1, _id: 1 } }, { $limit: 8 }]) : [],
    Visit.find(V).sort({ startedAt: -1 }).limit(25).lean(),
    filtered || !(await permissionsFor(req.user)).includes('overview.view') ? null : (async () => {
      const made = { createdAt: { $gte: new Date(`${from}T00:00:00+05:30`), $lt: new Date(`${addDays(to, 1)}T00:00:00+05:30`) } };
      const [reg, accounts, a, b] = await Promise.all([
        PageView.aggregate([{ $match: { ...range(from, to), path: '/register' } }, ...uniq]),
        User.countDocuments({ ...made, userType: { $in: ['personal', 'business'] } }), Order.countDocuments(made), ServiceOrder.countDocuments(made),
      ]);
      return { register: n(reg), accounts, orders: a + b };
    })(),
  ]);
  const secs = recent.length ? await PageView.aggregate([{ $match: { visit: { $in: recent.map((r) => r._id) } } }, { $group: { _id: '$visit', s: { $sum: '$seconds' } } }]) : [];
  const map = (rows, val = (r) => r) => Object.fromEntries(rows.map((r) => [r._id, val(r)]));
  const t = map(pv.time); const keys = single ? Array.from({ length: 24 }, (_, i) => i) : Array.from({ length: days }, (_, i) => addDays(from, i));
  const h = map(pv.hours, (r) => r.views); const starts = map(vv.starts, (r) => r.n); const exits = map(vv.exits, (r) => r.n); const sec = map(secs, (r) => r.s);
  const line = (r) => ({ name: r._id || '', visitors: r.visitors, visits: r.visits });
  res.json({
    success: true, from, to, single, today: today(), totals: now, before, goals,
    series: keys.map((k) => ({ key: k, visitors: t[k]?.visitors || 0, views: t[k]?.views || 0 })),
    hours: Array.from({ length: 24 }, (_, i) => h[i] || 0),
    pages: pv.pages.map((r) => ({ path: r._id, visitors: r.visitors, views: r.views, seconds: Math.round(r.s / r.views), starts: starts[r._id] || 0, exits: exits[r._id] || 0 })),
    prev: page ? pv.prev.map((r) => ({ path: r._id, views: r.views })) : [], next: next.map((r) => ({ path: r._id, views: r.views })),
    sources: vv.sources.map((r) => ({ name: r._id.k, channel: r._id.c, visitors: r.visitors, visits: r.visits })),
    campaigns: vv.campaigns.map((r) => ({ name: r._id.k, source: r._id.s, visitors: r.visitors, visits: r.visits })),
    countries: vv.countries.map(line), devices: vv.devices.map(line), browsers: vv.browsers.map(line), systems: vv.systems.map(line),
    recent: recent.map((r) => ({ id: r._id, at: r.startedAt, firstTime: r.firstTime, source: r.source, country: r.country, device: r.device, browser: r.browser, views: r.views, seconds: sec[r._id] || 0, paths: r.paths.slice(0, 12), more: Math.max(0, r.paths.length - 12) })),
  });
};

// GET /api/visits/live — people on the website in the last 5 minutes
exports.live = async (req, res) => {
  const rows = await Visit.aggregate([{ $match: { lastAt: { $gte: new Date(Date.now() - 5 * 60000) } } }, { $sort: { lastAt: -1 } }, { $group: { _id: '$visitor', path: { $first: '$exit' } } }, { $group: { _id: '$path', visitors: { $sum: 1 } } }, { $sort: { visitors: -1, _id: 1 } }]);
  res.json({ success: true, visitors: rows.reduce((s, r) => s + r.visitors, 0), pages: rows.slice(0, 6).map((r) => ({ path: r._id, visitors: r.visitors })) });
};
