const https = require('https');
const fs = require('fs');

const CONFIG = {
 apiKey: '25d52dda5e9395a151ec0f2b1e363710',
 budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
 lukasId: 1925082628,
 pollInterval: 5 * 60 * 1000, // 5 minuter
 radFiles: {
  stryktipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-stryktipset.json',
  europatipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-europatipset.json',
  topptipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-topptipset.json',
 },
 messageFile: '/Users/lukas/Sportbot/aktiva-tips/live-message-id.json',
 citatBankFile: '/Users/lukas/Sportbot/buds-hjarna/citat-bank.json'
};

// State
let matchState = {}; // fixtureId → { goals, status }
let kickoffSent = {}; // radFile → true (så vi bara skickar en gång per rad)
let apiCallsToday = 0;
let apiCallsDate = new Date().toDateString();
let messageQueue = []; // [{msg, delay}] — kö för att sprida ut meddelanden
let queueRunning = false;

function queueMessage(text) {
 messageQueue.push(text);
 if (!queueRunning) drainQueue();
}

function drainQueue() {
 if (messageQueue.length === 0) { queueRunning = false; return; }
 queueRunning = true;
 const text = messageQueue.shift();
 sendTelegram(text);
 // 8 sek mellan meddelanden i samma batch
 setTimeout(drainQueue, 8000);
}
let pollTimer = null;
let allDone = false;

// ==================== TELEGRAM ====================

function sendTelegram(text) {
 const data = JSON.stringify({ chat_id: CONFIG.lukasId, text, parse_mode: 'HTML' });
 const req = https.request({
  hostname: 'api.telegram.org',
  path: `/bot${CONFIG.budToken}/sendMessage`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json' }
 }, (res) => {
  let body = '';
  res.on('data', c => body += c);
  res.on('end', () => {
   try {
    const json = JSON.parse(body);
    if (json.ok && json.result) {
     fs.writeFileSync(CONFIG.messageFile, JSON.stringify({ message_id: json.result.message_id }));
    }
   } catch(e) {}
  });
 });
 req.on('error', () => {});
 req.write(data);
 req.end();
}

// ==================== API-FOOTBALL ====================

const API_LOG = '/Users/lukas/Sportbot/api-anrop-log.txt';

function logApiCall(matchNr, fixtureId, status) {
 const ts = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' });
 const line = `${ts} | match=${matchNr} | fixture=${fixtureId} | status=${status} | anrop_nr=${apiCallsToday}\n`;
 try { fs.appendFileSync(API_LOG, line); } catch(e) {}
}

// Hämta en fixture
function fetchFixture(fixtureId, matchNr) {
 // Nollställ räknare vid nytt datum
 const today = new Date().toDateString();
 if (today !== apiCallsDate) { apiCallsToday = 0; apiCallsDate = today; }

 // Stoppa om vi närmar oss gränsen
 if (apiCallsToday >= 90) {
  console.log(`[api] ⚠️ ${apiCallsToday}/100 anrop — pausar för att spara kvot`);
  return Promise.resolve(null);
 }
 apiCallsToday++;

 return new Promise((resolve) => {
  const options = {
   hostname: 'v3.football.api-sports.io',
   path: `/fixtures?id=${fixtureId}`,
   headers: { 'x-apisports-key': CONFIG.apiKey }
  };
  https.get(options, (res) => {
   let data = '';
   res.on('data', c => data += c);
   res.on('end', () => {
    try {
     const json = JSON.parse(data);
     if (json.errors && Object.keys(json.errors).length > 0) {
      logApiCall(matchNr, fixtureId, 'ERROR');
      return resolve(null);
     }
     const fixture = json.response?.[0] || null;
     const st = fixture?.fixture?.status?.short || '?';
     logApiCall(matchNr, fixtureId, st);
     resolve(fixture);
    } catch(e) { resolve(null); }
   });
  }).on('error', () => resolve(null));
 });
}

// Hämta alla fixtures sekventiellt
async function fetchFixtures(matchList) {
 // matchList = [{fixture_id, nr}]
 const results = [];
 for (const m of matchList) {
  const f = await fetchFixture(m.fixture_id, m.nr);
  if (f) results.push(f);
 }
 console.log(`[api] ${matchList.length} matcher pollat (${apiCallsToday}/100 idag)`);
 return results;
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

function getBudCommentary(radMatch, prevScore, newScore, minute) {
 const citatBank = loadCitatBank();
 if (!citatBank) return null;

 const [prevH, prevA] = prevScore ? prevScore.split('-').map(Number) : [0, 0];
 const [newH, newA] = newScore.split('-').map(Number);
 const diff = Math.abs(newH - newA);

 // Vad är aktuellt resultat-tecken?
 let newResult = 'X';
 if (newH > newA) newResult = '1';
 if (newA > newH) newResult = '2';

 // Vad var föregående resultat-tecken?
 let prevResult = 'X';
 if (prevH > prevA) prevResult = '1';
 if (prevA > prevH) prevResult = '2';

 const weHaveIt = radMatch.val.includes(newResult);
 const weHadIt = radMatch.val.includes(prevResult);

 // Bestäm kategori
 let category;

 // Bad beat slutminut (85+, vi tappar)
 if (minute && minute >= 85 && weHadIt && !weHaveIt) {
  category = 'bad_beat_slutminut';
 }
 // Kvittering (det var X-Y, nu X-X)
 else if (prevH !== prevA && newH === newA) {
  category = 'kvittering';
 }
 // Vi har rätt med 2+ måls marginal
 else if (weHaveIt && diff >= 2) {
  category = 'comfortable';
 }
 // Vi har rätt med 1 måls marginal
 else if (weHaveIt && diff === 1) {
  category = 'tight_lead';
 }
 // Vi gick från fel till rätt
 else if (weHaveIt && !weHadIt) {
  category = 'för_oss';
 }
 // Vi gick från rätt till fel
 else if (!weHaveIt && weHadIt) {
  category = 'mot_oss';
 }
 // Vi har rätt (oavgjort, vi spelade X)
 else if (weHaveIt) {
  category = 'för_oss';
 }
 // Vi har fel
 else {
  category = 'mot_oss';
 }

 // Försök lag-specifikt först (hemma eller borta)
 const home = radMatch.hemma;
 const away = radMatch.borta;
 for (const team of [home, away]) {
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

function loadRad(file) {
 try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
 catch(e) { return null; }
}

function saveRad(file, rad) {
 fs.writeFileSync(file, JSON.stringify(rad, null, 2));
}

function getMatchFromRad(rad, matchNr) {
 return rad.matcher.find(m => m.nr === matchNr);
}

// ==================== CORE LOGIC ====================

async function pollAllMatches(radFile) {
 const rad = loadRad(radFile);
 if (!rad || !rad.matcher || rad.matcher.length === 0) {
  console.log('[poll] Ingen rad — väntar');
  return;
 }

 // Kolla om alla redan är FT
 const allFT = rad.matcher.every(m => (m.status || '').toUpperCase() === 'FT');
 if (allFT) {
  console.log('[poll] Alla matcher redan FT — stoppar polling');
  allDone = true;
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  return;
 }

 // Samla matcher att polla
 const now = new Date();
 const toPoll = rad.matcher.filter(m => {
  if (!m.fixture_id) return false;
  // Skippa FT — aldrig polla igen
  const st = (m.status || 'PRE').toUpperCase();
  if (st === 'FT') return false;
  // Skippa FT i matchState
  if (matchState[m.fixture_id]?.status === 'FT') return false;
  // Skippa matcher som inte startat (2 min marginal)
  const matchStart = parseMatchTime(m, rad.stanger);
  if (matchStart && now < new Date(matchStart.getTime() - 2 * 60000)) return false;
  return true;
 });

 if (toPoll.length === 0) {
  // Kolla om det finns matcher utan fixture_id
  const noId = rad.matcher.filter(m => !m.fixture_id && (m.status || 'PRE') !== 'FT');
  if (noId.length > 0) {
   console.log(`[poll] ${noId.length} matcher utan fixture_id — kör resolve`);
   try {
    const { resolveAll } = require('/Users/lukas/Sportbot/resolve-fixtures');
    await resolveAll(radFile);
   } catch(e) { console.log('[poll] Resolve:', e.message); }
  }
  return;
 }

 // Polla aktiva matcher
 const matchList = toPoll.map(m => ({ fixture_id: m.fixture_id, nr: m.nr }));
 const fixtures = await fetchFixtures(matchList);
 if (fixtures.length === 0) return;

 // Skapa lookup: fixture_id → API-data
 const fixtureMap = {};
 for (const f of fixtures) {
  fixtureMap[f.fixture.id] = f;
 }

 let updated = false;

 for (const m of toPoll) {
  const fixture = fixtureMap[m.fixture_id];
  if (!fixture) continue;

  const goals = fixture.goals;
  const events = fixture.events || [];
  const apiStatus = fixture.fixture.status.short;
  const home = fixture.teams.home.name;
  const away = fixture.teams.away.name;
  const score = `${goals.home ?? 0}-${goals.away ?? 0}`;

  // Verifiera att detta är rätt match
  if (!verifyMatch(m, home, away)) {
   console.log(`[poll] ⚠️ Match ${m.nr}: API=${home} vs ${away}, Rad=${m.hemma} vs ${m.borta} — MISMATCH`);
   continue;
  }

  // Bygg prev från matchState ELLER från sparad score i raden
  let prev = matchState[m.fixture_id];
  if (!prev && m.score) {
   // Återskapa state från sparad score — förhindrar dubbletter efter restart/kvot-nollställning
   const parts = m.score.split('-').map(Number);
   prev = { goals: { home: parts[0] || 0, away: parts[1] || 0 }, status: m.status || '' };
   matchState[m.fixture_id] = prev;
  }
  if (!prev) prev = { goals: { home: 0, away: 0 }, status: '' };

  // Kickoff — första matchen som går live (bara om ingen match i raden redan är LIVE/FT)
  const anyAlreadyLive = rad.matcher.some(x => x.status === 'LIVE' || x.status === 'FT');
  if ((apiStatus === '1H' || apiStatus === '2H' || apiStatus === 'LIVE') && !prev.status && !kickoffSent[radFile] && !anyAlreadyLive) {
   kickoffSent[radFile] = true;
   const label = rad.spel === 'stryktipset' ? 'STRYKTIPSET' : rad.spel === 'europatipset' ? 'EUROPATIPSET' : 'TOPPTIPSET';
   const kickoffMessages = [
    `🔥 ${label} IS LIVE. Here we go. Let's hunt. — Bud 🦊`,
    `⚡ ${label} — kickoff. Game time. Let's fucking go. — Bud 🦊`,
    `🔥 ${label} LIVE. Sharps are loaded. Syndicate is ready. Come on. — Bud 🦊`,
    `⚡ First whistle. ${label} is on. Time to print or bleed. — Bud 🦊`,
   ];
   sendTelegram(kickoffMessages[Math.floor(Math.random() * kickoffMessages.length)]);
   console.log(`[poll] Kickoff sent for ${rad.spel}`);
  }

  // Mål detekterat
  if (goals.home !== prev.goals.home || goals.away !== prev.goals.away) {
   const lastGoal = events.filter(e => e.type === 'Goal').pop();
   const scorer = lastGoal ? lastGoal.player.name : null;
   const minute = lastGoal ? lastGoal.time.elapsed : '?';

   let result = 'X';
   if (goals.home > goals.away) result = '1';
   if (goals.away > goals.home) result = '2';

   const weHaveIt = m.val.includes(result);
   const icon = weHaveIt ? '🟢' : '🔴';
   const val = m.typ === 'helgardering' ? 'H' : m.val.join('');

   const prevScore = m.score || '0-0';

   // Köa: mål-meddelande + Bud-kommentar som par
   queueMessage(`⚽ Match ${m.nr} — ${m.hemma} ${score} ${m.borta} ${minute}'\n${icon} ${val}${scorer ? ' — ' + scorer : ''}`);
   const comment = getBudCommentary(m, prevScore, score, typeof minute === 'number' ? minute : null);
   if (comment) queueMessage(comment);

   m.score = score;
   m.status = 'LIVE';
   updated = true;
  }

  // Match avslutad
  if ((apiStatus === 'FT' || apiStatus === 'AET' || apiStatus === 'PEN') && prev.status !== 'FT') {
   let result = 'X';
   if (goals.home > goals.away) result = '1';
   if (goals.away > goals.home) result = '2';

   const weHaveIt = m.val.includes(result);
   const icon = weHaveIt ? '🟢' : '🔴';
   const val = m.typ === 'helgardering' ? 'H' : m.val.join('');

   queueMessage(`🔒 Match ${m.nr} — ${m.hemma} ${score} ${m.borta}\n${icon} ${val}`);

   m.score = score;
   m.status = 'FT';
   updated = true;
   matchState[m.fixture_id] = { goals, status: 'FT' };
   console.log(`[poll] Match ${m.nr} är FT — polling stoppad. Totalt ${apiCallsToday} anrop hittills.`);

   setTimeout(() => checkAllDone(radFile), 2000);
  } else {
   matchState[m.fixture_id] = { goals, status: apiStatus };
  }
 }

 if (updated) saveRad(radFile, rad);
}

function checkAllDone(radFile) {
 const rad = loadRad(radFile);
 if (!rad) return;
 const total = rad.matcher.length;
 const ftCount = rad.matcher.filter(m => (m.status || '').toUpperCase() === 'FT').length;

 if (ftCount >= total) {
  console.log(`[poll] ${rad.spel}: alla ${total} matcher klara — slutrapport`);
  sendFinalReport(rad);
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
  sendTelegram(card);

  const total = rad.matcher.length;
  setTimeout(() => {
   let comment;
   if (ratt >= total) {
    comment = `${ratt} rätt. ALLA. Adde could never. This is generational. — Bud`;
   } else if (ratt >= total - 2) {
    comment = `${ratt} rätt. Clean sheet territory. Even Adde would be impressed — if he understood what we just did. — Bud`;
   } else if (ratt >= total - 4) {
    comment = `${ratt} rätt. Decent. Not legendary, not embarrassing. Unlike Adde's model which somehow manages to be both. — Bud`;
   } else if (ratt >= Math.ceil(total * 0.5)) {
    comment = `${ratt} rätt. Mid. Adde-level performance and that is NOT a compliment. — Bud`;
   } else {
    comment = `${ratt} rätt. We are Adde now. We have become the black hole. I need a moment. — Bud`;
   }
   sendTelegram(comment);
  }, 3000);
 } catch(e) {
  console.error('[final] Error:', e.message);
 }
}

// ==================== HELPERS ====================

function verifyMatch(radMatch, apiHome, apiAway) {
 // Om resolve redan bekräftat matchen (api_home finns)
 if (radMatch.api_home && radMatch.api_away) {
  return apiHome === radMatch.api_home && apiAway === radMatch.api_away;
 }

 // Fallback: fuzzy-match
 const h = radMatch.hemma.toLowerCase();
 const b = radMatch.borta.toLowerCase();
 const ah = apiHome.toLowerCase();
 const ab = apiAway.toLowerCase();

 const homeOk = ah.includes(h.substring(0, 4)) || h.includes(ah.substring(0, 4));
 const awayOk = ab.includes(b.substring(0, 4)) || b.includes(ab.substring(0, 4));

 return homeOk || awayOk;
}

function parseMatchTime(m, stanger) {
 // Om matchen har ISO-starttid
 if (m.starttid && /^\d{4}-\d{2}-\d{2}/.test(m.starttid)) {
  return new Date(m.starttid);
 }
 // Annars: använd stänger-datum + matchens tid
 if (m.tid && stanger) {
  try {
   const base = new Date(stanger);
   const [h, min] = m.tid.split(':').map(Number);
   base.setHours(h, min, 0, 0);
   return base;
  } catch(e) {}
 }
 return null;
}

// fixture_id-resolve hanteras av resolve-fixtures.js

// ==================== START ====================

async function pollAll() {
 for (const [spel, file] of Object.entries(CONFIG.radFiles)) {
  await pollAllMatches(file);
 }
}

async function start() {
 console.log('Bud Fox polling started');

 // Resolva fixture_id för alla rader som behöver det
 const { resolveAll } = require('/Users/lukas/Sportbot/resolve-fixtures');
 for (const [spel, file] of Object.entries(CONFIG.radFiles)) {
  const rad = loadRad(file);
  if (!rad || !rad.matcher || rad.matcher.length === 0) continue;
  const hasVals = rad.matcher.some(m => m.val && m.val.length > 0);
  if (!hasVals) continue;
  const allFT = rad.matcher.every(m => (m.status || '').toUpperCase() === 'FT');
  if (allFT) { console.log(`[start] ${spel}: alla FT`); continue; }

  const needsResolve = rad.matcher.some(m => !m.fixture_id || !m.api_home);
  if (needsResolve) {
   console.log(`[start] ${spel}: resolver fixture_id...`);
   try { await resolveAll(file); } catch(e) {}
  }

  const updated = loadRad(file);
  const withId = updated.matcher.filter(m => m.fixture_id).length;
  console.log(`[start] ${spel}: ${updated.matcher.length} matcher, ${withId} med fixture_id`);
 }

 // Kör första poll
 await pollAll();

 // Starta intervall
 pollTimer = setInterval(pollAll, CONFIG.pollInterval);

 // Kolla var 30:e minut om nya rader tillkommit
 setInterval(async () => {
  for (const [spel, file] of Object.entries(CONFIG.radFiles)) {
   const rad = loadRad(file);
   if (!rad || !rad.matcher || rad.matcher.length === 0) continue;
   const needsResolve = rad.matcher.some(m => !m.fixture_id && !m.api_home && m.val && m.val.length > 0);
   if (needsResolve) {
    console.log(`[check] ${spel}: ny rad utan fixture_id — resolver...`);
    try { await resolveAll(file); } catch(e) {}
   }
  }
 }, 30 * 60 * 1000);
}

start();
