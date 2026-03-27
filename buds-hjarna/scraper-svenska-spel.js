#!/usr/bin/env node
// scraper-svenska-spel.js — Hämtar topptipset och stryktipset från Svenska Spel via Puppeteer

const puppeteer = require('puppeteer');
const fs = require('fs');

const CONFIG = {
  output: '/Users/lukas/Sportbot/aktiva-tips/schema-preview.json',
  timeout: 30000
};

async function scrapeTips() {
  let browser;
  try {
    browser = await puppeteer.launch({ headless: true });
    
    // Hämta topptipset
    console.log('🔍 Hämtar topptipset...');
    const topptipset = await scrapePage(browser, 'https://spela.svenskaspel.se/topptipset');
    
    // Hämta stryktipset
    console.log('🔍 Hämtar stryktipset...');
    const stryktipset = await scrapePage(browser, 'https://spela.svenskaspel.se/stryktipset');
    
    // Spara
    const data = {
      date: new Date().toISOString().split('T')[0],
      topptipset: topptipset,
      stryktipset: stryktipset
    };
    
    fs.writeFileSync(CONFIG.output, JSON.stringify(data, null, 2), 'utf8');
    console.log(`✅ ${topptipset.length} topptipset-matcher sparade`);
    console.log(`✅ ${stryktipset.length} stryktipset-matcher sparade`);
    console.log(`📁 Sparat till ${CONFIG.output}`);
    
    await browser.close();
  } catch (e) {
    console.error('❌ Fel:', e.message);
    if (browser) await browser.close();
    process.exit(1);
  }
}

async function scrapePage(browser, url) {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'networkidle2', timeout: CONFIG.timeout });
  
  // Vänta på att matcher-elementet är synligt
  try {
    await page.waitForSelector('[class*="match"], [class*="fixture"], [class*="event"]', { timeout: 5000 });
  } catch (e) {
    console.warn('⚠️ Kunde inte hitta match-element, försöker ändå extrahera...');
  }
  
  // Extrahera matcher via JavaScript
  const matches = await page.evaluate(() => {
    const results = [];
    
    // Försök olika selektorer
    const matchElements = document.querySelectorAll(
      '[class*="match"], [class*="fixture"], [class*="event"], .match-row, .fixture'
    );
    
    if (matchElements.length === 0) {
      console.warn('Inga match-element funna');
      return results;
    }
    
    matchElements.forEach((el, i) => {
      // Försök extrahera text från elementet
      const text = el.textContent || '';
      
      // Sök efter mönster: "Hemma - Borta HH:MM" eller liknande
      const timeMatch = text.match(/(\d{1,2}):(\d{2})/);
      const teams = text.split('-');
      
      if (teams.length >= 2 && timeMatch) {
        results.push({
          nr: i + 1,
          hemma: teams[0].trim().split('\n')[0],
          borta: teams[1].trim().split('\n')[0],
          start: timeMatch[0]
        });
      }
    });
    
    return results;
  });
  
  await page.close();
  return matches;
}

scrapeTips();
