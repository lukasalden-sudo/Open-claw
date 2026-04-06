/**
 * booking.js — Bud Fox radbokning
 * Hanterar match-för-match bokningsflöde via Telegram
 * Sparar till ~/Sportbot/aktiva-tips/aktuell-rad.json
 *
 * Triggers: "boka stryket/stryktipset/stryk" | "boka europa/ET/europatipset" | "boka TT/topptipset/toppan"
 */

const https = require('https');
const fs = require('fs');

const CONFIG = {
 budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
 lukasId: 1925082628,
 schemaDir: '/Users/lukas/Sportbot/aktiva-tips/',
 radFiles: {
  stryktipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-stryktipset.json',
  europatipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-europatipset.json',
  topptipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-topptipset.json',
 },
 schemas: {
 stryktipset: '/Users/lukas/Sportbot/aktiva-tips/schema-stryktipset.json',
 europatipset: '/Users/lukas/Sportbot/aktiva-tips/schema-europatipset.json',
 topptipset: '/Users/lukas/Sportbot/aktiva-tips/schema-topptipset.json',
 }
};

// ─── State ────────────────────────────────────────────────────────────────────
// Hålls i minnet under ett bokningsflöde
let bookingState = {
 active: false,
 spel: null, // "stryktipset" | "europatipset" | "topptipset"
 omgang: null,
 stanger: null,
 allMatches: [], // Alla matcher från schema-filen
 booked: [], // Inbokade matcher hittills [{nr, hemma, borta, val, typ, odds, tid}]
 currentIndex: 0, // Vilken match vi väntar svar på (0-baserat)
 awaitingRoundSelect: false, // Topptipset: väntar på omgångsval
 availableRounds: [] // Topptipset: lista med omgångar att välja bland
};

// ─── Hjälpfunktioner ──────────────────────────────────────────────────────────

function resetState() {
 bookingState = {
 active: false,
 spel: null,
 omgang: null,
 stanger: null,
 allMatches: [],
 booked: [],
 currentIndex: 0,
 awaitingRoundSelect: false,
 availableRounds: []
 };
}

function sendTelegram(text) {
 return new Promise((resolve, reject) => {
 const data = JSON.stringify({
 chat_id: CONFIG.lukasId,
 text: text,
 parse_mode: 'HTML'
 });
 const options = {
 hostname: 'api.telegram.org',
 path: `/bot${CONFIG.budToken}/sendMessage`,
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 'Content-Length': Buffer.byteLength(data)
 }
 };
 const req = https.request(options, (res) => {
 let body = '';
 res.on('data', chunk => body += chunk);
 res.on('end', () => resolve(JSON.parse(body)));
 });
 req.on('error', reject);
 req.write(data);
 req.end();
 });
}

function loadSchema(spel) {
 try {
 const path = CONFIG.schemas[spel];
 if (!fs.existsSync(path)) return null;
 return JSON.parse(fs.readFileSync(path, 'utf8'));
 } catch (e) {
 console.error(`[booking] Error loading schema for ${spel}:`, e.message);
 return null;
 }
}

function formatOdds(match) {
 const o = match.odds;
 if (!o) return '';
 const one = o.one || o['1'] || '?';
 const x = o.x || o['X'] || '?';
 const two = o.two || o['2'] || '?';
 return `(${one} · ${x} · ${two})`;
}

// Parsning av tecken från Lukas input
// Returnerar { val: ["1","2"], typ: "halvgardering" } eller null om ogiltigt
function parseSelection(input) {
 const clean = input.toUpperCase().replace(/\s+/g, '');

 const validSingles = ['1', '2', 'X'];
 const halvMap = ['12', '1X', 'X2', '21', 'X1', '2X'];
 const helMap = ['1X2', '12X', 'X12', 'X21', '21X', '2X1'];

 if (helMap.includes(clean)) {
 return { val: ['1', 'X', '2'], typ: 'helgardering' };
 }

 if (halvMap.includes(clean)) {
 // Normalisera ordning
 const ordered = ['1', 'X', '2'].filter(s => clean.includes(s));
 return { val: ordered, typ: 'halvgardering' };
 }

 if (validSingles.includes(clean)) {
 return { val: [clean], typ: 'singel' };
 }

 // Försök med mellanslag: "1 2", "1 X 2", etc.
 const parts = input.toUpperCase().trim().split(/\s+/);
 const valid = parts.filter(p => ['1', 'X', '2'].includes(p));
 if (valid.length === parts.length && valid.length >= 1 && valid.length <= 3) {
 const ordered = ['1', 'X', '2'].filter(s => valid.includes(s));
 const typ = ordered.length === 1 ? 'singel' : ordered.length === 2 ? 'halvgardering' : 'helgardering';
 return { val: ordered, typ };
 }

 return null;
}

// Formatera val för bekräftelse — "1/2 ✓", "X ✓", "1/X/2 ✓"
function formatValConfirm(val) {
 return val.join('/') + ' ✓';
}

// Formatera val för radvisning — "1/2", "X", etc.
function formatValDisplay(val) {
 return val.join('/');
}

// Symbolrad — tre emojis, ingen text
// PRE:  🟡=spelat, ⚪=ospelat
// LIVE: 🟢=spelat+matchar, 🟡=spelat+ej match, 🔴=ospelat+matchar, ⚪=övrigt
// FT:   🟢=spelat+matchar, 🔴=ospelat+matchar, ⚪=övrigt
function formatSymbols(val, status, result) {
 const signs = ['1', 'X', '2'];
 if (!status || status === 'PRE') {
  return signs.map(s => val.includes(s) ? '🟡' : '⚪').join('');
 }
 if (status === 'LIVE') {
  return signs.map(s => {
   const played = val.includes(s);
   const matches = s === result;
   if (played && matches) return '🟢';
   if (played && !matches) return '🟡';
   if (!played && matches) return '🔴';
   return '⚪';
  }).join('');
 }
 // FT
 return signs.map(s => {
  const played = val.includes(s);
  const matches = s === result;
  if (played && matches) return '🟢';
  if (!played && matches) return '🔴';
  return '⚪';
 }).join('');
}

// Förkorta lagnamn enligt FORMAT.md: max 18 tecken
function shortenTeam(name) {
 if (!name) return '';
 let s = name;
 s = s.replace(/\bUnited\b/g, 'Utd');
 s = s.replace(/\bRovers\b/g, 'R.');
 s = s.replace(/\bTown\b/g, '');
 s = s.replace(/\bCity\b/g, 'C.');
 s = s.replace(/\bWanderers\b/g, 'W.');
 s = s.replace(/\bAthletic\b/g, 'Ath.');
 s = s.replace(/\bAlexandra\b/g, 'Alex');
 s = s.replace(/\bCounty\b/g, 'Co.');
 s = s.replace(/\bMilton Keynes Dons\b/g, 'MK Dons');
 s = s.trim().replace(/\s+/g, ' ');
 if (s.length > 18) s = s.slice(0, 18).trim();
 return s;
}

// Kolumnbredd för lagnamn — dynamisk bortalag-förkortning om > maxLen
function padTeams(hemma, borta, maxLen = 24) {
 let h = shortenTeam(hemma);
 let b = shortenTeam(borta);
 let name = `${h} - ${b}`;
 // Om för långt — korta bortalaget från slutet, min 3 bokstäver
 while (name.length > maxLen && b.length > 3) {
  b = b.slice(0, b.length - 1).trim();
  name = `${h} - ${b}`;
 }
 return name.padEnd(maxLen);
}

// Extrahera omgångsnummer — "Stryktipset v 13, stänger..." → "13"
function parseOmgang(omgang) {
 if (!omgang) return '';
 const match = String(omgang).match(/\d+/);
 return match ? match[0] : String(omgang);
}

// Stänger-datum till läsbart format
function formatStanger(isoString) {
 if (!isoString) return '';
 // Om det inte ser ut som ISO-datum, returnera som det är
 if (!/^\d{4}-\d{2}-\d{2}/.test(isoString)) return String(isoString);
 try {
 const d = new Date(isoString);
 if (isNaN(d.getTime())) return String(isoString);
 const days = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
 const day = days[d.getDay()];
 const time = d.toTimeString().slice(0, 5);
 return `${time} ${day}`;
 } catch (e) {
 return String(isoString);
 }
}

// Tid-kolumn för PRE-matcher: idag → "16:00", annan dag → "Sö"
function formatPreTime(m) {
 const iso = m.starttid || m.tid || '';
 if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
  const d = new Date(iso);
  if (!isNaN(d.getTime())) {
   const now = new Date();
   const sameDay = d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate();
   if (sameDay) {
    return d.toTimeString().slice(0, 5);
   }
   return ['Sö','Må','Ti','On','To','Fr','Lö'][d.getDay()];
  }
 }
 return m.tid || '';
}

// Bygger den slutliga radvisningen efter match 13
function buildFinalDisplay() {
 const { spel, omgang, stanger, booked } = bookingState;

 const spelLabel = spel === 'stryktipset' ? 'STRYKTIPSET'
 : spel === 'europatipset' ? 'EUROPATIPSET'
 : 'TOPPTIPSET';

 const omgNr = parseOmgang(omgang);
 const total = booked.length;
 const singlar = booked.filter(m => m.typ === 'singel').length;
 const halvgar = booked.filter(m => m.typ === 'halvgardering').length;
 const helgar = booked.filter(m => m.typ === 'helgardering').length;

 let header = `<pre>📊 ${spelLabel} — OMGÅNG ${omgNr}\n`;
 header += `Stänger ${formatStanger(stanger)}\n\n`;
 header += `🎯 0 rätt | ⚽ 0 igång | 🕐 ${total} väntar\n\n`;

 // Radinnehål — kolumnordning: nr. lag  val  tid  symboler
 const lines = booked.map((m, i) => {
 const nr = String(m.nr).padStart(2);
 const teams = padTeams(m.hemma, m.borta);
 const val = formatValDisplay(m.val).padEnd(5);
 const tid = m.tid ? m.tid.padEnd(5) : '     ';
 const syms = formatSymbols(m.val);

 let line = `${nr}. ${teams} ${val} ${tid} ${syms}`;

 const breakAfter = spel === 'stryktipset' ? [3, 6, 10]
 : spel === 'europatipset' ? [3, 6]
 : [];

 if (breakAfter.includes(m.nr)) {
 line += '\n';
 }
 return line;
 });

 // Signatur-avslutning beroende på radtyp
 let signatur = '';
 if (helgar >= 3) {
 signatur = `Three full covers. Either genius or degenerate. Let's find out. — Bud`;
 } else if (halvgar >= 2 && singlar === 0) {
 signatur = `All hedged. Smart or weak? The book will tell us. — Bud`;
 } else if (singlar === total) {
 signatur = `Thirteen singles. Balls or stupidity. Let's go. — Bud`;
 } else {
 signatur = `Sharp singles where we have edge, covers where we don't. Let's hunt. — Bud`;
 }

 return header + lines.join('\n') + '\n\n' + signatur + `</pre>`;
}

// Spara till aktuell-rad.json + resolva fixture_id
function saveRadFile() {
 const { spel, omgang, stanger, booked } = bookingState;

 const data = {
 spel,
 omgang,
 stanger,
 matcher: booked.map(m => ({
 nr: m.nr,
 hemma: m.hemma,
 borta: m.borta,
 val: m.val,
 typ: m.typ,
 odds: m.odds || {},
 tid: m.tid || '',
 starttid: m.starttid || ''
 }))
 };

 const radFile = CONFIG.radFiles[spel] || CONFIG.radFiles.stryktipset;
 fs.writeFileSync(radFile, JSON.stringify(data, null, 2));
 console.log(`[booking] Saved to ${radFile}`);

 // Resolva fixture_id i bakgrunden
 try {
  const { resolveAll } = require('/Users/lukas/Sportbot/resolve-fixtures');
  resolveAll(radFile).then(ok => {
   console.log(`[booking] Fixture resolve: ${ok ? 'OK' : 'inga matchade'}`);
  }).catch(e => {
   console.error(`[booking] Fixture resolve error:`, e.message);
  });
 } catch(e) {
  console.error(`[booking] Could not load resolve-fixtures:`, e.message);
 }
}

// ─── Visa TT-omgångar ────────────────────────────────────────────────────────

async function showTTRounds() {
 const schema = loadSchema('topptipset');
 if (!schema) {
  await sendTelegram(`No TT schema loaded. Run hamta-topptipset.py first. — Bud`);
  return;
 }

 const rounds = Array.isArray(schema) ? schema : schema.omgangar || [schema];
 const now = new Date();
 const dagar = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];

 const lines = rounds.map(r => {
  const closes = new Date(r.spelstopp || r.stanger);
  const closed = closes <= now;
  const dag = dagar[closes.getDay()];
  const tid = closes.toTimeString().slice(0, 5);
  const status = closed ? '🔒' : '🟢';
  const label = r.beskrivning || r.omgang_nr || '?';
  const matches = (r.matcher || []).slice(0, 3).map(m => `${m.hemma}-${m.borta}`).join('\n   ');
  return `${status} ${label}\n   Stänger ${dag} ${tid}\n   ${matches}`;
 });

 const openCount = rounds.filter(r => new Date(r.spelstopp || r.stanger) > now).length;
 await sendTelegram(`<pre>TOPPTIPSET — ${rounds.length} omgångar (${openCount} öppna)\n\n${lines.join('\n\n')}</pre>\n\n"boka tt" to lock it in. — Bud`);
}

// ─── Flödeslogik ──────────────────────────────────────────────────────────────

// Starta bokning — ladda schema, initiera state
async function startBooking(spel) {
 const schema = loadSchema(spel);

 if (!schema) {
 await sendTelegram(`No schema found for ${spel}. Gordon needs to fetch it first.`);
 return;
 }

 // Topptipset: kan ha flera omgångar
 if (spel === 'topptipset') {
 const rounds = Array.isArray(schema) ? schema : schema.omgangar || [schema];

 // Filtrera: bara dagens öppna omgångar
 const now = new Date();
 const today = now.toDateString();
 const openRounds = rounds.filter(r => {
  if (!r.spelstopp && !r.stanger) return true;
  const closes = new Date(r.spelstopp || r.stanger);
  return closes > now && closes.toDateString() === today;
 });

 if (openRounds.length === 0) {
  await sendTelegram(`No TT rounds open today. Check "tt imorgon" for tomorrow. — Bud`);
  return;
 }

 if (openRounds.length > 1) {
  // Fråga vilken omgång
  bookingState.active = true;
  bookingState.spel = spel;
  bookingState.awaitingRoundSelect = true;
  bookingState.availableRounds = openRounds;

  const dagar = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
  const lines = openRounds.map((r, i) => {
   const closes = new Date(r.spelstopp || r.stanger);
   const dag = dagar[closes.getDay()];
   const tid = closes.toTimeString().slice(0, 5);
   const matchCount = (r.matcher || []).length;
   const firstTwo = (r.matcher || []).slice(0, 2).map(m => `${m.hemma}-${m.borta}`).join(', ');
   const label = r.beskrivning || r.omgang_nr || r.omgang || '?';
   return `${i + 1}. ${label}\n   Stänger ${dag} ${tid} · ${matchCount} matcher\n   ${firstTwo}`;
  });

  await sendTelegram(`Which round?\n\n${lines.join('\n\n')}`);
  return;
 }

 // Bara en öppen — kör direkt
 await initRound(spel, openRounds[0]);
 return;
 }

 // Stryktipset / Europatipset — alltid en omgång
 const round = Array.isArray(schema) ? schema[0] : schema;
 await initRound(spel, round);
}

// Initiera en specifik omgång
async function initRound(spel, round) {
 bookingState.active = true;
 bookingState.spel = spel;
 bookingState.omgang = round.omgang || round.omgang_nr || round.round || '?';
 bookingState.stanger = round.spelstopp || round.stanger || round.closes || null;
 bookingState.allMatches = round.matcher || round.matches || [];
 bookingState.booked = [];
 bookingState.currentIndex = 0;
 bookingState.awaitingRoundSelect = false;

 const first = bookingState.allMatches[0];
 if (!first) {
 await sendTelegram(`Schema is empty for ${spel}. Something went wrong.`);
 resetState();
 return;
 }

 const oddsStr = formatOdds(first);
 await sendTelegram(`🔥 My friend — shoot.\n\nMatch 1 — ${first.hemma} - ${first.borta} ${oddsStr}`);
}

// Hantera omgångsval (topptipset)
async function handleRoundSelect(input) {
 const choice = parseInt(input.trim());
 if (isNaN(choice) || choice < 1 || choice > bookingState.availableRounds.length) {
 await sendTelegram(`Pick a number between 1 and ${bookingState.availableRounds.length}.`);
 return;
 }

 const round = bookingState.availableRounds[choice - 1];
 await initRound(bookingState.spel, round);
}

// Hantera teckensvar för en match
async function handleMatchInput(input) {
 const selection = parseSelection(input);

 if (!selection) {
 await sendTelegram(`Didn't catch that. Send 1, 2, X — or combinations like 1 2, 1 X, 1 X 2.`);
 return;
 }

 const currentMatch = bookingState.allMatches[bookingState.currentIndex];
 if (!currentMatch) {
 await sendTelegram(`Something's off — no match at index ${bookingState.currentIndex}.`);
 return;
 }

 // Spara
 bookingState.booked.push({
 nr: currentMatch.nr || currentMatch.match_nummer || bookingState.currentIndex + 1,
 hemma: currentMatch.hemma,
 borta: currentMatch.borta,
 val: selection.val,
 typ: selection.typ,
 odds: currentMatch.odds || {},
 tid: currentMatch.tid || currentMatch.kickoff || '',
 starttid: currentMatch.starttid || ''
 });

 bookingState.currentIndex++;

 // Är det sista matchen?
 if (bookingState.currentIndex >= bookingState.allMatches.length) {
 // Bekräfta sista tecken
 await sendTelegram(`${formatValConfirm(selection.val)}\n\nNice. 🔒`);

 // Spara JSON
 saveRadFile();

 // Skicka hela raden
 const display = buildFinalDisplay();
 await sendTelegram(display);

 resetState();
 return;
 }

 // Nästa match
 const next = bookingState.allMatches[bookingState.currentIndex];
 const oddsStr = formatOdds(next);
 const nextNr = bookingState.currentIndex + 1;

 await sendTelegram(`${formatValConfirm(selection.val)}\n\nMatch ${nextNr} — ${next.hemma} - ${next.borta} ${oddsStr}`);
}

// ─── Huvudfunktion — anropas från telegram-listener ───────────────────────────

/**
 * processMessage(text)
 * Anropas av telegram-listener för varje meddelande från Lukas.
 * Returnerar true om booking.js hanterade meddelandet, false annars.
 */
async function processMessage(text) {
 if (!text || typeof text !== 'string') return false;

 const lower = text.toLowerCase().trim();

 // ── Avbryt pågående bokning
 if (lower === 'avbryt' || lower === 'cancel') {
 if (bookingState.active) {
 resetState();
 await sendTelegram(`Booking cancelled. Clean slate. — Bud`);
 return true;
 }
 return false;
 }

 // ── Visa tillgängliga TT-omgångar
 const ttPreviewTriggers = ['tt imorgon', 'visa tt omgångar', 'tt omgångar', 'vilka tt'];
 if (ttPreviewTriggers.some(t => lower.includes(t))) {
  await showTTRounds();
  return true;
 }

 // ── Trigger: starta ny bokning
 const stryktriggers = ['boka stryket', 'boka stryktipset', 'boka stryk'];
 const eurotriggers = ['boka europa', 'boka et', 'boka europatipset'];
 const topptriggers = ['boka tt', 'boka topptipset', 'boka toppan'];

 if (stryktriggers.some(t => lower.includes(t))) {
 resetState();
 await startBooking('stryktipset');
 return true;
 }
 if (eurotriggers.some(t => lower.includes(t))) {
 resetState();
 await startBooking('europatipset');
 return true;
 }
 if (topptriggers.some(t => lower.includes(t))) {
 resetState();
 await startBooking('topptipset');
 return true;
 }

 // ── Pågående bokning: omgångsval (topptipset)
 if (bookingState.active && bookingState.awaitingRoundSelect) {
 await handleRoundSelect(text);
 return true;
 }

 // ── Pågående bokning: teckensvar
 if (bookingState.active) {
 await handleMatchInput(text);
 return true;
 }

 return false;
}

// ─── Export & standalone-körning ──────────────────────────────────────────────

// Bygga display direkt från sparad rad (inte från bookingState)
// Räkna ut result-tecken från score "1-0" → "1", "1-1" → "X", "0-1" → "2"
function scoreToResult(score) {
 if (!score) return null;
 const parts = score.split('-').map(Number);
 if (parts.length !== 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;
 if (parts[0] > parts[1]) return '1';
 if (parts[0] === parts[1]) return 'X';
 return '2';
}

function displayFromRadFile(radData) {
 const { spel, matcher } = radData;
 const singlar = matcher.filter(m => m.typ === 'singel').length;
 const halvgar = matcher.filter(m => m.typ === 'halvgardering').length;
 const helgar = matcher.filter(m => m.typ === 'helgardering').length;

 const card = displayCompact(radData);

 // Signatur som separat meddelande
 let signatur = '';
 if (helgar >= 3) {
  signatur = `Three full covers. Either genius or degenerate. Let's find out. — Bud`;
 } else if (halvgar >= 2 && singlar === 0) {
  signatur = `All hedged. Smart or weak? The book will tell us. — Bud`;
 } else if (singlar === matcher.length) {
  signatur = `Thirteen singles. Balls or stupidity. Let's go. — Bud`;
 } else {
  signatur = `Sharp singles where we have edge, covers where we don't. Let's hunt. — Bud`;
 }

 return { card, signatur };
}

function smartTruncate(hemma, borta, maxLen) {
 let h = hemma, b = borta;
 while (h.length + 1 + b.length > maxLen) {
  if (h.length >= b.length) h = h.substring(0, h.length - 1);
  else b = b.substring(0, b.length - 1);
 }
 return h.trimEnd() + '-' + b.trimEnd();
}

function displayCompact(radData) {
 const { spel, omgang, stanger, matcher } = radData;

 const spelLabel = spel === 'stryktipset' ? 'STRYKTIPSET'
  : spel === 'europatipset' ? 'EUROPATIPSET'
  : 'TOPPTIPSET';

 const omgNr = parseOmgang(omgang);

 let ratt = 0, fel = 0, live = 0, pre = 0;
 const omgangStartad = matcher.some(x => {
  const s = (x.status || 'PRE').toUpperCase();
  return s === 'LIVE' || s === 'FT';
 });
 matcher.forEach(m => {
  const st = (m.status || 'PRE').toUpperCase();
  const r = scoreToResult(m.score);
  const isHelgar = m.typ === 'helgardering' || (m.val && m.val.length === 3);
  if (st === 'FT') {
   if (r && m.val.some(v => v.toUpperCase() === r)) ratt++;
   else fel++;
  } else if (st === 'LIVE') {
   live++;
   if (r && m.val.some(v => v.toUpperCase() === r)) ratt++;
  } else {
   pre++;
   // Ej startad = 0-0 = X. Om vi har X i raden → rätt
   if (omgangStartad && m.val.some(v => v.toUpperCase() === 'X')) ratt++;
  }
 });

 let o = `<pre>${spelLabel} V${omgNr}\n`;
 o += `${ratt}🟢 ${fel}🔴 ${live}⚽ ${pre}🕐\n\n`;

 matcher.forEach(m => {
  const nr = String(m.nr).padStart(2);
  const st = (m.status || 'PRE').toUpperCase();
  const r = scoreToResult(m.score);
  const played = r ? m.val.some(v => v.toUpperCase() === r) : false;

  // En symbol — alla vita om ingen match startad
  const omgangStartad = matcher.some(x => {
   const s = (x.status || 'PRE').toUpperCase();
   return s === 'LIVE' || s === 'FT';
  });

  let icon;
  const isHelgar = m.typ === 'helgardering' || (m.val && m.val.length === 3);
  if (!omgangStartad) {
   icon = '🕐';
  } else if (st === 'PRE' || st === 'SAKNAS' || !r) {
   // Ej startad = 0-0 = X. Har vi X → grön, annars vit
   const hasX = m.val && m.val.some(v => v.toUpperCase() === 'X');
   icon = hasX ? '🟢' : '⚪';
  } else {
   icon = played ? '🟢' : '🔴';
  }

  // Val: kompakt
  let val;
  if (m.typ === 'helgardering') val = 'H';
  else val = m.val.join('');

  // Score/tid
  let score;
  if (st === 'FT') score = m.score;
  else if (st === 'LIVE') score = m.score;
  else score = formatPreTime(m);

  // Status-ikon
  let lock = '';
  if (st === 'FT') lock = '🔒';
  else if (st === 'LIVE') lock = '⚽';

  // Beräkna utrymme för lag
  // Format: {icon} {nr} {teams} {val} {score}{lock}
  // icon=2w nr=2 val=max3 score=max5 lock=2w spaces=4
  // Total budget ~33w → teams = 33-2-2-3-5-2-4 = 15
  const teams = smartTruncate(m.hemma, m.borta, 12);

  o += `${nr} ${teams.padEnd(13)}${val.padEnd(3)} ${score}${lock}${icon}\n`;

  const breakAfter = spel === 'stryktipset' ? [3, 6, 10]
   : spel === 'europatipset' ? [3, 6, 9]
   : spel === 'topptipset' ? [4]
   : [];
  if (breakAfter.includes(m.nr)) o += '\n';
 });

 // Utdelning (om finns)
 if (radData.payback && radData.payback.length > 0) {
  o += '\n';
  for (const p of radData.payback) {
   o += `💰 ${p.number} rätt: ${p.amount} kr`;
   if (p.winners) o += ` (${p.winners} st)`;
   o += '\n';
  }
 }

 o += '</pre>';
 return o;
}

module.exports = { processMessage, resetState, buildFinalDisplay, displayFromRadFile, displayCompact };

// Standalone test — kör direkt med: node booking.js test
if (require.main === module && process.argv[2] === 'test') {
 console.log('booking.js loaded OK');
 console.log('parseSelection tests:');
 ['1', '2', 'X', '1 2', '12', '1X', 'X2', '1 X 2', '1X2'].forEach(t => {
 console.log(` "${t}" →`, JSON.stringify(parseSelection(t)));
 });
}
