// Calendar days in Sri Lanka as YYYY-MM-DD text, wherever the server runs
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const toDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date(d));
const today = () => toDay(Date.now());
const isDay = (v) => typeof v === 'string' && DAY.test(v) && v >= '2000-01-01' && v <= '2100-12-31'
  && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
// "2026-01" + 1 → "2026-02"
const addMonths = (month, n) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const lastDay = (month) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lastMonths = (n, from = today().slice(0, 7)) => Array.from({ length: n }, (_, i) => addMonths(from, i - n + 1));

module.exports = { toDay, today, isDay, addDays, addMonths, lastDay, lastMonths };
