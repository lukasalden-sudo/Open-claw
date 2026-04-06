#!/usr/bin/env node
/**
 * Visar bokad rad via Telegram (kompakt format)
 * Om ingen rad bokad — visa schemat (kommande matcher)
 * Argument: stryktipset, europatipset eller topptipset
 */
const fs = require('fs');
const https = require('https');
const booking = require('/Users/lukas/Sportbot/booking');

const RAD_FILES = {
 stryktipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-stryktipset.json',
 europatipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-europatipset.json',
 topptipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-topptipset.json',
};

const SCHEMA_FILES = {
 stryktipset: '/Users/lukas/Sportbot/aktiva-tips/schema-stryktipset.json',
 europatipset: '/Users/lukas/Sportbot/aktiva-tips/schema-europatipset.json',
 topptipset: '/Users/lukas/Sportbot/aktiva-tips/schema-topptipset.json',
};

const type = (process.argv[2] || '').toLowerCase();
const config = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/config/telegram-config.json'));
const label = type === 'stryktipset' ? 'STRYKTIPSET'
 : type === 'europatipset' ? 'EUROPATIPSET' : 'TOPPTIPSET';

function send(text, parseMode) {
 const payload = { chat_id: (config.dev_mode ? config.lukas_chat_id : (config.grupp_chat_id || config.lukas_chat_id)), text };
 if (parseMode) payload.parse_mode = parseMode;
 const body = JSON.stringify(payload);
 const req = https.request({
  hostname: 'api.telegram.org',
  path: `/bot${config.budfox_token}/sendMessage`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
 }, (res) => {
  let d = '';
  res.on('data', c => d += c);
  res.on('end', () => console.log(JSON.parse(d).ok ? 'OK' : 'FEL'));
 });
 req.write(body);
 req.end();
}

if (!RAD_FILES[type]) {
 console.log('Ange typ: stryktipset, europatipset eller topptipset');
 process.exit(1);
}

// Försök visa bokad rad
let rad;
try {
 rad = JSON.parse(fs.readFileSync(RAD_FILES[type]));
} catch(e) {
 rad = null;
}

if (rad && rad.matcher && rad.matcher.length > 0) {
 // Bokad rad finns — visa kompakt
 const { card, signatur } = booking.displayFromRadFile(rad);
 send(card, 'HTML');
 if (signatur) setTimeout(() => send(signatur), 1000);
} else {
 // Ingen bokad rad — visa schema
 let schema;
 try {
  schema = JSON.parse(fs.readFileSync(SCHEMA_FILES[type]));
 } catch(e) {
  send(`No ${label} available. Schema not loaded yet. — Bud 🦊`);
  process.exit(0);
 }

 // Hämta matcher (hanterar topptipset med omgangar)
 let rounds;
 if (schema.omgangar) {
  const now = new Date();
  rounds = schema.omgangar.filter(r => new Date(r.spelstopp || r.stanger) > now);
 } else {
  rounds = [schema];
 }

 if (rounds.length === 0) {
  send(`${label} — inga öppna omgångar. — Bud 🦊`);
  process.exit(0);
 }

 // Bygg visning
 const dagar = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
 const round = rounds[0]; // Visa första öppna
 const matcher = round.matcher || [];
 const closes = new Date(round.spelstopp || round.stanger || '');
 const dag = dagar[closes.getDay()];
 const tid = closes.toTimeString().slice(0, 5);
 const omg = round.beskrivning || round.omgang || round.omgang_nr || '';

 const breakAfter = type === 'stryktipset' ? [3, 6, 10]
  : type === 'europatipset' ? [3, 6, 9] : [4];

 let lines = [`<pre>${label}`, `${omg}`, `Stänger ${dag} ${tid}`, ''];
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
 lines.push('</pre>');
 send(lines.join('\n'), 'HTML');

 const cmd = type === 'stryktipset' ? 'stryket' : type === 'europatipset' ? 'et' : 'tt';
 setTimeout(() => send(`Not booked. "boka ${cmd}" to lock it in. — Bud 🦊`), 1000);
}
