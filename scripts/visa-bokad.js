#!/usr/bin/env node
/**
 * Visar senast bokade rad — läser aktuell-rad.json,
 * avgör typ, kör visa-rad.js med rätt argument.
 * Väntar 3 sek så routern hinner kopiera.
 */
const fs = require('fs');
const { execSync } = require('child_process');

setTimeout(() => {
 try {
  const rad = JSON.parse(fs.readFileSync('/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json'));
  const spel = rad.spel || 'stryktipset';
  console.log(`[visa-bokad] ${spel}`);
  execSync(`node /Users/lukas/Sportbot/scripts/visa-rad.js ${spel}`, { timeout: 15000 });
 } catch(e) {
  console.error('[visa-bokad] FEL:', e.message);
 }
}, 3000);
