#!/usr/bin/env node
/**
 * check-europatipset-daily.js
 *
 * Daglig check för Europatipset + Topptipset (kl 08:00)
 * - Hämtar från Svenska Spels API
 * - Jämför med befintlig schema-fil
 * - Om ny omgång: ersätter hela filen
 * - Skickar samlat Telegram-meddelande om uppdateringar gjorts
 * - Logg: ~/Sportbot/logg/europatipset-check.log
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const expandPath = (p) => p.replace(/^~/, HOME);

const CONFIG = {
  budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
  lukasId: 1925082628,
  logFile: expandPath('~/Sportbot/logg/europatipset-check.log'),
  spel: [
    {
      namn: 'europatipset',
      label: 'Europatipset',
      apiUrl: 'https://api.spela.svenskaspel.se/draw/1/europatipset/draws',
      schemaFile: expandPath('~/Sportbot/aktiva-tips/schema-europatipset.json')
    },
    {
      namn: 'topptipset',
      label: 'Topptipset',
      apiUrl: 'https://api.spela.svenskaspel.se/draw/1/topptipset/draws',
      schemaFile: expandPath('~/Sportbot/aktiva-tips/schema-topptipset.json')
    }
  ]
};

function log(msg) {
  const timestamp = new Date().toISOString();
  const logMsg = `[${timestamp}] ${msg}`;
  console.log(logMsg);
  try {
    const dir = path.dirname(CONFIG.logFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(CONFIG.logFile, logMsg + '\n');
  } catch(e) {
    console.error('Error writing log:', e.message);
  }
}

function fetchDraws(apiUrl) {
  return new Promise((resolve, reject) => {
    https.get(apiUrl, { timeout: 10000 }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve(json.draws || []);
        } catch(e) {
          reject(new Error(`JSON parse error: ${e.message}`));
        }
      });
    }).on('error', reject).on('timeout', function() {
      this.destroy();
      reject(new Error('API timeout'));
    });
  });
}

function buildMatches(draw) {
  return (draw.drawEvents || []).map(e => {
    const m = e.match;
    const f = e.svenskaFolket || {};
    const ttt = e.tioTidningarsTips;
    const startOdds = e.startOdds || e.odds;
    return {
      fixture_id: m.matchId,
      match_nummer: e.eventNumber,
      hemma: m.participants[0].name,
      borta: m.participants[1].name,
      liga: m.league.name,
      starttid: m.matchStart,
      odds: {
        one: e.odds ? e.odds.one : '0',
        x: e.odds ? e.odds.x : '0',
        two: e.odds ? e.odds.two : '0'
      },
      startodds: {
        one: startOdds ? startOdds.one : '0',
        x: startOdds ? startOdds.x : '0',
        two: startOdds ? startOdds.two : '0'
      },
      streckning: { one: f.one || 0, x: f.x || 0, two: f.two || 0 },
      tio_tidningar: {
        one: ttt ? ttt.one : null,
        x: ttt ? ttt.x : null,
        two: ttt ? ttt.two : null
      },
      val: null,
      gardering: []
    };
  });
}

function buildSchema(produkt, draw, matches) {
  return {
    produkt,
    omgang: draw.regCloseDescription,
    spelstopp: draw.regCloseTime,
    omsattning: draw.currentNetSale,
    jackpot: draw.fund || null,
    hamtad: new Date().toISOString(),
    matcher: matches
  };
}

function readExisting(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch(e) {
    log(`WARN: Kunde inte läsa ${filePath}: ${e.message}`);
    return null;
  }
}

function saveSchema(schema, filePath) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(schema, null, 2), 'utf8');
    log(`OK: Schema sparad: ${filePath}`);
    return true;
  } catch(e) {
    log(`ERROR: Kunde inte spara schema: ${e.message}`);
    return false;
  }
}

function sendTelegram(text) {
  return new Promise((resolve) => {
    const data = JSON.stringify({
      chat_id: CONFIG.lukasId,
      text,
      parse_mode: 'HTML'
    });
    const req = https.request({
      hostname: 'api.telegram.org',
      path: `/bot${CONFIG.budToken}/sendMessage`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.ok) log('OK: Telegram-meddelande skickat');
          else log(`WARN: Telegram error: ${json.description}`);
        } catch(e) {}
        resolve();
      });
    });
    req.on('error', (e) => { log(`ERROR: Telegram: ${e.message}`); resolve(); });
    req.write(data);
    req.end();
  });
}

async function checkSpel(spel) {
  log(`Kollar ${spel.label}...`);
  try {
    const draws = await fetchDraws(spel.apiUrl);
    const openDraws = draws.filter(d => d.drawState === 'Open');

    if (openDraws.length === 0) {
      log(`INFO: Ingen öppen ${spel.label}-omgång`);
      return null;
    }

    const draw = openDraws[0];
    const matches = buildMatches(draw);
    const newSchema = buildSchema(spel.namn, draw, matches);
    const existing = readExisting(spel.schemaFile);

    if (existing && existing.omgang === newSchema.omgang) {
      log(`INFO: Samma omgång redan sparad (${newSchema.omgang})`);
      return null;
    }

    log(`ACTION: Nytt ${spel.label}: ${newSchema.omgang}`);
    if (saveSchema(newSchema, spel.schemaFile)) {
      return { label: spel.label, omgang: newSchema.omgang, matcher: matches.length };
    }
    return null;
  } catch(e) {
    log(`ERROR: ${spel.label} — ${e.message}`);
    return null;
  }
}

async function main() {
  log('═════════════════════════════════════════');
  log('Schema-check (Europatipset + Topptipset) — START');
  log('═════════════════════════════════════════');

  const updates = [];

  for (const spel of CONFIG.spel) {
    const result = await checkSpel(spel);
    if (result) updates.push(result);
  }

  if (updates.length > 0) {
    const parts = updates.map(u => `${u.label} ${u.omgang} (${u.matcher} matcher)`);
    await sendTelegram(`📋 <b>Schema uppdaterat</b>\n${parts.join('\n')}\n\n<i>Boka med "boka europa" / "boka TT"</i>`);
  } else {
    log('INFO: Inga uppdateringar — ingen Telegram-notis');
  }

  log('═════════════════════════════════════════');
  log(`✅ COMPLETE: ${updates.length} uppdateringar`);
  log('═════════════════════════════════════════');
}

main();
