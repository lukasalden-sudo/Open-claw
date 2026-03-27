#!/usr/bin/env node
/**
 * read-coupon-image.js
 * 
 * OpenClaw Tool för Bud Fox
 * Sparar mottagen bild, kör image-reader.js, returnerar extraherad rad
 * 
 * Användning från Bud:
 * 1. Kalla exec() med denna fil när bild mottas
 * 2. Returnerar JSON från aktuell-rad.json
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const CONFIG = {
  inputDir: '/Users/lukas/.openclaw/media/inbound',
  outputFile: '/Users/lukas/Sportbot/aktiva-tips/coupon.jpg',
  radFile: '/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json',
  imageReaderPath: '/Users/lukas/Sportbot/image-reader.js'
};

/**
 * Hitta senaste mottagna bildfilen i inbound-mappen
 */
function findLatestImage() {
  try {
    const files = fs.readdirSync(CONFIG.inputDir)
      .filter(f => f.endsWith('.jpg') || f.endsWith('.png'))
      .map(f => ({
        name: f,
        path: path.join(CONFIG.inputDir, f),
        time: fs.statSync(path.join(CONFIG.inputDir, f)).mtime.getTime()
      }))
      .sort((a, b) => b.time - a.time);
    
    if (files.length === 0) {
      return null;
    }
    return files[0].path;
  } catch (e) {
    console.error(`❌ Error reading inbound dir: ${e.message}`);
    return null;
  }
}

/**
 * Kopiera bild till coupon.jpg
 */
function copyImage(sourcePath) {
  try {
    fs.copyFileSync(sourcePath, CONFIG.outputFile);
    console.log(`✅ Image saved to ${CONFIG.outputFile}`);
    return true;
  } catch (e) {
    console.error(`❌ Error copying image: ${e.message}`);
    return false;
  }
}

/**
 * Kör image-reader.js
 */
function runImageReader() {
  return new Promise((resolve, reject) => {
    exec(`source ~/.zshrc && node ${CONFIG.imageReaderPath} ${CONFIG.outputFile}`, 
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
 * Läs resultatet från aktuell-rad.json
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
 * Main process
 */
async function processCouponImage() {
  console.log('🎯 read-coupon-image.js starting...');
  
  // 1. Hitta senaste mottagna bilden
  const imagePath = findLatestImage();
  if (!imagePath) {
    console.error('❌ No image found in inbound directory');
    process.exit(1);
  }
  
  console.log(`📸 Found image: ${imagePath}`);
  
  // 2. Kopiera till coupon.jpg
  if (!copyImage(imagePath)) {
    process.exit(1);
  }
  
  // 3. Kör image-reader.js
  try {
    await runImageReader();
  } catch (e) {
    process.exit(1);
  }
  
  // 4. Läs och returnera resultat
  const couponData = readCouponData();
  if (!couponData) {
    process.exit(1);
  }
  
  // Skriva resultatet till stdout som JSON (för Bud att läsa)
  console.log('\n📊 COUPON_DATA:');
  console.log(JSON.stringify(couponData, null, 2));
  
  process.exit(0);
}

processCouponImage().catch(e => {
  console.error(`❌ Fatal error: ${e.message}`);
  process.exit(1);
});
