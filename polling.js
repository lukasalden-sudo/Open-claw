const https = require('https');
const fs = require('fs');

const CONFIG = {
 apiKey: '25d52dda5e9395a151ec0f2b1e363710',
 budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
 lukasId: 1925082628,
 pollInterval: 5 * 60 * 1000, // 5 minuter — optimerad för kostnadseffektivitet
 schemaFile: '/Users/lukas/Sportbot/aktiva-tips/schema-europatipset.json',
 radFile: '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json',
 messageFile: '/Users/lukas/Sportbot/aktiva-tips/live-message-id.json',
 apiStatusFile: '/Users/lukas/Sportbot/config/api-status.json',
 citatBankFile: '/Users/lukas/Sportbot/buds-hjarna/citat-bank.json'
};

let activeMatches = {};
let apiCallsToday = 0;
let usedQuotes = {}; // Spåra vilka citat vi redan använt

// Ladda citat-bank.json
function loadCitatBank() {
 try {
 return JSON.parse(fs.readFileSync(CONFIG.citatBankFile, 'utf8'));
 } catch(e) {
 console.error('Error loading citat-bank:', e);
 return null;
 }
}

// Markera citat som använt
function markQuoteUsed(citatBank, category, subcategory, index) {
 const today = new Date().toISOString().split('T')[0];
 if (citatBank[category] && citatBank[category][subcategory] && citatBank[category][subcategory][index]) {
 citatBank[category][subcategory][index]['använd'] = today;
 }
 fs.writeFileSync(CONFIG.citatBankFile, JSON.stringify(citatBank, null, 2));
}

// Välj ett oanvänt citat från en array
function pickUnusedQuote(quotes) {
 const unused = quotes.filter(q => !q.använd);
 if (unused.length === 0) return quotes[Math.floor(Math.random() * quotes.length)];
 return unused[Math.floor(Math.random() * unused.length)];
}

// Generera Bud-kommentar baserat på lag och resultat
function getBudCommentary(matchNr, home, away, scorer, score, result) {
 const citatBank = loadCitatBank();
 if (!citatBank) return `⚽ GOAL! ${score} — ${scorer} strikes!`;
 
 // Försök hitta laget i citatBanken
 const teamQuotes = citatBank.lag && citatBank.lag[home] ? citatBank.lag[home] : null;
 
 if (teamQuotes) {
 // Vi har citat för det här laget
 const section = result === '1' ? 'för_oss' : 'mot_oss';
 if (teamQuotes[section] && teamQuotes[section].length > 0) {
 const quote = pickUnusedQuote(teamQuotes[section]);
 const quoteIndex = citatBank.lag[home][section].indexOf(quote);
 markQuoteUsed(citatBank, 'lag', home, quoteIndex); // Märk som använt
 return `⚽ GOAL! ${home} ${score} ${away}\n\n"${quote['fras']}"`;
 }
 }
 
 // Om laget inte finns eller ingen relevant sektion — använd generisk reaktion
 const generic = citatBank.generiska_reaktioner ? citatBank.generiska_reaktioner['dominant_halvlek'] : null;
 if (generic && generic.length > 0) {
 const quote = pickUnusedQuote(generic);
 return `⚽ GOAL! Match ${matchNr}\n${home} ${score} ${away}\n\n"${quote['fras']}"`;
 }
 
 return `⚽ GOAL! Match ${matchNr} — ${scorer}`;
}

// Tröskelsystem: aktiveras när 20% av matcher är LOCKED
function isThresholdActive() {
 const schema = loadSchema();
 const totalMatches = schema.matcher ? schema.matcher.length : 0;
 if (totalMatches === 0) return false;
 
 const lockedMatches = Object.values(activeMatches).filter(m => m.status === 'FT').length;
 const threshold = Math.ceil(totalMatches * 0.2);
 
 console.log(`[Threshold] ${lockedMatches}/${totalMatches} LOCKED (behövs ${threshold})`);
 return lockedMatches >= threshold;
}

// Skicka tröskelreaktioner (enbart om threshold aktiv)
function checkThresholdReaction(lockedCount, totalCount) {
 if (!isThresholdActive()) {
 console.log(`[Threshold] Inte aktiverad än — ingen reaktion`);
 return;
 }
 
 const percentage = Math.round((lockedCount / totalCount) * 100);
 
 if (lockedCount >= totalCount && percentage === 100) {
 sendTelegramMessage(`🔴 SKANDAL: Du har alla 13 rätt! OMÖJLIGT!`);
 } else if (lockedCount >= Math.ceil(totalCount * 0.75) && percentage >= 75) {
 sendTelegramMessage(`🎯 DU HAR ${lockedCount}/${totalCount}! DETTA ÄR MYCKET BRA!`);
 } else if (lockedCount <= Math.ceil(totalCount * 0.3)) {
 sendTelegramMessage(`💀 SKANDAL: Du är under 4 rätt. Det här är dåligt.`);
 }
}

function sendTelegramMessage(text, delay = 0) {
 setTimeout(() => {
 const data = JSON.stringify({
 chat_id: CONFIG.lukasId,
 text: text,
 parse_mode: 'HTML'
 });
 const options = {
 hostname: 'api.telegram.org',
 path: `/bot${CONFIG.budToken}/sendMessage`,
 method: 'POST',
 headers: { 'Content-Type': 'application/json' }
 };
 const req = https.request(options, (res) => {
 let body = '';
 res.on('data', chunk => body += chunk);
 res.on('end', () => {
 try {
 const json = JSON.parse(body);
 if (json.ok && json.result && json.result.message_id) {
 // Spara message_id för senare redigering
 fs.writeFileSync(CONFIG.messageFile, JSON.stringify({ message_id: json.result.message_id }));
 }
 } catch(e) {}
 });
 });
 req.on('error', () => {});
 req.write(data);
 req.end();
 }, delay);
}

function editTelegramMessage(messageId, text) {
 const data = JSON.stringify({
 chat_id: CONFIG.lukasId,
 message_id: messageId,
 text: text,
 parse_mode: 'HTML'
 });
 const options = {
 hostname: 'api.telegram.org',
 path: `/bot${CONFIG.budToken}/editMessageText`,
 method: 'POST',
 headers: { 'Content-Type': 'application/json' }
 };
 const req = https.request(options);
 req.on('error', () => {});
 req.write(data);
 req.end();
}

function fetchFixture(fixtureId, callback) {
 apiCallsToday++;
 const options = {
 hostname: 'v3.football.api-sports.io',
 path: `/fixtures?id=${fixtureId}`,
 headers: { 'x-apisports-key': CONFIG.apiKey }
 };
 https.get(options, (res) => {
 let data = '';
 res.on('data', chunk => data += chunk);
 res.on('end', () => {
 try { callback(JSON.parse(data)); }
 catch(e) { console.error('Parse error:', e); }
 });
 });
}

function getTeamBet(matchNr, result) {
 try {
 const rad = JSON.parse(fs.readFileSync(CONFIG.radFile));
 const match = rad.matcher.find(m => m.nr === matchNr);
 if (!match) return null;
 return { val: match.val, typ: match.typ };
 } catch(e) { return null; }
}

/**
 * formatRow — symbollogik per match-status
 *
 * Pre-match (result === null):
 * 🟡 = spelade tecken (osäkra, ingen match har startat)
 * ⬜ = ospelda tecken
 *
 * Live (result = aktuellt resultat, matchStatus = 'LIVE'):
 * 🟢 = spelade tecken som matchar aktuellt resultat (rätt just nu)
 * 🟡 = spelade tecken som INTE matchar (fel just nu, men match pågår)
 * 🔴 = ospelat tecken som matchar aktuellt resultat (vi är ute)
 * ⬜ = ospelda tecken som inte matchar
 *
 * Avgjord (matchStatus = 'FT'):
 * 🎯 = spelat tecken som matchar slutresultatet (rätt)
 * 🔴 = ospelat tecken som matchar slutresultatet (vi missade)
 * ⬜ = tecken utan relevans
 * 🔒 visas i meddelanderaden (inte i formatRow)
 *
 * @param {string[]} val - Spelade tecken, t.ex. ["1","2"]
 * @param {string} result - Aktuellt/slutligt resultat: "1", "X", "2" eller null
 * @param {string} matchStatus - "PRE" | "LIVE" | "FT"
 * @returns {string} - Symbolrad + valkolumn, t.ex. "🟢1·🟡X·⬜2 1/X"
 */
function formatRow(val, typ, result, matchStatus = 'FT') {
 const signs = ['1', 'X', '2'];

 const symbols = signs.map(s => {
 const played = val.includes(s);
 const isResult = s === result;

 if (matchStatus === 'PRE' || result === null) {
 // Ingen match har startat — allt är osäkert
 return played ? `🟡${s}` : `⬜${s}`;
 }

 if (matchStatus === 'LIVE') {
 if (played && isResult) return `🟢${s}`; // Vi är rätt just nu
 if (played && !isResult) return `🟡${s}`; // Vi spelar men fel just nu
 if (!played && isResult) return `🔴${s}`; // Vi är ute (missat resultat)
 return `⬜${s}`;
 }

 // FT — avgjord
 if (played && isResult) return `🎯${s}`; // Rätt!
 if (!played && isResult) return `🔴${s}`; // Ute
 return `⬜${s}`;
 });

 return symbols.join('·') + ' ' + val.join('/');
}

function checkMatch(matchNr, fixtureId) {
 fetchFixture(fixtureId, (data) => {
 if (!data.response || !data.response[0]) return;
 const fixture = data.response[0];
 const goals = fixture.goals;
 const events = fixture.events || [];
 const status = fixture.fixture.status.short;
 const home = fixture.teams.home.name;
 const away = fixture.teams.away.name;
 const score = `${goals.home}-${goals.away}`;

 const prev = activeMatches[fixtureId] || { goals: { home: 0, away: 0 }, status: '' };

 // Mål detekterat
 if (goals.home !== prev.goals.home || goals.away !== prev.goals.away) {
 const lastGoal = events.filter(e => e.type === 'Goal').pop();
 const scorer = lastGoal ? lastGoal.player.name : 'Unknown';
 const minute = lastGoal ? lastGoal.time.elapsed : '?';

 let result = 'X';
 if (goals.home > goals.away) result = '1';
 if (goals.away > goals.home) result = '2';

 const bet = getTeamBet(matchNr, result);
 const row = bet ? formatRow(bet.val, bet.typ, result, 'LIVE') : '';

 // Meddelande 1 - omedelbart
 sendTelegramMessage(`⚽ GOAL! Match ${matchNr}`, 0);

 // Meddelande 2 - efter 5 sekunder
 sendTelegramMessage(
 `⚽ GOAL! Match ${matchNr}\n${home} - ${away} ${score} ${minute}'\n\n${row}`,
 5000
 );

 // Bud-kommentar - efter 8 sekunder (läser citat-bank, väljer passande reaktion)
 setTimeout(() => {
 const budCommentary = getBudCommentary(matchNr, home, away, scorer, score, result);
 sendTelegramMessage(budCommentary, 0);
 
 // Spara goal-trigger för arkiv
 fs.writeFileSync('/Users/lukas/Sportbot/aktiva-tips/goal-trigger.json', JSON.stringify({
 matchNr, home, away, score, scorer, minute, result, budCommentary, timestamp: new Date().toISOString()
 }));
 }, 8000);
 }

 // Match avslutad
 if (status === 'FT' && prev.status !== 'FT') {
 let result = 'X';
 if (goals.home > goals.away) result = '1';
 if (goals.away > goals.home) result = '2';
 const bet = getTeamBet(matchNr, result);
 const row = bet ? formatRow(bet.val, bet.typ, result, 'FT') : '';
 const correct = bet && bet.val.includes(result);
 const icon = correct ? '🎯' : '💀';
 sendTelegramMessage(
 `${icon} Match ${matchNr} — 🔒 LOCKED\n${home} - ${away} ${score}\n\n${row}`,
 0
 );
 
 // Kontrollera tröskelsystemet när matcher låses
 setTimeout(() => {
 const schema = loadSchema();
 const lockedCount = Object.values(activeMatches).filter(m => m.status === 'FT').length;
 const totalCount = schema.matcher ? schema.matcher.length : 0;
 checkThresholdReaction(lockedCount, totalCount);
 }, 2000);
 }

 activeMatches[fixtureId] = { goals, status };
 });
}

function loadSchema() {
 try {
 const schema = JSON.parse(fs.readFileSync(CONFIG.schemaFile));
 return schema.matcher || [];
 } catch(e) { return []; }
}

function startPolling() {
 console.log('Bud Fox polling started');
 
 // Läs aktuell-rad.json för att få matcher vi spelat på
 let bettedMatches = [];
 try {
 const rad = JSON.parse(fs.readFileSync(CONFIG.radFile, 'utf8'));
 bettedMatches = rad.matcher || [];
 console.log(`Found ${bettedMatches.length} betted matches from aktuell-rad.json`);
 } catch(e) {
 console.log('No aktuell-rad.json yet — waiting for user to place bet...');
 setTimeout(startPolling, 60000);
 return;
 }

 if (bettedMatches.length === 0) {
 console.log('No betted matches — waiting for user to place bet...');
 setTimeout(startPolling, 60000);
 return;
 }

 // Hämta alla matcher från schema för att matcha fixture_id
 let allMatches = [];
 try {
 const schema = JSON.parse(fs.readFileSync(CONFIG.schemaFile, 'utf8'));
 allMatches = schema.matcher || [];
 } catch(e) {
 console.error('Cannot load schema:', e);
 return;
 }

 // Filtrera: polla bara matcher som finns i både rad och schema
 const matchesToPoll = allMatches.filter(schemaMatch => 
 bettedMatches.some(bettedMatch => bettedMatch.nr === schemaMatch.match_nummer)
 );

 console.log(`Polling ${matchesToPoll.length} matches (out of ${allMatches.length} total)`);

 matchesToPoll.forEach(match => {
 if (!match.fixture_id) return;
 const now = new Date();
 const start = new Date(match.starttid);
 const msUntilStart = start - now - (5 * 60 * 1000);

 if (msUntilStart > 0) {
 console.log(`Scheduling match ${match.match_nummer} — starts in ${Math.round(msUntilStart/60000)} min`);
 setTimeout(() => {
 console.log(`Polling started for match ${match.match_nummer}`);
 const interval = setInterval(() => {
 const end = new Date(match.starttid);
 end.setHours(end.getHours() + 2);
 if (new Date() > end) {
 clearInterval(interval);
 console.log(`Match ${match.match_nummer} polling stopped (2h timeout)`);
 return;
 }
 checkMatch(match.match_nummer, match.fixture_id);
 }, CONFIG.pollInterval);
 }, msUntilStart);
 } else {
 console.log(`Match ${match.match_nummer} already started — polling immediately`);
 checkMatch(match.match_nummer, match.fixture_id);
 }
 });
}

startPolling();
