// Turns what a browser sends into plain report values: page, source, country and device

// ── Page address: no query, no ids and never a password-reset code ──
const ONE_ID = /^\/(reset-password|invoice|profile|edit-profile|update-shop|restaurant\/menu\/edit|restaurant\/customer\/menu|restaurant\/customer\/reviews|restaurant\/customer\/review\/add|personal|business)(\/.*)?$/;
const cleanPath = (raw) => {
  if (typeof raw !== 'string' || raw[0] !== '/') return null;
  let p = raw.split(/[?#]/)[0].toLowerCase().replace(/\/{2,}/g, '/').replace(/(.)\/+$/, '$1').slice(0, 300);
  if (p === '/home') p = '/';
  const one = p.match(ONE_ID);
  if (one) return ['personal', 'business'].includes(one[1]) ? '/customer-dashboard' : `/${one[1]}`;
  p = p.split('/').map((s) => (/^\d+$|^[0-9a-f]{16,}$|@|%40/.test(s) || s.length > 60 ? ':id' : s)).join('/');
  return /^[\w\-./:%~]+$/.test(p) ? p.slice(0, 120) : null;
};
const isTeamPage = (p) => /^\/(admin|staff|tango)(\/|$)/.test(p);

// ── Source: where the visit came from ──
const SITES = [
  [/(^|\.)google\./, 'Google', 'Search'], [/(^|\.)bing\.com$/, 'Bing', 'Search'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo', 'Search'], [/(^|\.)yahoo\.com$/, 'Yahoo', 'Search'], [/(^|\.)yandex\./, 'Yandex', 'Search'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^com\.facebook/, 'Facebook', 'Social'], [/(^|\.)messenger\.com$/, 'Messenger', 'Social'], [/(^|\.)instagram\.com$|^com\.instagram/, 'Instagram', 'Social'],
  [/(^|\.)(whatsapp\.com|wa\.me)$|^com\.whatsapp/, 'WhatsApp', 'Social'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube', 'Social'], [/(^|\.)tiktok\.com$/, 'TikTok', 'Social'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$|^com\.linkedin/, 'LinkedIn', 'Social'], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X (Twitter)', 'Social'], [/(^|\.)pinterest\./, 'Pinterest', 'Social'], [/(^|\.)(t\.me|telegram\.org)$/, 'Telegram', 'Social'],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, 'ChatGPT', 'AI assistant'], [/(^|\.)perplexity\.ai$/, 'Perplexity', 'AI assistant'], [/(^|\.)claude\.ai$/, 'Claude', 'AI assistant'], [/^copilot\.microsoft\.com$/, 'Copilot', 'AI assistant'],
  [/(^|\.)outlook\.(live|office)\.com$/, 'Outlook', 'Email'],
];
const NAMES = Object.fromEntries(SITES.map(([, name]) => [name.toLowerCase().replace(/\W.*$/, ''), name]));
const word = (v, n = 60) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{M}\p{N} _.\-+&]/gu, '').trim().slice(0, n) : '');
const bySite = (host) => {
  if (/^(mail\.google|com\.google\.android\.gm)/.test(host)) return ['Gmail', 'Email'];
  if (/^gemini\.google\./.test(host)) return ['Gemini', 'AI assistant'];
  if (/^com\.google\.android/.test(host)) return ['Google', 'Search'];
  const hit = SITES.find(([re]) => re.test(host));
  return hit ? [hit[1], hit[2]] : null;
};
const sourceOf = ({ ref, own, utm = {}, ad, ua = '' }) => {
  let host = '';
  try { const u = new URL(ref); if (/^(https?|android-app):$/.test(u.protocol)) host = u.hostname.toLowerCase().replace(/^www\./, ''); } catch { /* no link */ }
  if (host && own && host === own.replace(/^www\./, '')) host = '';
  const campaign = word(utm.campaign); const said = word(utm.source); const medium = word(utm.medium).toLowerCase();
  const site = host.slice(0, 100);
  if (said) {
    const name = NAMES[said.toLowerCase()] || said;
    const known = SITES.find((s) => s[1] === name)?.[2];
    return { source: name, channel: /cpc|paid|ads?$/.test(medium) ? 'Paid ads' : /mail/.test(medium) ? 'Email' : known || 'Campaign link', site, campaign };
  }
  if (ad === 'google') return { source: 'Google', channel: 'Paid ads', site, campaign };
  const known = host && bySite(host);
  if (known) return { source: known[0], channel: known[1], site, campaign };
  if (host) return { source: host.slice(0, 80), channel: 'Other website', site, campaign };
  // Links opened inside an app often arrive without the address they came from
  if (ad === 'facebook' || /FBAN|FBAV|FB_IAB/.test(ua)) return { source: 'Facebook', channel: 'Social', site, campaign };
  if (/Instagram/.test(ua)) return { source: 'Instagram', channel: 'Social', site, campaign };
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return { source: 'TikTok', channel: 'Social', site, campaign };
  return { source: 'Direct', channel: 'Direct', site, campaign };
};

// ── Country: from a proxy header if the server has one, else from the device's time zone (no outside service) ──
const zones = {};
for (let a = 65; a < 91; a++) {
  for (let b = 65; b < 91; b++) {
    try {
      const l = new Intl.Locale(`und-${String.fromCharCode(a, b)}`);
      for (const z of (l.getTimeZones ? l.getTimeZones() : l.timeZones) || []) zones[z] = zones[z] || l.region;
    } catch { /* not a country */ }
  }
}
zones['Asia/Colombo'] = 'LK';
const countryOf = (headers, tz) => {
  const h = String(headers['cf-ipcountry'] || headers['x-vercel-ip-country'] || headers['x-country-code'] || '').toUpperCase();
  if (/^[A-Z]{2}$/.test(h) && h !== 'XX' && h !== 'T1') return h;
  if (typeof tz !== 'string' || tz.length > 50) return '';
  try { return zones[tz] || zones[new Intl.DateTimeFormat('en', { timeZone: tz }).resolvedOptions().timeZone] || ''; } catch { return ''; }
};

// ── Device ──
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp\/|curl|wget|python|axios|node-fetch|okhttp|go-http|java\/|monitor|uptime|scan/i;
const isBot = (ua) => !ua || ua.length < 20 || BOT.test(ua);
const deviceOf = (ua) => {
  const tablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const device = tablet ? 'Tablet' : /Mobi|iPhone|iPod|Android/i.test(ua) ? 'Phone' : 'Computer';
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const browser = /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook app' : /Instagram/.test(ua) ? 'Instagram app' : /TikTok|musical_ly/i.test(ua) ? 'TikTok app' : /Edg/.test(ua) ? 'Edge' : /OPR|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other';
  return { device, os, browser };
};

module.exports = { cleanPath, isTeamPage, sourceOf, countryOf, isBot, deviceOf };
