#!/usr/bin/env node
// trash-talk.js — Skickar ett spontant Bud-meddelande till gruppen
// Körs av schedule-trash-talk.js vid slumpmässig tid tisdag-torsdag

const https = require('https');
const fs = require('fs');

const CONFIG = {
 budToken: '8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ',
 lukasId: 1925082628,
 addeHanFile: '/Users/lukas/Sportbot/buds-hjarna/adde-hån.json',
 citatBankFile: '/Users/lukas/Sportbot/buds-hjarna/citat-bank.json',
 addeRegisterFile: '/Users/lukas/Sportbot/buds-hjarna/adde-register.json'
};

function sendTelegram(text) {
 return new Promise((resolve) => {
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
 req.write(data);
 req.end();
 });
}

function pickUnused(arr) {
 const unused = arr.filter(q => !q.använd);
 if (unused.length === 0) return arr[Math.floor(Math.random() * arr.length)];
 return unused[Math.floor(Math.random() * arr.length)];
}

function markUsed(file, category, index) {
 try {
 const data = JSON.parse(fs.readFileSync(file, 'utf8'));
 const today = new Date().toISOString().split('T')[0];
 if (category === 'adde') {
 data.oanvända[index].använd = today;
 // Flytta till använda
 const used = data.oanvända.splice(index, 1)[0];
 data.använda.push(used);
 }
 fs.writeFileSync(file, JSON.stringify(data, null, 2));
 } catch(e) {
 console.error('markUsed error:', e.message);
 }
}

async function run() {
 try {
 // Bestäm typ — 70% Adde-hugg, 30% generisk citat-bank
 const useAdde = Math.random() < 0.7;

 if (useAdde) {
 const addeData = JSON.parse(fs.readFileSync(CONFIG.addeHanFile, 'utf8'));
 const register = JSON.parse(fs.readFileSync(CONFIG.addeRegisterFile, 'utf8'));
 
 const unused = addeData.oanvända;
 if (!unused || unused.length === 0) {
 console.log('Inga oanvända Adde-hugg kvar — hoppar över');
 return;
 }
 
 // adde-hån.json har strings direkt i arrayen
 const idx = Math.floor(Math.random() * unused.length);
 let msg = unused[idx];
 
 // Ersätt eventuella platshållare
 const streak = register.statistik.streak_fel_i_rad;
 const units = register.statistik.units_kostnad_totalt;
 if (streak > 0) msg = msg.replace('[X]', streak);
 if (units > 0) msg = msg.replace('[X]', units.toFixed(1));
 
 await sendTelegram(msg);
 
 // Flytta från oanvända till använda
 addeData.oanvända.splice(idx, 1);
 addeData.använda.push({ fras: msg, använd: new Date().toISOString().split('T')[0] });
 fs.writeFileSync(CONFIG.addeHanFile, JSON.stringify(addeData, null, 2));
 
 } else {
 // Generisk vinst/förlust-fras eller kickoff
 const citatBank = JSON.parse(fs.readFileSync(CONFIG.citatBankFile, 'utf8'));
 const categories = ['vinst_fraser', 'forlust_fraser'];
 const cat = categories[Math.floor(Math.random() * categories.length)];
 const pick = pickUnused(citatBank[cat]);
 
 await sendTelegram(pick.fras);
 
 // Markera använd
 const idx = citatBank[cat].indexOf(pick);
 citatBank[cat][idx].använd = new Date().toISOString().split('T')[0];
 fs.writeFileSync(CONFIG.citatBankFile, JSON.stringify(citatBank, null, 2));
 }

 console.log('Trash-talk skickat OK');
 } catch(e) {
 console.error('Fel:', e.message);
 }
}

run();
