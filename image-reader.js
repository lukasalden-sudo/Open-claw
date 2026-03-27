#!/usr/bin/env node
// image-reader.js — Läser kupongbild och extraherar matcher/val/garderingar

const fs = require("fs");
const path = require("path");

const CONFIG = {
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: "claude-sonnet-4-6",
  outputFile: "/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json"
};

async function readCouponImage(imagePath) {
  if (!CONFIG.apiKey) {
    console.error("❌ ANTHROPIC_API_KEY not set");
    process.exit(1);
  }

  if (!imagePath || !fs.existsSync(imagePath)) {
    console.error(`❌ File not found: ${imagePath}`);
    process.exit(1);
  }

  try {
    // Läs bildfilen
    const imageData = fs.readFileSync(imagePath);
    const base64Image = imageData.toString("base64");

    console.log("📸 Sending image to Claude Sonnet...");

    // Anropa Anthropic API via fetch
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": CONFIG.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: CONFIG.model,
        max_tokens: 2000,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: base64Image
                }
              },
              {
                type: "text",
                text: `You are reading a Swedish betting slip image from svenskaspel.se (topptipset or stryktipset).

CRITICAL: Button Detection - Color-based
For TOPPTIPSET (8 matches): A button is SELECTED if it has an ORANGE/dark background.
For STRYKTIPSET (13 matches): A button is SELECTED if it has a BLUE/dark background.

For each match, count how many buttons (1, X, 2) are selected:
- 1 selected button = single (singel)
- 2 selected buttons = half-cover (halvgardering)
- 3 selected buttons = full-cover (helgardering)

Return ONLY valid JSON (no markdown, no explanation):
{
"spel": "topptipset or stryktipset",
"matcher": [
{"nr": 1, "hemma": "Team A", "borta": "Team B", "tid": "HH:MM", "val": ["1","X"], "typ": "halvgardering"},
{"nr": 2, "hemma": "Team C", "borta": "Team D", "tid": "HH:MM", "val": ["1"], "typ": "singel"}
]
}

Count every colored button carefully. Return only JSON.`
              }
            ]
          }
        ]
      })
    });

    if (!response.ok) {
      const error = await response.json();
      console.error(`❌ API Error: ${response.statusCode}`, error);
      process.exit(1);
    }

    const data = await response.json();
    const jsonMatch = data.content[0]?.text?.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      console.error("❌ No JSON found in response");
      process.exit(1);
    }

    // Spara resultatet
    const couponData = JSON.parse(jsonMatch[0]);
    fs.writeFileSync(CONFIG.outputFile, JSON.stringify(couponData, null, 2));

    // Räkna garderingar
    const singlar = couponData.matcher?.filter((m) => m.typ === "singel").length || 0;
    const halvgarderingar = couponData.matcher?.filter((m) => m.typ === "halvgardering").length || 0;
    const helgarderingar = couponData.matcher?.filter((m) => m.typ === "helgardering").length || 0;

    // Bekräftelse
    console.log(`✅ Coupon data extracted and saved to ${CONFIG.outputFile}`);
    console.log(`📊 Matches: ${couponData.matcher?.length || 0}`);
    console.log(`🛡️ Singlar: ${singlar}, Halvgarderingar: ${halvgarderingar}, Helgarderingar: ${helgarderingar}`);
  } catch (e) {
    console.error(`❌ Error: ${e.message}`);
    process.exit(1);
  }
}

// Argument: node image-reader.js /path/to/image.jpg
const imagePath = process.argv[2];
readCouponImage(imagePath);
