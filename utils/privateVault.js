// Encryption for each person's private money notes (Cashvero).
//   server key  → private_uploads/private-money.key (created once; never in git or in the database)
//   data key    → one per person, stored encrypted with the server key, plus their PIN when they set one
//   notes       → encrypted with the person's data key
// So a copy of the database shows nothing, and with a PIN not even the server key is enough.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KEY_FILE = path.join(__dirname, '..', 'private_uploads', 'private-money.key');
let master;

const serverKey = () => {
  if (master) return master;
  try {
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    fs.writeFileSync(KEY_FILE, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); // never replaces an existing key
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('The private money key file is damaged. Restore it from the backup.');
  master = Buffer.from(hex, 'hex');
  return master;
};

const derive = (secret, label) => Buffer.from(crypto.hkdfSync('sha256', secret, Buffer.alloc(0), label, 32));

const seal = (key, text, aad) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad));
  const body = Buffer.concat([c.update(text), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
};
// Returns null when the key, owner or data does not match
const open = (key, sealed, aad) => {
  try {
    const b = Buffer.from(String(sealed), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(aad));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]);
  } catch { return null; }
};

const scrypt = (pin, salt) => new Promise((ok, no) => {
  crypto.scrypt(pin, Buffer.from(salt, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k)));
});

// The key that protects a person's data key
const lockKey = async (owner, pin, salt) => derive(pin ? Buffer.concat([serverKey(), await scrypt(pin, salt)]) : serverKey(), `vault:${owner}`);

const newDataKey = () => crypto.randomBytes(32);
const newSalt = () => crypto.randomBytes(16).toString('hex');
const wrapKey = async (owner, dataKey, pin, salt) => seal(await lockKey(owner, pin, salt), dataKey, `key:${owner}`);
const unwrapKey = async (owner, wrapped, pin, salt) => open(await lockKey(owner, pin, salt), wrapped, `key:${owner}`);

// Records are tied to their owner and id, so one cannot be moved to another person or swapped
const sealRecord = (dataKey, owner, id, value) => seal(dataKey, JSON.stringify(value), `rec:${owner}:${id}`);
const openRecord = (dataKey, owner, id, sealed) => { const b = open(dataKey, sealed, `rec:${owner}:${id}`); return b && JSON.parse(b.toString()); };

// After the right PIN the browser holds this sealed pass (memory only) for a short time
const makePass = (owner, version, dataKey, ms) => seal(derive(serverKey(), 'pass'), JSON.stringify({ k: dataKey.toString('base64'), v: version, x: Date.now() + ms }), `pass:${owner}`);
const readPass = (owner, version, pass) => {
  const b = pass && open(derive(serverKey(), 'pass'), pass, `pass:${owner}`);
  const p = b && JSON.parse(b.toString());
  return p && p.v === version && p.x > Date.now() ? Buffer.from(p.k, 'base64') : null;
};

module.exports = { newDataKey, newSalt, wrapKey, unwrapKey, sealRecord, openRecord, makePass, readPass, KEY_FILE };
