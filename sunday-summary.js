#!/usr/bin/env node
// sunday-summary.js — Körs söndag 21:00
// Bud summerar helgen — units, Addes facit, kort kommentar

const https = require('https');
const fs = require('fs');

const CONFIG = {
 budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
 lukasId: 1925082628,
 radFile: '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json',
 addeRegisterFile: '/Users/lukas/Sportbot/buds-hjarna/adde-register.json',
 anthropicKey: process.env.ANTHROPIC_API_KEY || '',
 model: 'claude-haiku-4-5'
};

function sendTelegram(text) {
 return new Promise((resolve, reject) => {
 const data = JSON.stringify({
 chat_id: CONFIG.lukasId,
 text: text
 });
 const options = {
 hostname: 'api.telegram.org',
 path: `/bot${CONFIG.budToken}/sendMessage`,
 method: 'POST',
 headers: { 'Content-Type': 'application/json' }
 };
 const req = https.request(options, resolve);
 req.on('error', reject);
 req.write(data);
 req.end();
 });
}

function callClaude(prompt, systemPrompt) {
 return new Promise((resolve, reject) => {
 const data = JSON.stringify({
 model: CONFIG.model,
 max_tokens: 400,
 system: systemPrompt,
 messages: [{ role: 'user', content: prompt }]
 });
 const options = {
 hostname: 'api.anthropic.com',
 path: '/v1/messages',
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 'x-api-key': CONFIG.anthropicKey,
 'anthropic-version': '2023-06-01'
 }
 };
 const req = https.request(options, (res) => {
 let body = '';
 res.on('data', chunk => body += chunk);
 res.on('end', () => {
 try {
 const parsed = JSON.parse(body);
 resolve(parsed.content[0].text);
 } catch(e) {
 reject(e);
 }
 });
 });
 req.on('error', reject);
 req.write(data);
 req.end();
 });
}

async function run() {
 try {
 const register = JSON.parse(fs.readFileSync(CONFIG.addeRegisterFile, 'utf8'));
 
 let radInfo = '';
 try {
 const rad = JSON.parse(fs.readFileSync(CONFIG.radFile, 'utf8'));
 const matcher = rad.matcher || rad.matches || [];
 const ratt = matcher.filter(m => m.status === 'ratt' || m.correct === true).length;
 radInfo = `Helgens rad: ${ratt}/${matcher.length} rätt.`;
 } catch(e) {
 radInfo = 'Raddata ej tillgänglig.';
 }

 const streak = register.statistik.streak_fel_i_rad;
 const units = register.statistik.units_kostnad_totalt;
 const totalTips = register.statistik.totalt_tips;

 const systemPrompt = fs.readFileSync('/Users/lukas/Sportbot/SOUL.md', 'utf8');

 const prompt = `It's Sunday evening. The weekend is over. Write a short summary to the syndicate.

${radInfo}
Adde's season stats: ${totalTips} tips total, ${streak} losses in a row, ${units} units cost.

Rules:
- ALWAYS write in English. Never Swedish.
- NEVER show internal process like "Reading SOUL.md" — just write the message
- Max 3-4 sentences
- Comment on the weekend results
- One Adde dig based on his streak
- Sharp, Wall Street tone
- Sign off with — Bud`;

 const summary = await callClaude(prompt, systemPrompt);
 await sendTelegram(summary);
 
 console.log('Söndagssummering skickad OK');
 } catch(e) {
 console.error('Fel:', e.message);
 }
}

run();
