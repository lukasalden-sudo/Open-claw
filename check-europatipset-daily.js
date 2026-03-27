#!/usr/bin/env node
/**
 * check-europatipset-daily.js
 * 
 * Daglig check för nytt Europatipset (kl 12:00)
 * - Hämtar från Svenska Spels API
 * - Jämför med befintlig schema-europatipset.json
 * - Om nytt: ersätter JSON och uppdaterar schema.json
 * - Skickar Telegram-meddelande om nytt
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
  euroPaths: {
    schema: expandPath('~/Sportbot/aktiva-tips/schema-europatipset.json'),
    generic: expandPath('~/Sportbot/aktiva-tips/schema.json')
  },
  logFile: expandPath('~/Sportbot/logg/europatipset-check.log'),
  apiUrl: 'https://api.spela.svenskaspel.se/draw/1/europatipset/draws'
};

/**
 * Loggning
 */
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

/**
 * Hämta Europatipset från Svenska Spel API
 */
function fetchEuropatipset() {
  return new Promise((resolve, reject) => {
    https.get(CONFIG.apiUrl, { timeout: 10000 }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          const draws = json.draws || [];
          
          if (draws.length === 0) {
            log('INFO: Ingen öppen Europatipset-omgang');
            resolve(null);
            return;
          }
          
          const draw = draws[0];
          if (draw.drawState !== 'Open') {
            log('INFO: Europatipset-omgång är stängd');
            resolve(null);
            return;
          }
          
          log(`INFO: Hämtad Europatipset-omgang: ${draw.regCloseDescription}`);
          resolve(draw);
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

/**
 * Bygg matcher från draw
 */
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
      streckning: { 
        one: f.one || 0, 
        x: f.x || 0, 
        two: f.two || 0 
      },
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

/**
 * Bygg schema (samma struktur som hamta-kuponger.py)
 */
function buildSchema(draw, matches) {
  return {
    produkt: 'europatipset',
    omgang: draw.regCloseDescription,
    spelstopp: draw.regCloseTime,
    omsattning: draw.currentNetSale,
    jackpot: draw.fund || null,
    hamtad: new Date().toISOString(),
    matcher: matches
  };
}

/**
 * Läs befintlig schema
 */
function readExistingSchema() {
  try {
    if (!fs.existsSync(CONFIG.euroPaths.schema)) return null;
    return JSON.parse(fs.readFileSync(CONFIG.euroPaths.schema, 'utf8'));
  } catch(e) {
    log(`WARN: Kunde inte läsa befintlig schema: ${e.message}`);
    return null;
  }
}

/**
 * Spara schema till JSON
 */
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

/**
 * Skicka Telegram-meddelande
 */
function sendTelegram(schema) {
  const jackpot = schema.jackpot ? `${schema.jackpot}` : 'Ingen jackpot';
  let msg = `<b>🎲 NYT EUROPATIPSET</b>\n`;
  msg += `<b>${schema.omgang}</b>\n`;
  msg += `Spelstopp: ${schema.spelstopp.slice(0, 10)} kl ${schema.spelstopp.slice(11, 16)}\n`;
  msg += `Jackpot: ${jackpot}\n`;
  msg += `Matcher: ${schema.matcher.length}\n\n`;
  msg += `<i>Boka med: "boka europa"</i>`;
  
  return new Promise((resolve) => {
    const data = JSON.stringify({
      chat_id: CONFIG.lukasId,
      text: msg,
      parse_mode: 'HTML'
    });
    
    const options = {
      hostname: 'api.telegram.org',
      path: `/bot${CONFIG.budToken}/sendMessage`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length }
    };
    
    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.ok) {
            log('OK: Telegram-meddelande skickat');
            resolve(true);
          } else {
            log(`WARN: Telegram error: ${json.description}`);
            resolve(false);
          }
        } catch(e) {
          log(`ERROR: Telegram parse error: ${e.message}`);
          resolve(false);
        }
      });
    });
    
    req.on('error', (e) => {
      log(`ERROR: Telegram request error: ${e.message}`);
      resolve(false);
    });
    
    req.write(data);
    req.end();
  });
}

/**
 * Huvudprogram
 */
async function main() {
  log('═════════════════════════════════════════');
  log('Europatipset daglig check — START');
  log('═════════════════════════════════════════');
  
  try {
    // 1. Hämta från API
    const draw = await fetchEuropatipset();
    if (!draw) {
      log('INFO: Ingen åtgärd krävs');
      return;
    }
    
    // 2. Bygg ny schema
    const matches = buildMatches(draw);
    const newSchema = buildSchema(draw, matches);
    
    // 3. Läs befintlig
    const existingSchema = readExistingSchema();
    
    // 4. Jämför omgång
    if (existingSchema && existingSchema.omgang === newSchema.omgang) {
      log(`INFO: Samma omgang redan sparad (${newSchema.omgang}) — ingen ändring`);
      return;
    }
    
    // 5. Nytt Europatipset — spara
    log(`ACTION: Nytt Europatipset: ${newSchema.omgang}`);
    
    if (!saveSchema(newSchema, CONFIG.euroPaths.schema)) {
      log('ERROR: Kunde inte spara schema-europatipset.json');
      return;
    }
    
    // 6. Uppdatera även schema.json (för polling.js)
    if (!saveSchema(newSchema, CONFIG.euroPaths.generic)) {
      log('WARN: Kunde inte uppdatera schema.json');
    }
    
    // 7. Skicka Telegram
    await sendTelegram(newSchema);
    
    log('═════════════════════════════════════════');
    log(`✅ COMPLETE: ${matches.length} matcher från ${newSchema.omgang}`);
    log('═════════════════════════════════════════');
    
  } catch(e) {
    log(`FATAL: ${e.message}`);
    process.exit(1);
  }
}

main();
