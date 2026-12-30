// Tango Product: money and calendar rules in one place. Days are Sri Lanka days as YYYY-MM-DD text.
const { addDays, addMonths, lastDay } = require('./localDay');

const RULES = { rate: 50, everyDays: 30, holdMonths: 3 }; // 50% profit every 30 days, money held for 3 months
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

// ── Investments ──
const heldUntil = (start, months = RULES.holdMonths) => { const m = addMonths(start.slice(0, 7), months); return `${m}-${String(Math.min(Number(start.slice(8)), lastDay(m))).padStart(2, '0')}`; };
// Full 30-day periods finished by the end of a day. Counting stops the day the money is given back.
const periods = (inv, day) => {
  if (inv.status === 'cancelled') return 0;
  const end = inv.endDay && inv.endDay < day ? inv.endDay : day;
  return end < inv.startDay ? 0 : Math.floor(daysBetween(inv.startDay, end) / RULES.everyDays);
};
const perPeriod = (inv) => round2((inv.amount * inv.rate) / 100);
const earned = (inv, day) => round2(periods(inv, day) * perPeriod(inv));
const earnedBetween = (inv, from, to) => round2((periods(inv, to) - periods(inv, addDays(from, -1))) * perPeriod(inv));
const viewInvestment = (inv, day) => ({
  id: String(inv._id), amount: inv.amount, rate: inv.rate, startDay: inv.startDay, heldUntil: heldUntil(inv.startDay), status: inv.status, endDay: inv.endDay || null, note: inv.note || '',
  canReturn: inv.status === 'active' && day >= heldUntil(inv.startDay), perPeriod: perPeriod(inv), periods: periods(inv, day), earned: earned(inv, day),
  nextDay: inv.status === 'active' ? addDays(inv.startDay, RULES.everyDays * (periods(inv, day) + 1)) : null,
});

// ── Stock: packets are counted one by one, loose murukku in grams (shown and typed in kilos) ──
const toUnits = (item, qty) => {
  const q = Number(qty); if (!Number.isFinite(q) || q < 0 || q > 1e6) return null;
  if (item.kind === 'loose') return Math.round(q * 1000);
  return Number.isInteger(q) ? q : null;
};
const fromUnits = (item, units) => (item.kind === 'loose' ? units / 1000 : units);
const worth = (item, units, price) => round2(fromUnits(item, units) * price);
const gramsOf = (item, units) => (item.kind === 'loose' ? units : units * item.grams);

// ── Delivery days: chosen weekdays (0 = Sunday), every 1 to 4 weeks counted from the first week ──
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const monday = (day) => addDays(day, -((weekday(day) + 6) % 7));
const runsOn = (route, day) => route.active !== false && day >= route.startDay && route.days.includes(weekday(day)) && (daysBetween(monday(route.startDay), monday(day)) / 7) % route.everyWeeks === 0;
const nextRun = (route, day) => { for (let i = 0; i < 36; i++) { const d = addDays(day < route.startDay ? route.startDay : day, i); if (runsOn(route, d)) return d; } return null; };

module.exports = { RULES, round2, heldUntil, periods, earned, earnedBetween, viewInvestment, toUnits, fromUnits, worth, gramsOf, runsOn, nextRun };
