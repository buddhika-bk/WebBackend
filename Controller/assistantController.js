// Website chatbot ("WebPoint AI"). Public endpoint: answers visitor questions from
// utils/chatKnowledge.js using Claude, streamed back as plain text.
const { systemBlocks } = require('../utils/chatKnowledge');
const { usdToLkr } = require('../utils/fx');
const { fallbackReply } = require('../utils/chatFallback');

const MODEL = process.env.CHAT_MODEL || 'claude-opus-5-5';
const MAX_TURNS = 12;          // messages of history sent to the model
const MAX_USER_CHARS = 1000;
const MAX_BOT_CHARS = 4000;
const PER_IP = { limit: Number(process.env.CHAT_PER_IP_LIMIT) || 20, windowMs: 10 * 60 * 1000 };
const DAILY_LIMIT = Number(process.env.CHAT_DAILY_LIMIT) || 3000;

// Built-in answer (no AI needed), typed out in small pieces so it feels like the AI.
async function sendFallback(res, messages, wroteAlready = false) {
  const text = fallbackReply(messages);
  if (!wroteAlready) {
    res.status(200).set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Assistant-Source': 'built-in' });
    res.flushHeaders?.();
  }
  const pieces = text.match(/[\s\S]{1,14}/gu) || [text];
  for (const p of pieces) {
    if (res.destroyed || res.writableEnded) return;
    res.write(p);
    await new Promise((r) => setTimeout(r, 12));
  }
  res.end();
}

let client; // created on first use so the server still starts without the SDK or a key
function getClient() {
  if (client !== undefined) return client;
  try {
    const Anthropic = require('@anthropic-ai/sdk');
    const hasKey = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN;
    if (!hasKey) throw new Error('ANTHROPIC_API_KEY is not set — using built-in answers');
    client = new (Anthropic.default || Anthropic)();
  } catch (e) {
    console.warn('[assistant] Claude client unavailable:', e.message);
    client = null;
  }
  return client;
}

// --- simple in-memory limits (per visitor and per day) ---
const hits = new Map();
let day = { date: '', count: 0 };
function clientIp(req) {
  const ip = req.socket?.remoteAddress || req.ip || '';
  const xff = req.headers['x-forwarded-for'];
  // Behind Nginx on the same machine the socket is loopback; Nginx appends the real address last.
  if (xff && /^(::1|127\.|::ffff:127\.)/.test(ip)) return String(xff).split(',').pop().trim();
  return ip;
}
function limited(req) {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  if (day.date !== today) day = { date: today, count: 0 };
  if (day.count >= DAILY_LIMIT) return 'daily';
  const key = clientIp(req);
  const list = (hits.get(key) || []).filter((t) => now - t < PER_IP.windowMs);
  if (list.length >= PER_IP.limit) { hits.set(key, list); return 'ip'; }
  list.push(now); hits.set(key, list); day.count++;
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < PER_IP.windowMs)) hits.delete(k);
  return null;
}

/** Keeps a clean, alternating user/assistant history that ends with the visitor's question. */
function cleanMessages(raw) {
  if (!Array.isArray(raw) || !raw.length) return { error: 'Please type a question.' };
  const msgs = [];
  for (const m of raw.slice(-40)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') continue;
    const text = m.content.trim();
    if (!text) continue;
    if (m.role === 'user' && text.length > MAX_USER_CHARS) return { error: `Please keep your message under ${MAX_USER_CHARS} characters.` };
    const content = m.role === 'assistant' ? text.slice(0, MAX_BOT_CHARS) : text;
    const last = msgs[msgs.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${content}`; else msgs.push({ role: m.role, content });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  let out = msgs.slice(-MAX_TURNS);
  while (out.length && out[0].role !== 'user') out = out.slice(1);
  if (!out.length || out[out.length - 1].role !== 'user') return { error: 'Please type a question.' };
  return { messages: out };
}

exports.chat = async (req, res) => {
  const { messages, error } = cleanMessages(req.body?.messages);
  if (error) return res.status(400).json({ success: false, message: error });

  const why = limited(req);
  if (why === 'ip') {
    return res.status(429).json({ success: false, message: 'You are sending messages quickly. Please wait a few minutes, or WhatsApp us on 070 731 2180.' });
  }

  const ai = why === 'daily' ? null : getClient();
  if (!ai) return sendFallback(res, messages);

  let rate = 300;
  try { rate = (await usdToLkr()).rate; } catch { /* keep fallback */ }

  let stream;
  try {
    stream = ai.beta.messages.stream({
      model: MODEL,
      max_tokens: 4000,
      system: systemBlocks(rate),
      messages,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
  } catch (e) {
    console.error('[assistant] start failed:', e.message);
    return sendFallback(res, messages);
  }

  res.on('close', () => { if (!res.writableEnded) stream.abort?.(); });

  let wrote = false;
  const begin = () => {
    if (wrote) return;
    wrote = true;
    res.status(200).set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
  };

  try {
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta' && event.delta.text) {
        begin();
        res.write(event.delta.text);
      }
    }
    const final = await stream.finalMessage?.().catch(() => null);
    if (!wrote) {
      if (final?.stop_reason !== 'refusal') return sendFallback(res, messages);
      begin();
      res.write("Sorry, I can't help with that here. For anything about WebPoint, ask me or WhatsApp 070 731 2180.");
    }
    res.end();
  } catch (e) {
    if (res.writableEnded || res.destroyed) return;
    console.error('[assistant] stream failed:', e.status || '', e.message);
    if (!wrote) return sendFallback(res, messages);
    res.end('\n\n_(Connection interrupted. Please ask again, or WhatsApp 070 731 2180.)_');
  }
};

// For tests: swap in a fake client.
exports._setClient = (c) => { client = c; };
exports._reset = () => { hits.clear(); day = { date: '', count: 0 }; };
exports._cleanMessages = cleanMessages;
