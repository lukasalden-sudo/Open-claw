#!/usr/bin/env node
const fs = require("fs");
const https = require("https");
const { execSync } = require("child_process");
const booking = require("./booking");

// Load environment from ~/.zshrc
try {
  execSync("source ~/.zshrc", { shell: "/bin/zsh" });
} catch (e) {
  // Ignore errors
}

const CONFIG = {
  botToken: "8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ",
  lukasId: 1925082628,
  couponPath: "/Users/lukas/Sportbot/aktiva-tips/coupon.jpg",
  radFile: "/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json",
  lastUpdateId: 0
};

async function getUpdates() {
  return new Promise((resolve, reject) => {
    const url = `https://api.telegram.org/bot${CONFIG.botToken}/getUpdates?offset=${CONFIG.lastUpdateId + 1}`;
    
    https.get(url, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          resolve(json.result || []);
        } catch (e) {
          reject(e);
        }
      });
    }).on("error", reject);
  });
}

async function downloadFile(fileId) {
  return new Promise((resolve, reject) => {
    const infoUrl = `https://api.telegram.org/bot${CONFIG.botToken}/getFile?file_id=${fileId}`;
    
    https.get(infoUrl, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", async () => {
        try {
          const json = JSON.parse(data);
          const filePath = json.result.file_path;
          const downloadUrl = `https://api.telegram.org/file/bot${CONFIG.botToken}/${filePath}`;
          
          const file = fs.createWriteStream(CONFIG.couponPath);
          https.get(downloadUrl, (res) => {
            res.pipe(file);
            file.on("finish", () => {
              file.close();
              resolve();
            });
          }).on("error", (err) => {
            fs.unlink(CONFIG.couponPath, () => {});
            reject(err);
          });
        } catch (e) {
          reject(e);
        }
      });
    }).on("error", reject);
  });
}

async function sendBookedResponse() {
  try {
    const couponData = JSON.parse(fs.readFileSync(CONFIG.radFile, "utf8"));
    
    if (!couponData) {
      console.error("[listener] Invalid coupon data");
      return;
    }

    const matcher = couponData.matcher || couponData.matches;
    if (!matcher) return;

    const singlar = matcher.filter((m) => m.typ === "singel" || m.type === "single").length;
    const halvgarderingar = matcher.filter((m) => m.typ === "halvgardering" || m.type === "half-cover").length;
    const helgarderingar = matcher.filter((m) => m.typ === "helgardering" || m.type === "full-cover").length;

    let comment = "Loaded. — Bud";
    if (helgarderingar >= 3) {
      comment = "Three full covers. Either genius or degenerate. — Bud";
    } else if (halvgarderingar >= 2) {
      comment = "Hedging. Smart or weak? Too early to tell. — Bud";
    } else if (singlar === matcher.length) {
      comment = "All singles. Balls or stupidity. — Bud";
    } else {
      comment = "Mixed ticket. This syndicate is alive. — Bud";
    }

    let response = `Booked. ${comment}\n\n`;
    response += `📊 RAD INLÄST — ${(couponData.spel || "stryktipset").toUpperCase()}\n`;
    response += `✅ 0 rätt | ⚽ 0 igång | 🕐 ${matcher.length} väntar | 🛡️ ${singlar} singlar, ${halvgarderingar} halvgarderingar, ${helgarderingar} helgarderingar\n\n`;

    matcher.forEach((m) => {
      const nr = m.nr || m.id;
      const hemma = m.hemma || m.matchup?.split(" - ")[0];
      const borta = m.borta || m.matchup?.split(" - ")[1];
      const tid = m.tid || m.kickoff;
      const val = m.val || (m.selection ? [m.selection] : []);
      
      const symbols = ["1", "X", "2"]
        .map((tecken) => {
          if (val.includes(tecken)) return `🟩${tecken}`;
          return `⬜${tecken}`;
        })
        .join("·");
      const valStr = val.join("");
      
      response += `${nr} ${hemma} - ${borta} ${symbols} ${valStr} 🕐 ${tid}\n`;
    });

    return new Promise((resolve) => {
      const message = {
        chat_id: CONFIG.lukasId,
        text: response
      };

      const payload = JSON.stringify(message);
      const options = {
        hostname: "api.telegram.org",
        path: `/bot${CONFIG.botToken}/sendMessage`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": payload.length
        },
        timeout: 5000
      };

      const req = https.request(options, (res) => {
        res.on("data", () => {});
        res.on("end", () => {
          console.log("[listener] ✅ Booked-svar skickat");
          resolve();
        });
      });

      req.on("error", (err) => {
        console.error("[listener] Telegram error:", err.message);
        resolve();
      });

      req.write(payload);
      req.end();
    });
  } catch (error) {
    console.error("[listener] Failed to send response:", error.message);
  }
}

async function processImage() {
  try {
    console.log("[listener] Running image-reader.js...");
    const env = Object.assign({}, process.env);
    // Ensure ANTHROPIC_API_KEY is set
    if (!env.ANTHROPIC_API_KEY) {
      const result = execSync("source ~/.zshrc && echo $ANTHROPIC_API_KEY", {
        shell: "/bin/bash",
        encoding: "utf8"
      }).trim();
      env.ANTHROPIC_API_KEY = result;
    }
    
    const output = execSync(`node ~/Sportbot/image-reader.js ${CONFIG.couponPath}`, {
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024,
      env: env
    });
    console.log("[listener]", output);
    
    // Send Booked-response directly
    await sendBookedResponse();
    
    return true;
  } catch (error) {
    console.error("[listener] image-reader.js failed:", error.message);
    return false;
  }
}

async function main() {
  console.log("[listener] Starting Telegram polling...");
  
  while (true) {
    try {
      const updates = await getUpdates();
      
      for (const update of updates) {
        CONFIG.lastUpdateId = update.update_id;
        
        if (!update.message) continue;
        if (update.message.from.id !== CONFIG.lukasId) continue;
        
        // Textmeddelanden — radbokning
        if (update.message.text) {
          const handled = await booking.processMessage(update.message.text);
          if (handled) continue;
        }
        
        // Check if message contains photo
        if (update.message.photo && update.message.photo.length > 0) {
          console.log("[listener] ✅ Photo detected, downloading...");
          
          try {
            const bestPhoto = update.message.photo[update.message.photo.length - 1];
            await downloadFile(bestPhoto.file_id);
            console.log("[listener] ✅ Photo saved");
            
            // Process image in background (don't wait)
            processImage().then(() => {
              console.log("[listener] ✅ image-reader.js succeeded, JSON ready");
            }).catch((err) => {
              console.error("[listener] Background processing failed:", err.message);
            });
            
            // Don't wait for processImage — continue polling immediately
          } catch (error) {
            console.error("[listener] Error downloading photo:", error.message);
          }
        }
      }
      
      // Poll every 2 seconds
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } catch (error) {
      console.error("[listener] Error:", error.message);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

main();
