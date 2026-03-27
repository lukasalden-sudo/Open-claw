#!/usr/bin/env node
// friday-analysis.js — Körs fredag 20:00
// Bud läser stryktipset-schema och skickar kortfattad föranalys till gruppen

const https = require('https');
const fs = require('fs');

const CONFIG = {
 budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
 lukasId: 1925082628,
 schemaStryk: '/Users/lukas/Sportbot/aktiva-tips/schema-stryktipset.json',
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
 max_tokens: 500,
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
 // Läs schema
 const schema = JSON.parse(fs.readFileSync(CONFIG.schemaStryk, 'utf8'));
 const register = JSON.parse(fs.readFileSync(CONFIG.addeRegisterFile, 'utf8'));
 
 const matches = schema.matcher || schema.matches || [];
 if (matches.length === 0) {
 console.log('Inget schema — hoppar över fredagsanalys');
 return;
 }

 // Bygg matchlista
 const matchList = matches.map((m, i) => {
 const home = m.hemma || m.home;
 const away = m.borta || m.away;
 let odds = '';
 if (m.odds) {
 const o1 = m.odds['one'] || m.odds['1'] || '?';
 const oX = m.odds['x'] || m.odds['X'] || '?';
 const o2 = m.odds['two'] || m.odds['2'] || '?';
 odds = `${o1} · ${oX} · ${o2}`;
 }
 return `${i+1}. ${home} - ${away} ${odds}`;
 }).join('\n');

 const streak = register.statistik.streak_fel_i_rad;
 const units = register.statistik.units_kostnad_totalt;

 const systemPrompt = fs.readFileSync('/Users/lukas/Sportbot/SOUL.md', 'utf8');

 const prompt = `It's Friday. Write a short pre-match analysis to the syndicate about the weekend's stryktipset.

Matches this weekend:
${matchList}

Adde's current streak: ${streak} losses in a row. Total units cost: ${units}.

Rules:
- ALWAYS write in English. Never Swedish.
- NEVER show internal process like "Reading SOUL.md" — just write the message
- Max 4-5 sentences total
- Comment on 2-3 matches you have a strong opinion on
- ALWAYS include a Brentford comment if they're playing
- One short Adde warning
- Sign off with your signature
- Wall Street arrogance, betting slang, keep it sharp`;

 const analysis = await callClaude(prompt, systemPrompt);
 await sendTelegram(analysis);
 
 console.log('Fredagsanalys skickad OK');
 } catch(e) {
 console.error('Fel:', e.message);
 }
}

run();
