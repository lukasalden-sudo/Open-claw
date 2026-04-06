#!/usr/bin/env node
/**
 * Visar TT-omgångar i kompakt format (samma stil som visa-rad)
 * Argument: "idag", "imorgon" eller inget (alla öppna)
 */
const fs = require('fs');
const https = require('https');

const CONFIG = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/config/telegram-config.json'));
const TOKEN = CONFIG.budfox_token;
const CHAT_ID = (CONFIG.dev_mode ? CONFIG.lukas_chat_id : (CONFIG.grupp_chat_id || CONFIG.lukas_chat_id));
const filter = (process.argv[2] || '').toLowerCase();

const now = new Date();
const today = now.toDateString();
const tomorrow = new Date(now.getTime() + 86400000).toDateString();
const dagar = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];

// Hämta data — schema för idag, API direkt för imorgon/alla
let rounds;

if (filter === 'imorgon' || filter === '') {
 // Hämta direkt från Svenska Spel (alla öppna)
 try {
  const data = require('child_process').execSync(
   'curl -s "https://api.spela.svenskaspel.se/draw/1/topptipsetfamily/draws"',
   { timeout: 10000 }
  ).toString();
  const resp = JSON.parse(data);
  const draws = (resp.draws || []).filter(d => d.drawState === 'Open');
  rounds = draws.map(d => ({
   omgang_nr: String(d.drawNumber),
   beskrivning: d.regCloseDescription,
   spelstopp: d.regCloseTime,
   matcher: d.drawEvents.map(e => ({
    hemma: e.match.participants[0].name,
    borta: e.match.participants[1].name,
   }))
  }));
 } catch(e) {
  send('Could not fetch TT from Svenska Spel. — Bud 🦊');
  process.exit(0);
 }
} else {
 // idag — använd schemat
 try {
  const schema = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/aktiva-tips/schema-topptipset.json'));
  rounds = schema.omgangar || [schema];
 } catch(e) {
  send('No TT schedule loaded yet. — Bud 🦊');
  process.exit(0);
 }
}

// Filtrera
let filtered;
if (filter === 'idag') {
 filtered = rounds.filter(r => {
  const c = new Date(r.spelstopp || r.stanger);
  return c > now && c.toDateString() === today;
 });
} else if (filter === 'imorgon') {
 filtered = rounds.filter(r => {
  const c = new Date(r.spelstopp || r.stanger);
  return c.toDateString() === tomorrow;
 });
} else {
 filtered = rounds.filter(r => new Date(r.spelstopp || r.stanger) > now);
}

if (filtered.length === 0) {
 const label = filter === 'idag' ? 'idag' : filter === 'imorgon' ? 'imorgon' : '';
 send(`No TT ${label}. — Bud 🦊`);
 process.exit(0);
}

// Bygg kompakt visning per omgång — samma stil som displayCompact
const header = filter === 'idag' ? 'IDAG' : filter === 'imorgon' ? 'IMORGON' : `${filtered.length} ÖPPNA`;

const cards = filtered.map((r, idx) => {
 const closes = new Date(r.spelstopp || r.stanger);
 const dag = dagar[closes.getDay()];
 const tid = closes.toTimeString().slice(0, 5);
 const extra = (r.beskrivning || '').toLowerCase().includes('extra') ? ' Extra' :
               (r.beskrivning || '').toLowerCase().includes('stryk') ? ' Stryk' : '';
 const label = `TT${idx + 1}${extra}`;
 const matcher = r.matcher || [];

 let lines = [`${label} · stänger ${dag} ${tid}`];
 lines.push('');
 matcher.forEach((m, i) => {
  const nr = String(i + 1).padStart(2);
  let teams = `${m.hemma}-${m.borta}`;
  // Smart truncate
  let h = m.hemma, b = m.borta;
  while (h.length + 1 + b.length > 17) {
   if (h.length >= b.length) h = h.substring(0, h.length - 1);
   else b = b.substring(0, b.length - 1);
  }
  teams = `${h.trimEnd()}-${b.trimEnd()}`;

  lines.push(`${nr} ${teams.padEnd(20)}⚽`);

  // Brytning efter match 4
  if (i === 3) lines.push('');
 });
 return lines.join('\n');
});

const text = `<pre>TOPPTIPSET — ${header}\n\n${cards.join('\n\n')}</pre>`;
send(text, 'HTML');

function send(text, parseMode) {
 const payload = { chat_id: CHAT_ID, text };
 if (parseMode) payload.parse_mode = parseMode;
 const body = JSON.stringify(payload);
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
