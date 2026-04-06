#!/usr/bin/env node
/**
 * Skickar kupong-påminnelse via Telegram
 * Argument: stryktipset eller europatipset
 * Visar schemat i kompakt format + Bud-kommentar
 */
const fs = require('fs');
const https = require('https');

const CONFIG = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/config/telegram-config.json'));
const type = process.argv[2] || 'stryktipset';

const SCHEMA_FILES = {
 stryktipset: '/Users/lukas/Sportbot/aktiva-tips/schema-stryktipset.json',
 europatipset: '/Users/lukas/Sportbot/aktiva-tips/schema-europatipset.json',
};

const COMMENTS = {
 stryktipset: [
  "Helgens Stryket är ute. Time to work, Adde. — Bud 🦊",
  "Fresh Stryket. Adde — don't just stare at it. Think. — Bud 🦊",
  "New Stryket dropped. Adde, your \"system\" ready? — Bud 🦊",
  "Stryket is live. Sharp money moves first. — Bud 🦊",
 ],
 europatipset: [
  "Europatipset är ute. Adde, try not to fade yourself. — Bud 🦊",
  "Fresh Europatipset. Time to find edge. — Bud 🦊",
  "Europa dropped. Adde — show me something this week. — Bud 🦊",
  "New Europatipset. The black hole awaits your picks, Adde. — Bud 🦊",
 ],
};

const file = SCHEMA_FILES[type];
if (!file) { console.log('Okänd typ'); process.exit(1); }

let schema;
try {
 schema = JSON.parse(fs.readFileSync(file));
} catch(e) {
 console.log(`Inget schema för ${type}`);
 process.exit(1);
}

const label = type === 'stryktipset' ? 'STRYKTIPSET' : 'EUROPATIPSET';
const matcher = schema.matcher || [];
const dagar = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const closes = new Date(schema.spelstopp || '');
const dag = dagar[closes.getDay()];
const tid = closes.toTimeString().slice(0, 5);
const omg = schema.omgang || '';

const breakAfter = type === 'stryktipset' ? [3, 6, 10] : [3, 6, 9];

let lines = [`${label}`, `${omg}`, `Stänger ${dag} ${tid}`, ''];
matcher.forEach((m, i) => {
 const nr = String(i + 1).padStart(2);
 let h = m.hemma, b = m.borta;
 while (h.length + 1 + b.length > 17) {
  if (h.length >= b.length) h = h.substring(0, h.length - 1);
  else b = b.substring(0, b.length - 1);
 }
 const teams = `${h.trimEnd()}-${b.trimEnd()}`;
 lines.push(`${nr} ${teams.padEnd(20)}⚽`);
 if (breakAfter.includes(i + 1)) lines.push('');
});

const card = `<pre>${lines.join('\n')}</pre>`;
const comment = COMMENTS[type][Math.floor(Math.random() * COMMENTS[type].length)];

send(card, 'HTML', () => {
 setTimeout(() => send(comment), 1500);
});

function send(text, parseMode, cb) {
 const payload = { chat_id: (CONFIG.dev_mode ? CONFIG.lukas_chat_id : (CONFIG.grupp_chat_id || CONFIG.lukas_chat_id)), text };
 if (parseMode) payload.parse_mode = parseMode;
 const body = JSON.stringify(payload);
 const req = https.request({
  hostname: 'api.telegram.org',
  path: `/bot${CONFIG.budfox_token}/sendMessage`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
 }, (res) => {
  let d = '';
  res.on('data', c => d += c);
  res.on('end', () => { console.log(JSON.parse(d).ok ? 'OK' : 'FEL'); if (cb) cb(); });
 });
 req.write(body);
 req.end();
}
