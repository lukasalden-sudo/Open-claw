#!/usr/bin/env node
/**
 * rad-router.js — Watchar aktuell-rad.json
 * När Haiku sparar dit → kopierar till rätt slot-fil baserat på spel-fältet
 * Körs som bakgrundsprocess
 */
const fs = require('fs');
const path = require('path');

const SOURCE = '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json';
const SLOTS = {
 stryktipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-stryktipset.json',
 europatipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-europatipset.json',
 topptipset: '/Users/lukas/Sportbot/aktiva-tips/aktuell-topptipset.json',
};

let lastSize = 0;
let lastMtime = 0;

function route() {
 try {
  const stat = fs.statSync(SOURCE);
  // Kolla om filen faktiskt ändrats
  if (stat.size === lastSize && stat.mtimeMs === lastMtime) return;
  lastSize = stat.size;
  lastMtime = stat.mtimeMs;

  const data = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
  const spel = data.spel;
  if (!spel || !SLOTS[spel]) {
   console.log(`[router] Okänt spel: ${spel}`);
   return;
  }

  const dest = SLOTS[spel];
  fs.writeFileSync(dest, JSON.stringify(data, null, 2));
  const ts = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' });
  console.log(`[router] ${ts} | ${spel} → ${path.basename(dest)} (${data.matcher?.length || 0} matcher)`);
 } catch(e) {
  // Filen kanske skrivs just nu — ignorera
 }
}

// Kolla var 5:e sekund
console.log('[router] Startar — watchar aktuell-rad.json');
route(); // Kör en gång direkt
setInterval(route, 5000);
