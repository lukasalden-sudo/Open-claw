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
 radFile: '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json',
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

// Symbolrad för en match — 🟡 för spelade tecken, ⬜ för ospelda (pre-match)
function formatSymbols(val) {
 return ['1', 'X', '2']
 .map(s => val.includes(s) ? `🟡${s}` : `⬜${s}`)
 .join('·');
}

// Kolumnbredd för lagnamn — paddas för att hålla grafiken rak
function padTeams(hemma, borta, width = 24) {
 const name = `${hemma} - ${borta}`;
 return name.padEnd(width);
}

// Stänger-datum till läsbart format
function formatStanger(isoString) {
 if (!isoString) return '';
 try {
 const d = new Date(isoString);
 const days = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
 const day = days[d.getDay()];
 const time = d.toTimeString().slice(0, 5);
 return `${time} ${day}`;
 } catch (e) {
 return isoString;
 }
}

// Bygger den slutliga radvisningen efter match 13
function buildFinalDisplay() {
 const { spel, omgang, stanger, booked } = bookingState;

 const spelLabel = spel === 'stryktipset' ? 'STRYKTIPSET'
 : spel === 'europatipset' ? 'EUROPATIPSET'
 : 'TOPPTIPSET';

 const total = booked.length;
 const singlar = booked.filter(m => m.typ === 'singel').length;
 const halvgar = booked.filter(m => m.typ === 'halvgardering').length;
 const helgar = booked.filter(m => m.typ === 'helgardering').length;

 let header = `📊 ${spelLabel} — OMGÅNG ${omgang}\n`;
 header += `Stänger ${formatStanger(stanger)}\n\n`;
 header += `🎯 0 rätt | ⚽ 0 igång | 🕐 ${total} väntar\n\n`;

 // Radinnehål
 const lines = booked.map((m, i) => {
 const nr = String(m.nr).padStart(2);
 const teams = padTeams(m.hemma, m.borta);
 const syms = formatSymbols(m.val);
 const val = formatValDisplay(m.val).padEnd(5);
 const tid = m.tid ? `🕐 ${m.tid}` : '';

 // Radbrytning efter match 3, 6, 10 på stryktipset (13 matcher)
 // Och efter match 3, 6 på europatipset (8 matcher)
 let line = `${nr}. ${teams} ${syms} ${val} ${tid}`;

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

 return header + lines.join('\n') + '\n\n' + signatur;
}

// Spara till aktuell-rad.json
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
 tid: m.tid || ''
 }))
 };

 fs.writeFileSync(CONFIG.radFile, JSON.stringify(data, null, 2));
 console.log(`[booking] Saved to ${CONFIG.radFile}`);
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

 if (rounds.length > 1) {
 // Fråga vilken omgång
 bookingState.active = true;
 bookingState.spel = spel;
 bookingState.awaitingRoundSelect = true;
 bookingState.availableRounds = rounds;

 const now = new Date();
 const lines = rounds.map((r, i) => {
 const first = r.matcher ? r.matcher[0] : null;
 const firstMatch = first ? `${first.hemma} - ${first.borta} first` : 'Unknown';
 const closes = r.stanger ? formatStanger(r.stanger) : '?';

 // Är den stängd idag?
 const closeDate = new Date(r.stanger);
 const isToday = closeDate.toDateString() === now.toDateString();
 const isTomorrow = closeDate - now < 86400000 * 2 && closeDate > now;
 const closesLabel = isToday ? 'closes today' : isTomorrow ? 'closes tomorrow' : `closes ${closes}`;

 return `${i + 1} — Round ${r.omgang} · ${firstMatch} (${closesLabel} ${closeDate.toTimeString().slice(0,5)})`;
 });

 await sendTelegram(`Three rounds open. Which one?\n\n${lines.join('\n')}`);
 return;
 }

 // Bara en omgång — kör direkt
 await initRound(spel, rounds[0]);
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
 bookingState.omgang = round.omgang || round.round || '?';
 bookingState.stanger = round.stanger || round.closes || null;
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
 nr: currentMatch.nr || bookingState.currentIndex + 1,
 hemma: currentMatch.hemma,
 borta: currentMatch.borta,
 val: selection.val,
 typ: selection.typ,
 odds: currentMatch.odds || {},
 tid: currentMatch.tid || currentMatch.kickoff || ''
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

module.exports = { processMessage, resetState };

// Standalone test — kör direkt med: node booking.js test
if (require.main === module && process.argv[2] === 'test') {
 console.log('booking.js loaded OK');
 console.log('parseSelection tests:');
 ['1', '2', 'X', '1 2', '12', '1X', 'X2', '1 X 2', '1X2'].forEach(t => {
 console.log(` "${t}" →`, JSON.stringify(parseSelection(t)));
 });
}
