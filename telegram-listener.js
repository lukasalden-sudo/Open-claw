#!/usr/bin/env node
/**
 * telegram-listener.js
 * 
 * Aktiveras av OpenClaw-Bud när en bild mottas
 * Sparar bild, kör image-reader.js, returnerar resultat
 * Ingen polling — enbart on-demand
 * 
 * Användning: node ~/Sportbot/telegram-listener.js --image-received /path/to/image.jpg
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const CONFIG = {
  couponDir: '/Users/lukas/Sportbot/aktiva-tips',
  couponFile: '/Users/lukas/Sportbot/aktiva-tips/coupon.jpg',
  radFile: '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json',
  imageReaderPath: '/Users/lukas/Sportbot/image-reader.js'
};

// Argument parsing
const args = process.argv.slice(2);
let imageSource = null;

if (args[0] === '--image-received' && args[1]) {
  imageSource = args[1];
}

/**
 * Kopiera/spara bild
 */
function saveCouponImage(sourcePath) {
  return new Promise((resolve, reject) => {
    try {
      fs.copyFileSync(sourcePath, CONFIG.couponFile);
      console.log(`✅ Image saved to ${CONFIG.couponFile}`);
      resolve();
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * Kör image-reader.js
 */
function runImageReader() {
  return new Promise((resolve, reject) => {
    exec(`source ~/.zshrc && node ${CONFIG.imageReaderPath} ${CONFIG.couponFile}`,
      { timeout: 30000, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          console.error(`❌ image-reader.js failed: ${error.message}`);
          reject(error);
        } else {
          console.log(stdout);
          resolve();
        }
      }
    );
  });
}

/**
 * Läs extraherad raddata
 */
function readCouponData() {
  try {
    const data = fs.readFileSync(CONFIG.radFile, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    console.error(`❌ Error reading coupon data: ${e.message}`);
    return null;
  }
}

/**
 * Formatera svaret enligt Booked-protokoll
 */
function formatCouponResponse(couponData) {
  if (!couponData || !couponData.matcher) {
    return 'Booked. Failed to parse coupon. — Bud';
  }

  const matcher = couponData.matcher;
  const singlar = matcher.filter(m => m.typ === 'singel').length;
  const halvgarderingar = matcher.filter(m => m.typ === 'halvgardering').length;
  const helgarderingar = matcher.filter(m => m.typ === 'helgardering').length;

  // Välj kort kommentar baserad på garderingar
  let comment = '';
  if (helgarderingar >= 3) {
    comment = 'Three full covers. Either genius or degenerate. Still voting degenerate.';
  } else if (halvgarderingar >= 2) {
    comment = 'Hedging. Smart or weak? Too early to tell.';
  } else if (singlar === matcher.length) {
    comment = 'All singles. Balls or stupidity. Time will tell.';
  } else {
    comment = 'Mixed ticket. This syndicate is alive.';
  }

  // Bygg raden
  let response = `Booked. ${comment} — Bud\n\n`;
  response += `📊 RAD INLÄST — TOPPTIPSET\n`;
  response += `✅ 0 rätt | ⚽ 0 igång | 🕐 ${matcher.length} väntar | 🛡️ ${singlar} singlar, ${halvgarderingar} halvgarderingar, ${helgarderingar} helgarderingar\n\n`;

  matcher.forEach(m => {
    const val = m.val.join('');
    const valDisplay = m.val.map(v => {
      if (v === '1') return '🟩1';
      if (v === 'X') return '🟩X';
      if (v === '2') return '🟩2';
    }).join('·');

    const symbols = ['1', 'X', '2'].map(tecken => {
      if (m.val.includes(tecken)) return `🟩${tecken}`;
      return `⬜${tecken}`;
    }).join('·');

    response += `${m.nr} ${m.hemma} - ${m.borta} ${symbols} ${val} 🕐 ${m.tid}\n`;
  });

  return response;
}

/**
 * Main process — on-demand aktivering
 */
async function processCoupon() {
  if (!imageSource) {
    console.error('❌ Usage: node telegram-listener.js --image-received /path/to/image.jpg');
    process.exit(1);
  }

  console.log(`\n🎯 Processing coupon image: ${imageSource}`);

  try {
    // 1. Spara bild
    console.log('📸 Saving image...');
    await saveCouponImage(imageSource);

    // 2. Kör image-reader.js
    console.log('🔍 Running image-reader.js...');
    await runImageReader();

    // 3. Läs resultat
    console.log('📖 Reading coupon data...');
    const couponData = readCouponData();

    if (!couponData) {
      console.error('❌ Failed to read coupon data');
      process.exit(1);
    }

    // 4. Formatera svar
    const response = formatCouponResponse(couponData);

    // 5. Output resultat (för Bud att använda)
    console.log('\n' + response);
    console.log('\n✅ Coupon processed successfully');

  } catch (e) {
    console.error(`❌ Error: ${e.message}`);
    process.exit(1);
  }
}

// Starta on-demand processing
processCoupon();
