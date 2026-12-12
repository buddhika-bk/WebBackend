// Live USD → LKR rate for showing service prices in both currencies.
// Source: ExchangeRate-API open endpoint (no key, updates daily). Cached for 6 hours;
// if it can't be reached we keep the last good rate, else FX_USD_LKR from .env (or 300).
const SOURCE = 'https://open.er-api.com/v6/latest/USD';
const TTL = 6 * 3600 * 1000;
let cache = null;
let pending = null;

const fallback = () => ({ rate: Number(process.env.FX_USD_LKR) || 300, at: new Date(), source: 'fallback' });

async function fetchRate() {
  const r = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  const rate = Number(j?.rates?.LKR);
  if (j?.result !== 'success' || !(rate > 100 && rate < 2000)) throw new Error('bad rate');
  return { rate: Math.round(rate * 100) / 100, at: new Date(j.time_last_update_unix * 1000 || Date.now()), source: 'live' };
}

async function usdToLkr() {
  if (cache && Date.now() - cache.fetched < TTL) return cache.value;
  if (!pending) {
    pending = fetchRate()
      .then((value) => { cache = { value, fetched: Date.now() }; return value; })
      .catch(() => (cache ? cache.value : fallback()))
      .finally(() => { pending = null; });
  }
  return pending;
}

// Both currencies for an amount priced in USD or LKR
const both = (amount, currency, rate) => (currency === 'LKR'
  ? { lkr: Math.round(amount), usd: Math.round((amount / rate) * 100) / 100 }
  : { usd: amount, lkr: Math.round(amount * rate) });

module.exports = { usdToLkr, both };
