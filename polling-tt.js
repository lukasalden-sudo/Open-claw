#!/usr/bin/env node
/**
 * polling-tt.js — TT live-polling via tipsrader.se
 * Steg 1: tipsrader + citat-bank (ingen API-Football)
 *
 * Ett anrop = alla 8 matcher. Gratis. Obegränsat.
 * Mål-notiser med citat-bank (833 citat).
 */

const https = require('https');
const http = require('http');
const fs = require('fs');

// Argument: topptipset (default), stryktipset, europatipset
const SPEL = process.argv[2] || 'topptipset';
const TIPSRADER_URLS = {
 topptipset: 'https://tipsrader.se/spel/topptips',
 stryktipset: 'https://tipsrader.se/',
 europatipset: 'https://tipsrader.se/spel/europatips',
};
const RAD_FILES = {
 topptipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-topptipset.json',
 stryktipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-stryktipset.json',
 europatipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-europatipset.json',
};

const CONFIG = {
 radFile: RAD_FILES[SPEL] || RAD_FILES.topptipset,
 tipsraderUrl: TIPSRADER_URLS[SPEL] || TIPSRADER_URLS.topptipset,
 spelTyp: SPEL,
 citatBankFile: '/Users/lukas/Sportbot/buds-hjarna/citat-bank.json',
 logFile: `/Users/lukas/Sportbot/${SPEL}-polling-log.txt`,
 telegramConfig: '/Users/lukas/Sportbot/config/telegram-config.json',
};

// State
let matchState = {}; // matchNr → { score, status, isFinished }
let tipsraderParams = null; // { id, type, dnr, prid, close }
let pollTimer = null;
let totalPolls = 0;
let totalApiCalls = 0;

// Message queue
let messageQueue = [];
let queueRunning = false;

// ==================== TELEGRAM ====================

function getTelegramConfig() {
 const c = JSON.parse(fs.readFileSync(CONFIG.telegramConfig));
 return { token: c.budfox_token, chatId: (c.dev_mode ? c.lukas_chat_id : (c.grupp_chat_id || c.lukas_chat_id)) };
}

function sendTelegram(text) {
 const { token, chatId } = getTelegramConfig();
 const data = JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' });
 const req = https.request({
  hostname: 'api.telegram.org',
  path: `/bot${token}/sendMessage`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json' }
 });
 req.on('error', () => {});
 req.write(data);
 req.end();
}

function queueMessage(text) {
 messageQueue.push(text);
 if (!queueRunning) drainQueue();
}

function drainQueue() {
 if (messageQueue.length === 0) { queueRunning = false; return; }
 queueRunning = true;
 sendTelegram(messageQueue.shift());
 setTimeout(drainQueue, 8000);
}

// ==================== LOGGING ====================

function log(type, msg) {
 const ts = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' });
 const line = `${ts} | ${type} | ${msg}`;
 console.log(line);
 try { fs.appendFileSync(CONFIG.logFile, line + '\n'); } catch(e) {}
}

// ==================== CITAT ====================

function loadCitatBank() {
 try { return JSON.parse(fs.readFileSync(CONFIG.citatBankFile, 'utf8')); }
 catch(e) { return null; }
}

function pickQuote(quotes) {
 if (!quotes || quotes.length === 0) return null;
 const unused = quotes.filter(q => !q.använd);
 return unused.length > 0
  ? unused[Math.floor(Math.random() * unused.length)]
  : quotes[Math.floor(Math.random() * quotes.length)];
}

function getBudComment(radMatch, prevScore, newScore, minute) {
 const citatBank = loadCitatBank();
 if (!citatBank) return null;

 const [prevH, prevA] = prevScore.split('-').map(Number);
 const [newH, newA] = newScore.split('-').map(Number);
 const diff = Math.abs(newH - newA);

 let newResult = 'X';
 if (newH > newA) newResult = '1';
 if (newA > newH) newResult = '2';

 let prevResult = 'X';
 if (prevH > prevA) prevResult = '1';
 if (prevA > prevH) prevResult = '2';

 const weHaveIt = radMatch.val.includes(newResult);
 const weHadIt = radMatch.val.includes(prevResult);

 let category;
 if (minute && minute >= 85 && weHadIt && !weHaveIt) category = 'bad_beat_slutminut';
 else if (prevH !== prevA && newH === newA) category = 'kvittering';
 else if (weHaveIt && diff >= 2) category = 'comfortable';
 else if (weHaveIt && diff === 1) category = 'tight_lead';
 else if (weHaveIt && !weHadIt) category = 'för_oss';
 else if (!weHaveIt && weHadIt) category = 'mot_oss';
 else if (weHaveIt) category = 'för_oss';
 else category = 'mot_oss';

 // Lag-specifikt först
 for (const team of [radMatch.hemma, radMatch.borta]) {
  const teamQuotes = citatBank.lag?.[team]?.[weHaveIt ? 'för_oss' : 'mot_oss'];
  if (teamQuotes && teamQuotes.length > 0) {
   const q = pickQuote(teamQuotes);
   if (q) return `"${q.fras}"`;
  }
 }

 // Generiskt
 const genQuotes = citatBank.generiska_reaktioner?.[category];
 if (genQuotes && genQuotes.length > 0) {
  const q = pickQuote(genQuotes);
  if (q) return `"${q.fras}"`;
 }
 return null;
}

// ==================== RAD ====================

function loadRad() {
 try { return JSON.parse(fs.readFileSync(CONFIG.radFile, 'utf8')); }
 catch(e) { return null; }
}

function saveRad(rad) {
 fs.writeFileSync(CONFIG.radFile, JSON.stringify(rad, null, 2));
}

// ==================== HAIKU — AI-genererade citat ====================

function generateHaikuComment(radMatch, prevScore, newScore, minute, scorerInfo) {
 return new Promise((resolve) => {
  try {
   const ocConfig = JSON.parse(fs.readFileSync('/Users/lukas/.openclaw/openclaw.json'));
   const apiKey = ocConfig.auth?.profiles?.['anthropic:default']?.apiKey;
   if (!apiKey) return resolve(null);

   const weHaveIt = radMatch.val.includes(
    parseInt(newScore.split('-')[0]) > parseInt(newScore.split('-')[1]) ? '1' :
    parseInt(newScore.split('-')[1]) > parseInt(newScore.split('-')[0]) ? '2' : 'X'
   );
   const diff = Math.abs(parseInt(newScore.split('-')[0]) - parseInt(newScore.split('-')[1]));

   const prompt = `Match ${radMatch.nr}: ${radMatch.hemma} ${newScore} ${radMatch.borta}, minut ${minute || '?'}.
Mål: ${scorerInfo.replace(' — ', '')}
${weHaveIt ? 'Vi har RÄTT tecken.' : 'Vi har FEL tecken.'} ${diff >= 2 ? 'Bekväm ledning.' : diff === 1 ? 'Tight, 1 måls marginal.' : 'Kvitterat.'}
Skriv ETT kort citat (max 2 meningar) i Bud Fox-stil. Arrogant, betting-slang, svordomar OK. Väv in målskytten naturligt. Avsluta med — Bud 🦊`;

   const body = JSON.stringify({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 150,
    messages: [{ role: 'user', content: prompt }],
    system: 'Du är Bud Fox. Wall Street betting-karaktär. Kort, vass, arrogant. Engelska alltid. Max 2 meningar.'
   });

   const req = https.request({
    hostname: 'api.anthropic.com',
    path: '/v1/messages',
    method: 'POST',
    headers: {
     'Content-Type': 'application/json',
     'x-api-key': apiKey,
     'anthropic-version': '2023-06-01'
    }
   }, (res) => {
    let data = '';
    res.on('data', c => data += c);
    res.on('end', () => {
     try {
      const r = JSON.parse(data);
      const text = r.content?.[0]?.text;
      if (text) {
       log('HAIKU', `Match ${radMatch.nr}: ${text.substring(0, 80)}...`);
       resolve(text);
      } else resolve(null);
     } catch(e) { resolve(null); }
    });
   });
   req.on('error', () => resolve(null));
   req.write(body);
   req.end();
  } catch(e) { resolve(null); }
 });
}

// ==================== API-FOOTBALL (steg 2 — målskytt/assist) ====================

const API_KEY = '25d52dda5e9395a151ec0f2b1e363710';

function fetchGoalDetails(fixtureId) {
 return new Promise((resolve) => {
  if (!fixtureId) return resolve(null);
  https.get({
   hostname: 'v3.football.api-sports.io',
   path: `/fixtures?id=${fixtureId}`,
   headers: { 'x-apisports-key': API_KEY }
  }, (res) => {
   let data = '';
   res.on('data', c => data += c);
   res.on('end', () => {
    try {
     const json = JSON.parse(data);
     if (json.errors && Object.keys(json.errors).length > 0) return resolve(null);
     const fixture = json.response?.[0];
     if (!fixture) return resolve(null);
     const goals = (fixture.events || []).filter(e => e.type === 'Goal');
     const last = goals[goals.length - 1];
     if (!last) return resolve(null);
     resolve({
      scorer: last.player?.name || null,
      assist: last.assist?.name || null,
      minute: last.time?.elapsed || null,
      type: last.detail || 'Goal', // Goal, Own Goal, Penalty
     });
    } catch(e) { resolve(null); }
   });
  }).on('error', () => resolve(null));
 });
}

// ==================== TIPSRADER ====================

function fetchHTML(url) {
 return new Promise((resolve) => {
  https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
   let data = '';
   res.on('data', c => data += c);
   res.on('end', () => resolve(data));
  }).on('error', () => resolve(null));
 });
}

function fetchJSON(url) {
 return new Promise((resolve) => {
  https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
   let data = '';
   res.on('data', c => data += c);
   res.on('end', () => {
    try { resolve(JSON.parse(data)); }
    catch(e) { resolve(null); }
   });
  }).on('error', () => resolve(null));
 });
}

async function getTipsraderParams() {
 const html = await fetchHTML(CONFIG.tipsraderUrl);
 if (!html) return null;

 const extract = (field) => {
  const re = new RegExp(`id="${field}">([^<]*)`);
  const m = html.match(re);
  return m ? m[1].trim() : null;
 };

 let id = extract('roundid');
 const type = extract('roundtype');
 let dnr = extract('drawnumber');
 const prid = extract('productid');
 const close = extract('closeat');

 if (!id || !type || !dnr) return null;

 // Kolla om tipsrader visar rätt omgång — annars sök rätt round-id
 const rad = loadRad();
 const radOmgang = rad ? String(rad.omgang) : null;
 // Jämför bara om radens omgang är ett rent nummer (TT har numeriska, stryk/europa har text)
 const radIsNumeric = radOmgang && /^\d+$/.test(radOmgang.trim());
 if (radIsNumeric && radOmgang.trim() !== dnr) {
  log('PARAMS', `Tipsrader visar ${dnr} men vår rad är ${radOmgang} — söker rätt round-id...`);
  const baseId = parseInt(id);
  for (let offset = 1; offset <= 20; offset++) {
   for (const tryId of [baseId + offset, baseId - offset]) {
    const testUrl = `https://tipsrader.se/ajaxlivescore.php?id=${tryId}&type=${type}&dnr=${radOmgang}&pid=0&prid=${prid || '0'}&close=0`;
    const testData = await fetchJSON(testUrl);
    const matches = testData?.RoundInfo?.Matches || [];
    if (matches.length > 0) {
     // Verifiera att det är rätt omgång genom att kolla första laget
     const firstHome = matches[0].HomeTeam?.toLowerCase() || '';
     const radFirst = rad.matcher?.[0]?.hemma?.toLowerCase() || '';
     if (radFirst && firstHome.includes(radFirst.substring(0, 4))) {
      id = String(tryId);
      dnr = radOmgang;
      log('PARAMS', `Hittad! round-id=${id} för omgång ${dnr}`);
      return { id, type, dnr, prid: prid || '0', close: close || '0' };
     }
    }
   }
  }
  log('PARAMS', `Kunde inte hitta round-id för omgång ${radOmgang}`);
 }

 return { id, type, dnr, prid: prid || '0', close: close || '0' };
}

async function fetchLiveData() {
 if (!tipsraderParams) return null;
 const { id, type, dnr, prid, close } = tipsraderParams;
 const url = `https://tipsrader.se/ajaxlivescore.php?id=${id}&type=${type}&dnr=${dnr}&pid=0&prid=${prid}&close=${close}`;
 totalPolls++;
 return await fetchJSON(url);
}

// ==================== CORE LOGIC ====================

async function pollAll() {
 const rad = loadRad();
 if (!rad || !rad.matcher || rad.matcher.length === 0) {
  return;
 }

 // Alla FT?
 const allDone = rad.matcher.every(m => m.status === 'FT');
 if (allDone) {
  log('DONE', `Alla matcher FT. Totalt ${totalPolls} polls, ${totalApiCalls} API-anrop.`);
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  sendFinalReport(rad);
  return;
 }

 const data = await fetchLiveData();
 if (!data || !data.RoundInfo || !data.RoundInfo.Matches) {
  log('ERROR', 'Kunde inte hämta tipsrader-data');
  return;
 }

 // Verifiera att tipsrader-datan matchar vår rad (första laget)
 const tipsFirst = data.RoundInfo.Matches[0]?.HomeTeam?.toLowerCase() || '';
 const radFirst = rad.matcher[0]?.hemma?.toLowerCase() || '';
 if (radFirst && !tipsFirst.includes(radFirst.substring(0, 4)) && !radFirst.includes(tipsFirst.substring(0, 4))) {
  log('WARN', `Tipsrader visar ${tipsFirst} men vår rad har ${radFirst} — fel omgång, hämtar ny`);
  tipsraderParams = await getTipsraderParams();
  return;
 }

 if (!data.RoundInfo.Matches.length) {
  log('ERROR', 'Inga matcher i tipsrader-data');
  return;
 }

 const matches = data.RoundInfo.Matches;
 let liveCount = 0, ftCount = 0, preCount = 0;
 let updated = false;
 let kickoffNeeded = !rad.matcher.some(m => m.status === 'LIVE' || m.status === 'FT');

 for (let i = 0; i < matches.length && i < rad.matcher.length; i++) {
  const api = matches[i];
  const m = rad.matcher[i];

  // Parse status
  const statusNum = parseInt(api.Status);
  const isLive = !isNaN(statusNum) || api.Status === '1:a halvlek' || api.Status === '2:a halvlek' || api.Status === 'Halvtid';
  const isFT = api.IsFinished === 1 || api.IsFinished === true || api.Status === 'FT' || api.Status === 'Slut';
  const isNotStarted = api.Status === 'Inte startat' || api.Status === '';

  if (isFT) ftCount++;
  else if (isLive) liveCount++;
  else preCount++;

  // Matchminut
  const minute = !isNaN(statusNum) ? statusNum : null;

  // Score — bara om matchen startat
  const apiScore = (isLive || isFT) && api.Score && !api.Score.includes('/') ? api.Score : null;

  // Bygg prev från state eller sparad rad
  const prev = matchState[m.nr] || {
   score: m.score || '0-0',
   isFinished: m.status === 'FT'
  };

  // Kickoff
  if (isLive && kickoffNeeded && !matchState._kickoffSent) {
   matchState._kickoffSent = true;
   const label = SPEL === 'stryktipset' ? 'STRYKTIPSET' : SPEL === 'europatipset' ? 'EUROPATIPSET' : 'TOPPTIPSET';
   const kickoffMsgs = [
    `🔥 ${label} IS LIVE. Here we go. Let's hunt. — Bud 🦊`,
    `⚡ ${label} — kickoff. Game time. Let's fucking go. — Bud 🦊`,
    `🔥 ${label} LIVE. Sharps are loaded. Come on. — Bud 🦊`,
   ];
   queueMessage(kickoffMsgs[Math.floor(Math.random() * kickoffMsgs.length)]);
   log('KICKOFF', 'Första matchen live');
  }

  // Mål detekterat (aldrig på FT-matcher)
  if (apiScore && apiScore !== prev.score && prev.score !== undefined && !prev.isFinished) {
   const newResult = api.Sign;
   const weHaveIt = m.val.some(v => v.toUpperCase() === newResult?.toUpperCase());
   const icon = weHaveIt ? '🟢' : '🔴';
   const val = m.typ === 'helgardering' ? 'H' : m.val.join('');

   // Hämta målskytt/assist från API-Football (tyst fail om kvot slut)
   let scorerInfo = '';
   if (m.fixture_id) {
    const details = await fetchGoalDetails(m.fixture_id);
    if (details) {
     totalApiCalls++;
     const parts = [];
     if (details.scorer) parts.push(details.scorer);
     if (details.assist) parts.push(`(${details.assist})`);
     if (details.type === 'Own Goal') parts.push('OG');
     if (details.type === 'Penalty') parts.push('PEN');
     scorerInfo = parts.length > 0 ? ' — ' + parts.join(' ') : '';
     log('API', `Match ${m.nr} | fixture=${m.fixture_id} | skytt=${details.scorer} | ass=${details.assist} | typ=${details.type}`);
    }
   }

   queueMessage(`⚽ Match ${m.nr} — ${m.hemma} ${apiScore} ${m.borta}${minute ? ' ' + minute + '\'' : ''}${scorerInfo}\n${icon} ${val}`);

   // Bud kommenterar 20% av målen — mål-notisen kommer alltid
   if (Math.random() < 0.2) {
    let comment = null;
    if (scorerInfo) {
     comment = await generateHaikuComment(m, prev.score, apiScore, minute, scorerInfo);
    }
    if (!comment) {
     comment = getBudComment(m, prev.score, apiScore, minute);
    }
    if (comment) queueMessage(comment);
    log('BUD', `Kommentar skickad (20% trigger)`);
   }

   log('MÅL', `Match ${m.nr} | ${prev.score} → ${apiScore} | minut ${minute || '?'}${scorerInfo}`);
   log('RÅDATA-MÅL', JSON.stringify(api));

   m.score = apiScore;
   m.status = 'LIVE';
   updated = true;
  }

  // FT
  if (isFT && !prev.isFinished) {
   const finalScore = apiScore || m.score || '0-0';
   const newResult = api.Sign;
   const weHaveIt = m.val.some(v => v.toUpperCase() === newResult?.toUpperCase());
   const icon = weHaveIt ? '🟢' : '🔴';
   const val = m.typ === 'helgardering' ? 'H' : m.val.join('');

   queueMessage(`🔒 Match ${m.nr} — ${m.hemma} ${finalScore} ${m.borta}\n${icon} ${val}`);
   log('FT', `Match ${m.nr} | ${finalScore} | ${weHaveIt ? 'RÄTT' : 'FEL'}`);
   log('RÅDATA-FT', JSON.stringify(api));

   m.score = finalScore;
   m.status = 'FT';
   updated = true;
  }

  // Uppdatera live-score utan att trigga notis (ex 0-0 → 0-0 men status ändras)
  if (isLive && apiScore && m.status !== 'FT') {
   m.status = 'LIVE';
   if (!m.score || m.score === '0-0') {
    m.score = apiScore;
    updated = true;
   }
  }

  // Uppdatera state
  matchState[m.nr] = {
   score: apiScore || prev.score || '0-0',
   isFinished: isFT
  };
 }

 // Payback
 const payback = data.RoundInfo.PayBack;
 if (payback && payback.length > 0) {
  rad.payback = payback.map(p => ({ number: p.Number, amount: p.Amount, winners: p.Winners }));
  updated = true;
 }

 // Kolla antal rätt — trigga Bud om vi har alla rätt för utdelning
 if (updated && payback) {
  let ratt = 0;
  rad.matcher.forEach(m => {
   if (!m.score || m.status === 'PRE') return;
   const parts = m.score.split('-').map(Number);
   let result = 'X';
   if (parts[0] > parts[1]) result = '1';
   if (parts[1] > parts[0]) result = '2';
   if (m.val.includes(result)) ratt++;
  });

  const total = rad.matcher.length;
  const prevRatt = matchState._lastRatt || 0;

  if (ratt >= total && ratt > prevRatt) {
   // Alla rätt!
   const p = payback.find(pb => pb.Number === String(total));
   const amount = p ? p.Amount : '?';
   queueMessage(`💰 ${ratt} RÄTT! ${amount} kr incoming. This is what edge looks like. Adde's model just filed for bankruptcy. — Bud 🦊`);
  } else if (ratt >= total - 1 && ratt > prevRatt && ftCount < total) {
   // En match kvar och alla rätt hittills
   const p = payback.find(pb => pb.Number === String(total));
   const amount = p ? p.Amount : '?';
   queueMessage(`🔥 ${ratt}/${total} rätt. ONE match left. ${amount} kr on the line. Don't you dare breathe wrong. — Bud 🦊`);
  }

  matchState._lastRatt = ratt;
 }

 if (updated) saveRad(rad);

 log('POLL', `${liveCount} live, ${preCount} ej startat, ${ftCount} FT (poll #${totalPolls})`);

 // Dynamiskt intervall
 adjustInterval(liveCount);
}

function adjustInterval(liveCount) {
 const newInterval = liveCount > 0 ? 30000 : 5 * 60 * 1000;
 if (pollTimer && pollTimer._interval !== newInterval) {
  clearInterval(pollTimer);
  pollTimer = setInterval(pollAll, newInterval);
  pollTimer._interval = newInterval;
  log('INTERVAL', liveCount > 0 ? '30s (live matcher)' : '5 min (väntar)');
 }
}

function sendFinalReport(rad) {
 try {
  const booking = require('/Users/lukas/Sportbot/booking');
  let ratt = 0;
  rad.matcher.forEach(m => {
   if (!m.score) return;
   const parts = m.score.split('-').map(Number);
   let result = 'X';
   if (parts[0] > parts[1]) result = '1';
   if (parts[1] > parts[0]) result = '2';
   if (m.val.includes(result)) ratt++;
  });

  const card = booking.displayCompact(rad);
  queueMessage(card);

  const total = rad.matcher.length;
  setTimeout(() => {
   let comment;
   if (ratt >= total) comment = `${ratt} rätt. ALLA. Adde could never. This is generational. — Bud 🦊`;
   else if (ratt >= total - 2) comment = `${ratt} rätt. Clean sheet territory. Even Adde would be impressed. — Bud 🦊`;
   else if (ratt >= total - 4) comment = `${ratt} rätt. Decent. Not legendary, not embarrassing. Unlike Adde's model. — Bud 🦊`;
   else if (ratt >= Math.ceil(total * 0.5)) comment = `${ratt} rätt. Mid. Adde-level performance. — Bud 🦊`;
   else comment = `${ratt} rätt. We are Adde now. The black hole consumed us. — Bud 🦊`;

   // Payback
   if (rad.payback) {
    const p8 = rad.payback.find(p => p.number === '8');
    if (p8) comment += `\n💰 ${p8.number} rätt: ${p8.amount} kr (${p8.winners} vinnare)`;
   }
   queueMessage(comment);
  }, 5000);
 } catch(e) {
  log('ERROR', 'Final report: ' + e.message);
 }
}

// ==================== START ====================

async function start() {
 console.log(`Polling ${SPEL} (tipsrader.se) starting...`);

 // Kolla att det finns en rad
 const rad = loadRad();
 if (!rad || !rad.matcher || rad.matcher.length === 0) {
  console.log(`Ingen ${SPEL}-rad — väntar 60s...`);
  setTimeout(start, 60000);
  return;
 }

 const hasVals = rad.matcher.some(m => m.val && m.val.length > 0);
 if (!hasVals) {
  console.log(`${SPEL}-rad utan val — väntar 60s...`);
  setTimeout(start, 60000);
  return;
 }

 const allFT = rad.matcher.every(m => m.status === 'FT');
 if (allFT) {
  console.log(`Alla ${SPEL}-matcher redan FT — avslutar.`);
  return;
 }

 // Resolve fixture_id om de saknas
 const needsResolve = rad.matcher.some(m => !m.fixture_id);
 if (needsResolve) {
  log('RESOLVE', 'Resolver fixture_id...');
  try {
   const { resolveAll } = require('/Users/lukas/Sportbot/resolve-fixtures');
   await resolveAll(CONFIG.radFile);
  } catch(e) { log('RESOLVE', 'Misslyckades: ' + e.message); }
 }

 // Bygg matchState från sparad rad
 const freshRad = loadRad();
 if (freshRad) Object.assign(rad, freshRad);
 for (const m of rad.matcher) {
  if (m.score) {
   matchState[m.nr] = { score: m.score, isFinished: m.status === 'FT' };
  }
 }
 log('START', `${rad.matcher.length} matcher, ${rad.matcher.filter(m => m.score).length} med sparad score`);

 // Hämta tipsrader-parametrar
 tipsraderParams = await getTipsraderParams();
 if (!tipsraderParams) {
  log('ERROR', 'Kunde inte hämta tipsrader-parametrar — försöker igen om 60s');
  setTimeout(start, 60000);
  return;
 }
 log('PARAMS', `id=${tipsraderParams.id} type=${tipsraderParams.type} dnr=${tipsraderParams.dnr}`);

 // Verifiera att drawnumber matchar vår rad
 if (tipsraderParams.dnr !== String(rad.omgang)) {
  log('WARN', `Tipsrader visar omgång ${tipsraderParams.dnr} men vår rad är ${rad.omgang}`);
 }

 // Första poll
 await pollAll();

 // Starta intervall — börja med 5 min, adjustInterval ändrar om matcher är live
 pollTimer = setInterval(pollAll, 5 * 60 * 1000);
 pollTimer._interval = 5 * 60 * 1000;
}

start();
