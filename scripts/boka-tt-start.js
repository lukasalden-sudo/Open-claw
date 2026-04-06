#!/usr/bin/env node
/**
 * Visar dagens öppna TT-omgångar för bokning
 * Om bara en → visar match 1 direkt
 * Om flera → frågar vilken
 */
const fs = require('fs');
const https = require('https');

const CONFIG = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/config/telegram-config.json'));
const TOKEN = CONFIG.budfox_token;
const CHAT_ID = (CONFIG.dev_mode ? CONFIG.lukas_chat_id : (CONFIG.grupp_chat_id || CONFIG.lukas_chat_id));

let schema;
try {
 schema = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/aktiva-tips/schema-topptipset.json'));
} catch(e) {
 send('No TT schema loaded. — Bud 🦊');
 process.exit(0);
}

const rounds = schema.omgangar || [schema];
const now = new Date();
const today = now.toDateString();

// Bara dagens öppna
const open = rounds.filter(r => {
 const closes = new Date(r.spelstopp || r.stanger);
 return closes > now && closes.toDateString() === today;
});

if (open.length === 0) {
 send('No TT rounds open today. Check "tt imorgon" for tomorrow. — Bud 🦊');
 process.exit(0);
}

if (open.length === 1) {
 // En omgång — bekräfta, Haiku visar match 1
 send('Sure 🔥');
} else {
 // Flera — fråga vilken
 const dagar = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
 const lines = open.map((r, i) => {
  const closes = new Date(r.spelstopp || r.stanger);
  const tid = closes.toTimeString().slice(0, 5);
  const first = r.matcher[0];
  const extra = (r.beskrivning || '').toLowerCase().includes('extra') ? ' Extra' :
                (r.beskrivning || '').toLowerCase().includes('stryk') ? ' Stryk' : '';
  return `${i + 1}. TT${extra} — ${first.hemma}-${first.borta} first (stänger ${tid})`;
 });
 send(`Which one?\n\n${lines.join('\n')}\n\nShoot. — Bud 🦊`);
}

function send(text) {
 const body = JSON.stringify({ chat_id: CHAT_ID, text });
 const req = https.request({
  hostname: 'api.telegram.org',
  path: `/bot${TOKEN}/sendMessage`,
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
