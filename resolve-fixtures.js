/**
 * resolve-fixtures.js
 *
 * Matchar Svenska Spels matcher mot API-Football fixture_id.
 * Svenska Spels matchId ≠ API-Football fixture_id.
 *
 * Strategi:
 * 1. Gruppera matcher per datum
 * 2. Hämta alla fixtures för varje datum via API-Football
 * 3. Fuzzy-matcha lagnamn
 * 4. Skriv tillbaka fixture_id till aktuell-rad.json
 *
 * API-Football free plan: 100 anrop/dag.
 * En /fixtures?date=YYYY-MM-DD returnerar ALLA matcher den dagen = 1 anrop per dag.
 * Cache sparas så vi inte frågar samma datum igen.
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const API_KEY = '25d52dda5e9395a151ec0f2b1e363710';
const RAD_FILE = '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json';
const CACHE_DIR = '/Users/lukas/Sportbot/aktiva-tips/fixture-cache';

// ==================== API ====================

function fetchFixturesByDate(dateStr) {
 return new Promise((resolve, reject) => {
  // Kolla cache först
  const cacheFile = path.join(CACHE_DIR, `${dateStr}.json`);
  try {
   const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
   const age = Date.now() - new Date(cached.fetched).getTime();
   // Cache giltig i 6 timmar
   if (age < 6 * 60 * 60 * 1000) {
    console.log(`[cache] ${dateStr}: ${cached.fixtures.length} fixtures (cached)`);
    return resolve(cached.fixtures);
   }
  } catch(e) {}

  console.log(`[api] Hämtar fixtures för ${dateStr}...`);
  const options = {
   hostname: 'v3.football.api-sports.io',
   path: `/fixtures?date=${dateStr}`,
   headers: { 'x-apisports-key': API_KEY }
  };

  https.get(options, (res) => {
   let data = '';
   res.on('data', c => data += c);
   res.on('end', () => {
    try {
     const json = JSON.parse(data);
     if (json.errors && Object.keys(json.errors).length > 0) {
      console.error(`[api] Fel:`, json.errors);
      return resolve([]);
     }
     const fixtures = (json.response || []).map(f => ({
      id: f.fixture.id,
      home: f.teams.home.name,
      away: f.teams.away.name,
      date: f.fixture.date,
      league: f.league.name,
      country: f.league.country
     }));

     // Spara cache
     try {
      if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(cacheFile, JSON.stringify({ fetched: new Date().toISOString(), fixtures }, null, 2));
     } catch(e) {}

     console.log(`[api] ${dateStr}: ${fixtures.length} fixtures`);
     resolve(fixtures);
    } catch(e) {
     console.error('[api] Parse error:', e.message);
     resolve([]);
    }
   });
  }).on('error', (e) => {
   console.error('[api] Request error:', e.message);
   resolve([]);
  });
 });
}

// ==================== MATCHING ====================

// Svenska → engelska landslag
const TRANSLATIONS = {
 'sverige':'sweden','tjeckien':'czech republic','danmark':'denmark',
 'tyskland':'germany','frankrike':'france','england':'england',
 'spanien':'spain','italien':'italy','nederländerna':'netherlands',
 'österrike':'austria','sydkorea':'south korea','sydafrika':'south africa',
 'turkiet':'türkiye','ryssland':'russia','polen':'poland',
 'norge':'norway','schweiz':'switzerland','grekland':'greece',
 'ungern':'hungary','serbien':'serbia','kroatien':'croatia',
 'brasilien':'brazil','argentinien':'argentina','usa':'united states',
 'rumänien':'romania','belgien':'belgium','skottland':'scotland',
 'irland':'ireland','wales':'wales','island':'iceland',
 'estland':'estonia','lettland':'latvia','litauen':'lithuania',
 'slovenien':'slovenia','slovakien':'slovakia','georgien':'georgia',
 'bosnien & hercegovina':'bosnia & herzegovina','bosnien':'bosnia',
 'vitryssland':'belarus','nordmakedonien':'north macedonia',
 'elfenbenskusten':'ivory coast','kamerun':'cameroon',
 'egypten':'egypt','marocko':'morocco','tunisien':'tunisia',
 'japan':'japan','kina':'china','australien':'australia',
 'nya zeeland':'new zealand','kanada':'canada','mexiko':'mexico',
 'chile':'chile','colombia':'colombia','ecuador':'ecuador',
 'venezuela':'venezuela','peru':'peru','paraguay':'paraguay',
 'uruguay':'uruguay','montenegro':'montenegro','kosovo':'kosovo',
 'saudiarabien':'saudi arabia','förenade arabemiraten':'united arab emirates',
 'komorerna':'comoros','gabon':'gabon',
};

// Normalisera lagnamn för jämförelse
function normalize(name) {
 let n = name
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .replace(/fc\s|fk\s|if\s|bk\s|sk\s/gi, '')
  .replace(/[.-]/g, ' ')
  .trim();
 // Översätt svenska till engelska
 return TRANSLATIONS[n] || n;
}

// Tokenisera — splitta på mellanslag, ta bort korta ord
function tokens(name) {
 return normalize(name).split(' ').filter(t => t.length >= 3);
}

// Poängsätt matchning mellan två lagnamn
function matchScore(svSpelName, apiName) {
 const a = normalize(svSpelName);
 const b = normalize(apiName);

 // Exakt match
 if (a === b) return 100;

 // En innehåller den andra
 if (a.includes(b) || b.includes(a)) return 90;

 // Token-matchning
 const tokA = tokens(svSpelName);
 const tokB = tokens(apiName);
 let hits = 0;
 for (const t of tokA) {
  if (tokB.some(tb => tb.includes(t) || t.includes(tb))) hits++;
 }
 if (tokA.length === 0) return 0;
 const pct = (hits / Math.max(tokA.length, 1)) * 80;

 // Första 4 bokstäver matchar
 if (a.substring(0, 4) === b.substring(0, 4)) return Math.max(pct, 70);

 return pct;
}

// Hitta bästa matchning för en match
function findBestFixture(radMatch, fixtures) {
 let bestScore = 0;
 let bestFixture = null;

 for (const f of fixtures) {
  const homeScore = matchScore(radMatch.hemma, f.home);
  const awayScore = matchScore(radMatch.borta, f.away);
  const combined = (homeScore + awayScore) / 2;

  if (combined > bestScore) {
   bestScore = combined;
   bestFixture = f;
  }
 }

 return { fixture: bestFixture, score: bestScore };
}

// ==================== RESOLVE ====================

async function resolveAll(radFile) {
 const file = radFile || RAD_FILE;
 let rad;
 try {
  rad = JSON.parse(fs.readFileSync(file, 'utf8'));
 } catch(e) {
  return false;
 }

 if (!rad.matcher || rad.matcher.length === 0) {
  console.log('[resolve] Ingen rad att resolva');
  return false;
 }

 // Gruppera matcher per datum
 const dateGroups = {};
 for (const m of rad.matcher) {
  let dateStr = null;
  if (m.starttid && /^\d{4}-\d{2}-\d{2}/.test(m.starttid)) {
   dateStr = m.starttid.substring(0, 10);
  } else if (rad.stanger) {
   // Fallback: använd stänger-datum
   dateStr = rad.stanger.substring(0, 10);
  }
  if (dateStr) {
   if (!dateGroups[dateStr]) dateGroups[dateStr] = [];
   dateGroups[dateStr].push(m);
  }
 }

 console.log(`[resolve] ${Object.keys(dateGroups).length} unika datum, ${rad.matcher.length} matcher`);

 // Hämta fixtures per datum
 let resolved = 0;
 let failed = 0;

 for (const [dateStr, matches] of Object.entries(dateGroups)) {
  const fixtures = await fetchFixturesByDate(dateStr);
  if (fixtures.length === 0) {
   console.log(`[resolve] Inga fixtures för ${dateStr} — hoppar över`);
   continue;
  }

  for (const m of matches) {
   const { fixture, score } = findBestFixture(m, fixtures);

   if (fixture && score >= 35) {
    const oldId = m.fixture_id;
    m.fixture_id = fixture.id;
    m.api_home = fixture.home;
    m.api_away = fixture.away;
    m.match_confidence = Math.round(score);
    resolved++;
    console.log(`[resolve] ✅ Match ${m.nr}: ${m.hemma}-${m.borta} → ${fixture.home}-${fixture.away} (id:${fixture.id}, ${Math.round(score)}%${oldId ? ', var:' + oldId : ''})`);
   } else {
    // Försök nästa dag (nattmatcher som API listar under morgondagens datum)
    const nextDate = new Date(dateStr);
    nextDate.setDate(nextDate.getDate() + 1);
    const nextStr = nextDate.toISOString().substring(0, 10);
    const nextFixtures = await fetchFixturesByDate(nextStr);
    const { fixture: f2, score: s2 } = findBestFixture(m, nextFixtures);
    if (f2 && s2 >= 35) {
     m.fixture_id = f2.id;
     m.api_home = f2.home;
     m.api_away = f2.away;
     m.match_confidence = Math.round(s2);
     resolved++;
     console.log(`[resolve] ✅ Match ${m.nr}: ${m.hemma}-${m.borta} → ${f2.home}-${f2.away} (id:${f2.id}, ${Math.round(s2)}%, nästa dag)`);
    } else {
     failed++;
     const best = fixture ? `${fixture.home}-${fixture.away} (${Math.round(score)}%)` : 'ingen kandidat';
     console.log(`[resolve] ❌ Match ${m.nr}: ${m.hemma}-${m.borta} — kunde inte matcha (bäst: ${best})`);
    }
   }
  }
 }

 // Spara
 fs.writeFileSync(file, JSON.stringify(rad, null, 2));
 console.log(`[resolve] Klar: ${resolved} matchade, ${failed} missade`);
 return resolved > 0;
}

// ==================== EXPORT / CLI ====================

module.exports = { resolveAll, findBestFixture, fetchFixturesByDate, matchScore };

if (require.main === module) {
 resolveAll().then(ok => {
  console.log(ok ? 'Fixtures resolvade!' : 'Inga fixtures resolvade.');
  process.exit(ok ? 0 : 1);
 });
}
