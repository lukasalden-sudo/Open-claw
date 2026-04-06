#!/usr/bin/env node
/**
 * Test: Logga Svenska Spel resultat-API var 5:e minut
 * Startar 19:45, slutar 22:30
 */
const https = require('https');
const fs = require('fs');

const LOG_FILE = '/Users/lukas/Sportbot/svs-live-log.txt';
const URL = 'https://api.spela.svenskaspel.se/draw/1/topptipsetfamily/draws/result';
const START_HOUR = 19, START_MIN = 45;
const STOP_HOUR = 22, STOP_MIN = 30;
const INTERVAL = 5 * 60 * 1000;

function fetch() {
 return new Promise((resolve) => {
  https.get(URL, (res) => {
   let data = '';
   res.on('data', c => data += c);
   res.on('end', () => resolve(data));
  }).on('error', (e) => resolve(`ERROR: ${e.message}`));
 });
}

function timestamp() {
 return new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' });
}

async function poll() {
 const now = new Date();
 const h = now.getHours(), m = now.getMinutes();

 if (h > STOP_HOUR || (h === STOP_HOUR && m >= STOP_MIN)) {
  console.log(`[${timestamp()}] 22:30 passerat — avslutar`);
  process.exit(0);
 }

 console.log(`[${timestamp()}] Pollar Svenska Spel...`);
 const raw = await fetch();

 let pretty;
 try { pretty = JSON.stringify(JSON.parse(raw), null, 2); }
 catch(e) { pretty = raw; }

 const block = `\n=== ${timestamp()} ===\n${pretty}\n`;
 fs.appendFileSync(LOG_FILE, block);
 console.log(`[${timestamp()}] Sparat (${pretty.length} tecken)`);
}

// Vänta tills 19:45
const now = new Date();
const start = new Date(now);
start.setHours(START_HOUR, START_MIN, 0, 0);
if (start <= now) start.setDate(start.getDate() + 1);

const waitMs = start - now;
const waitMin = Math.round(waitMs / 60000);
console.log(`[${timestamp()}] Väntar till 19:45 (${waitMin} min)`);
console.log(`[${timestamp()}] Första anrop: ${start.toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' })}`);
console.log(`[${timestamp()}] Avslutar: 22:30`);

setTimeout(() => {
 poll();
 setInterval(poll, INTERVAL);
}, waitMs);
