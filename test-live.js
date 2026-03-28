#!/usr/bin/env node
/**
 * test-live.js — Två simuleringar: A (pre-match) och B (mix live)
 * Skickar 4 meddelanden till Telegram (2 cards + 2 signaturer)
 */

const fs = require('fs');
const https = require('https');
const booking = require('./booking');

const TOKEN = '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ';
const CHAT_ID = 1925082628;

// Läs aktuell rad som bas
const baseRad = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json', 'utf8'));

// ── Simulering A: Pre-match (alla PRE) ──
const simA = JSON.parse(JSON.stringify(baseRad));
simA.omgang = '6143';
simA.stanger = '2026-03-28T15:59:00+01:00';
simA.matcher.forEach(m => {
  m.status = 'PRE';
  m.tid = m.tid || '16:00';
  delete m.score;
});

// ── Simulering B: Mix live ──
const simB = JSON.parse(JSON.stringify(baseRad));
simB.omgang = '6143';
simB.stanger = '2026-03-28T15:59:00+01:00';

const liveOverrides = {
  1:  { status: 'FT',   score: '1-0' },
  2:  { status: 'FT',   score: '1-1' },
  3:  { status: 'FT',   score: '0-1' },
  4:  { status: 'LIVE', score: '1-0' },
  5:  { status: 'LIVE', score: '0-0' },
  6:  { status: 'LIVE', score: '0-1' },
  7:  { status: 'LIVE', score: '2-0' },
  8:  { status: 'LIVE', score: '1-1' },
};

simB.matcher.forEach(m => {
  const ov = liveOverrides[m.nr];
  if (ov) {
    m.status = ov.status;
    m.score = ov.score;
  } else {
    m.status = 'PRE';
    m.tid = m.tid || '16:00';
  }
});

function send(text, parseMode) {
  return new Promise((resolve, reject) => {
    const body = { chat_id: CHAT_ID, text };
    if (parseMode) body.parse_mode = parseMode;
    const data = JSON.stringify(body);
    const req = https.request({
      hostname: 'api.telegram.org',
      path: `/bot${TOKEN}/sendMessage`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        const r = JSON.parse(d);
        if (r.ok) {
          console.log(`  ✅ msg_id ${r.result.message_id}`);
        } else {
          console.log(`  ❌ ${r.description}`);
        }
        resolve();
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

(async () => {
  console.log('══════ SIMULERING B — MIX LIVE ══════');
  const b = booking.displayFromRadFile(simB);
  console.log(b.card);
  console.log('\nSignatur:', b.signatur);
  console.log('\nSkickar B till Telegram...');
  await send(b.card, 'HTML');
  await send(b.signatur);

  // ── Simulering C: Schema utan bokad rad (Europatipset) ──
  console.log('\n══════ SIMULERING C — SCHEMA UTAN RAD ══════');
  let euroSchema;
  try {
    euroSchema = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/aktiva-tips/schema-europatipset.json', 'utf8'));
  } catch(e) {
    console.log('Kunde inte läsa schema-europatipset.json:', e.message);
    console.log('\nDone.');
    return;
  }

  const simC = {
    spel: 'europatipset',
    omgang: euroSchema.omgang,
    stanger: euroSchema.spelstopp,
    matcher: euroSchema.matcher.map(m => ({
      nr: m.match_nummer,
      hemma: m.hemma,
      borta: m.borta,
      val: [],
      typ: null,
      status: 'PRE',
      starttid: m.starttid,
      tid: m.starttid
    }))
  };

  const c = booking.displayFromRadFile(simC);
  console.log(c.card);
  console.log('\nSignatur:', c.signatur);
  console.log('\nSkickar C till Telegram...');
  await send(c.card, 'HTML');
  await send(c.signatur);

  console.log('\nDone.');
})();
