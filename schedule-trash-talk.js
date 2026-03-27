#!/usr/bin/env node
// schedule-trash-talk.js — Körs varje måndag 00:01
// Väljer 2 slumpmässiga dagar tisdag-torsdag och tider 17:00-23:30
// Schemalägger trash-talk.js via launchd/at

const { execSync } = require('child_process');

function randomBetween(min, max) {
 return Math.floor(Math.random() * (max - min + 1)) + min;
}

function scheduleTrashTalk() {
 // Välj 2 unika dagar: 2=tisdag, 3=onsdag, 4=torsdag
 const days = [2, 3, 4];
 const shuffled = days.sort(() => Math.random() - 0.5);
 const chosenDays = shuffled.slice(0, 2);

 chosenDays.forEach((dayOffset, i) => {
 // Beräkna datum
 const now = new Date();
 const targetDate = new Date(now);
 targetDate.setDate(now.getDate() + (dayOffset - now.getDay() + 7) % 7);
 
 // Slumpmässig tid 17:00-23:30
 const hour = randomBetween(17, 23);
 const minute = randomBetween(0, 59);
 
 const dateStr = targetDate.toISOString().split('T')[0];
 const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
 
 console.log(`Scheduling trash-talk ${i+1}: ${dateStr} ${timeStr}`);
 
 try {
 // Använd 'at' för att schemalägga
 const cmd = `echo "node /Users/lukas/Sportbot/trash-talk.js" | at ${timeStr} ${dateStr}`;
 execSync(cmd);
 console.log(`✅ Trash-talk ${i+1} schemalagd: ${dateStr} ${timeStr}`);
 } catch(e) {
 console.error(`❌ Fel vid schemaläggning: ${e.message}`);
 }
 });
}

scheduleTrashTalk();
