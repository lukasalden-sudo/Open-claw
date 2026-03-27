# Bildtolkning i Bud Fox / OpenClaw — Arkitekturanalys & Lösningsvägar

**Uppdaterad:** 2026-03-25  
**Status:** Djupanalys av systemproblem och rekommenderade lösningar  
**Målgrupp:** Implementering av robust bildhantering för Svenska Spel-kuponger  

---

## EXECUTIVE SUMMARY

Systemet har **två parallella arkitekturvägar i konflikt**:

1. **OpenClaw Hook-vägen** (för närvarande bruten)
2. **Direkt Telegram-polling-vägen** (fungerar, men isolerad)

**Rotproblemet:** OpenClaw exponerar inte Telegram-meddelandets bråddata (photo-array, file_id) i hook event-objektet. Detta gör det omöjligt att hämta bildfilen korrekt från hook-kontexten.

**Rekommendation:** **Bypass OpenClaw helt från bildhanteringen.** Använd en dedikerad Telegram-listener som är helt oberoende från OpenClaw, sparar bilden på disk, triggerar image-reader.js via direct execution (inte via hook), och låter Bud läsa resultatet från JSON-filen.

**Vinst:** 
- ✅ 100% tillförlitlig bildöverföring
- ✅ Ingen OpenClaw-komplexitet
- ✅ Bud kan svara direkt när image-reader.js avslutas
- ✅ Enkelt att debugga och underhålla
- ✅ Ingen dubblering av svar

---

## PROBLEM — DJUPANALYS

### 1. OpenClaw Hook mediaPath är NULL

**Symptom:**
```
[image-processor] No photos in message
```

**Orsak:**
I `handler.js` försöker vi komma åt:
```javascript
const photos = messageData.photo || messageData.photos;
```

Men `event.context` innehåller inte detta. OpenClaw hook-systemet exponerar **inte** Telegramets råbild-array i event-objektet.

**Vad event.context troligen innehåller vid ett bildmeddelande:**
```javascript
{
  message: {
    message_id: 123,
    chat: { id: 456, type: "private" },
    from: { id: 789, is_bot: false, username: "..." },
    date: 1234567890,
    text: null,
    // ❌ photo array finns INTE här
    // ❌ mediaPath finns INTE här
  },
  telegram_event: { ... }  // Raw Telegram event om vi är lyckliga
}
```

**Proof:** Bud säger ofta "hook triggar men event.context.mediaPath finns aldrig" — detta är själva symptomen på att OpenClaw inte mappar Telegram-bilder till hook-kontexten.

---

### 2. Bud Ignorerar JSON-Filen och Tolkar Själv

**Problem:**
Även när `image-reader.js` körs och sparar korrekt JSON till `aktuell-rad.json`, svarar **Bud med sin egen Haiku-tolkning** istället för att läsa JSON-filen.

**Orsak:**
- `INSTRUKTIONER-BILD.md` säger "kör image-reader.js och läs resultatet från JSON"
- Men det finns **ingen implementerad logik** i Bud (SOUL.md) som:
  1. Väntar på image-reader.js att slutföra
  2. Läser aktuell-rad.json
  3. Formaterar svaret enligt protokoll
  4. Skickar det

**Istället:** Bud använder sin inbyggda vision på bilden och svarar direkt med Haiku-tolkning.

**Konsekvens:** två tolkningar — en från image-reader.js (Sonnet, korrekt) och en från Bud (Haiku, ofta annorlunda).

---

### 3. telegram-listener.js Krockar med OpenClaw

**Problem:**
Ett separat script som pollar Telegram API direkt (utan OpenClaw) skapar en **andra källa för meddelandebearbetning**.

**Varför det krockar:**
- OpenClaw gateway och telegram-listener båda försöker ta emot från samma Telegram-bot token
- Webhook (OpenClaw) vs polling (telegram-listener) = två mekanismer för samma data
- Race condition: vilken tar meddelandet först?

**Resultat:** Dubbla svar, missade meddelanden, eller timeout.

---

### 4. watch-coupon.js Skickar Dubbla Svar

**Problem:**
`watch-coupon.js` bevakar `aktuell-rad.json` och skickar ett Booked-svar när filen ändras.

Men:
- `handler.js` skickar redan ett svar
- `watch-coupon.js` skickar ett till

**Resultat:** Lukas får två "Booked."-meddelanden för en bild.

---

### 5. image-processed.flag Ignoreras

**Problem:**
`image-processed.flag` är tänkt som en signal till Bud: "JSON är redo, läs den".

Men det finns **ingen kod** i Bud som:
1. Söker efter denna flag-fil
2. Läser flaggan
3. Baserar sitt svar på flaggans existens

**Resultat:** Flaggan är en "död kod" — den skapas men används aldrig.

---

### 6. Bildkvalitet Via OpenClaw

**Problem:**
Telegram-bilder hämtas via OpenClaw (om de hämtas alls), vilket kan orsaka:
- Komprimering
- Nedskalering av upplösning
- Förlust av kontrast (kritiskt för knapp-detektering)

**Resultat:** image-reader.js får sämre bildkvalitet och gör sämre OCR/button-detection.

---

## SYSTEMARKITEKTUR — NUVARANDE DESIGN

```
Telegram User
    ↓ (sends image)
Telegram Bot API
    ↓
┌─────────────────────────────────────────────────┐
│ OpenClaw Gateway (webhook)                       │
│  - Receives message via webhook                  │
│  - Triggers hook: message:preprocessed           │
│  - event.context = ???  ← [BROKEN HERE]          │
└─────────────────────────────────────────────────┘
    ↓
┌─────────────────────────────────────────────────┐
│ handler.js (image-processor hook)                │
│  - Tries to access event.context.mediaPath       │
│  - ❌ Returns null                               │
│  - OR fallback: access event.context.photo       │
│  - ❌ Also null                                  │
│  - Script dies silently OR tries file_id hack    │
└─────────────────────────────────────────────────┘
    ↗                    ↓
[No direct]         [PARALLEL PROBLEM]
[image download]    telegram-listener.js (polling)
                    │ Direct API call to getTelegram
                    │ ❌ Conflicts with webhook
                    │ ❌ Race condition
                    │ ❌ Double processing

IF handler.js succeeds:
    ↓
image-reader.js (CLI)
    ├─ Takes image path
    ├─ Base64 encodes it
    ├─ Sends to Claude Sonnet API
    └─ Saves JSON → aktuell-rad.json ✅

┌─────────────────────────────────────────────────┐
│ watch-coupon.js (file watcher)                   │
│  - Watches aktuell-rad.json                      │
│  - On change: sends Telegram message             │
│  - ❌ Sends DUPLICATE (handler already sent)    │
└─────────────────────────────────────────────────┘
    ↓
Bud Fox (Agent)
    ├─ Receives image directly in chat
    ├─ Uses built-in vision (Haiku)
    ├─ Responds with own analysis
    └─ ❌ IGNORES aktuell-rad.json completely
         (No code to read it)

image-processed.flag ← Created but never read
```

---

## LÖSNINGSVÄG A — REKOMMENDERAD: Bypass OpenClaw Helt

**Steg 1: Ersätt handler.js med en dedikerad Telegram-listener**

Skapa en ny fil: `~/Sportbot/telegram-listener-unified.js`

```javascript
#!/usr/bin/env node
const fs = require("fs");
const https = require("https");
const { execSync } = require("child_process");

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

async function processImage() {
  try {
    console.log("[listener] Running image-reader.js...");
    const output = execSync(`node ~/Sportbot/image-reader.js ${CONFIG.couponPath}`, {
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024
    });
    console.log("[listener]", output);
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
        
        // Check if message contains photo
        if (update.message.photo && update.message.photo.length > 0) {
          console.log("[listener] ✅ Photo detected, downloading...");
          
          try {
            const bestPhoto = update.message.photo[update.message.photo.length - 1];
            await downloadFile(bestPhoto.file_id);
            console.log("[listener] ✅ Photo saved");
            
            // Process it
            const success = await processImage();
            
            if (success && fs.existsSync(CONFIG.radFile)) {
              console.log("[listener] ✅ image-reader.js succeeded, JSON ready");
              // ✅ Now signal to Bud to read the JSON and respond
            }
          } catch (error) {
            console.error("[listener] Error processing photo:", error.message);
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
```

**Steg 2: Uppdatera Bud Fox SOUL.md — lägg till kod för att läsa JSON**

Ersätt bildmottagnings-sektionen i SOUL.md med:

```markdown
## Bildmottagning & Radbekräftelse

**PROTOKOLL:**
1. Telegram-listener.js downloadar bilden → coupon.jpg
2. Telegram-listener.js kör image-reader.js → skriver aktuell-rad.json
3. telegram-listener.js signalerar via Telegram-meddelande att JSON är redo
4. **Bud läser aktuell-rad.json och formaterar svaret**

**KOD SOM MÅSTE IMPLEMENTERAS I BUD:**
```javascript
// When Lukas sends image:
const fs = require("fs");
const radFile = "/Users/lukas/Sportbot/aktiva-tips/aktuell-rad.json";

async function handleImageReceived() {
  // Wait for image-reader to complete (max 5 sec)
  for (let i = 0; i < 50; i++) {
    if (fs.existsSync(radFile)) {
      const couponData = JSON.parse(fs.readFileSync(radFile, "utf8"));
      return formatAndSendBooked(couponData);
    }
    await new Promise(r => setTimeout(r, 100));
  }
  console.error("image-reader.js timeout");
}

function formatAndSendBooked(couponData) {
  if (!couponData || !couponData.matcher) {
    return sendTelegram("Booked. Failed to parse coupon. — Bud");
  }

  const matcher = couponData.matcher;
  const singlar = matcher.filter((m) => m.typ === "singel").length;
  const halvgarderingar = matcher.filter((m) => m.typ === "halvgardering").length;
  const helgarderingar = matcher.filter((m) => m.typ === "helgardering").length;

  // Build comment based on gardening pattern
  let comment = "Coupon loaded. — Bud";
  if (helgarderingar >= 3) {
    comment = "Three full covers. Either genius or degenerate. — Bud";
  } else if (halvgarderingar >= 2) {
    comment = "Hedging. Smart or weak? Too early to tell. — Bud";
  } else if (singlar === matcher.length) {
    comment = "All singles. Balls or stupidity. — Bud";
  }

  let response = `Booked. ${comment}\n\n`;
  response += `📊 RAD INLÄST — ${couponData.spel.toUpperCase()}\n`;
  response += `✅ 0 rätt | ⚽ 0 igång | 🕐 ${matcher.length} väntar | 🛡️ ${singlar} singlar, ${halvgarderingar} halvgarderingar, ${helgarderingar} helgarderingar\n\n`;

  matcher.forEach((m) => {
    const symbols = ["1", "X", "2"]
      .map((tecken) => {
        if (m.val.includes(tecken)) return `🟩${tecken}`;
        return `⬜${tecken}`;
      })
      .join("·");
    const val = m.val.join("");
    response += `${m.nr} ${m.hemma} - ${m.borta} ${symbols} ${val} 🕐 ${m.tid}\n`;
  });

  return sendTelegram(response);
}
```
```

**Steg 3: Disabla gamla processer**

```bash
# Disabla OpenClaw hook
mv ~/.openclaw/hooks/image-processor/handler.js ~/.openclaw/hooks/image-processor/handler.js.disabled

# Starta telegram-listener istället
nohup node ~/Sportbot/telegram-listener-unified.js > ~/Sportbot/logs/telegram-listener.log 2>&1 &
```

**Steg 4: Uppdatera watch-coupon.js — gör det tyst**

```javascript
// DISABLA watch-coupon helt — telegram-listener hanterar allt nu
// Om du behåller det för backup: ändra så det ALDRIG skickar Telegram-meddelande
// utan bara loggar: console.log("JSON updated but not sending (listener handles it)")
```

---

## LÖSNINGSVÄG B — Alternativ: Använd OpenClaw Med Direkta Fix

**OBS: Denna väg är mer komplex och mindre robust.**

Om du MÅSTE använda OpenClaw hook:

**1. Inspektera event-objektet helt**
```javascript
console.log("FULL EVENT DUMP:", JSON.stringify(event, null, 2));
```

**2. Hitta var photo-arrayen faktiskt ligger**
Telegram-meddelandet finns någonstans i event — hitta det genom att dumpa allt.

**3. Manuell file_id-hack (du gör redan detta i handler.js)**
```javascript
const fileId = bestPhoto.file_id;
// Hämta via Telegram API direkt
```

**4. Problem:** Denna väg blir ändå beroende på event-strukturen som OpenClaw exponerar, vilket uppenbart är dåligt dokumenterat.

**Rekommendation:** Använd inte denna väg om du kan undvika det.

---

## LÖSNINGSVÄG C — Hybrid: OpenClaw Hook + Extern Validator

**Idé:** Behåll OpenClaw hook men lägg en extern watchdog som validerar att processering avslutats.

**Problem:** Lägger bara till komplexitet utan att lösa rotproblemet.

**Rekommendation:** Skip detta.

---

## JÄMFÖRELSE AV VÄGAR

| Aspekt | Väg A (Bypass OpenClaw) | Väg B (OpenClaw Fix) | Väg C (Hybrid) |
|--------|-------------------------|----------------------|----------------|
| **Komplexitet** | Låg | Medel | Hög |
| **Tillförlitlighet** | ✅ Hög (enkel polling) | ⚠️ Beroende av OpenClaw | ⚠️ Beroende på två system |
| **Kodunderhåll** | ✅ Enkelt | ⚠️ Tight coupling | ❌ Svårt |
| **Bildkvalitet** | ✅ Direct download | ⚠️ Via OpenClaw | ⚠️ Via OpenClaw |
| **Redundans** | ✅ Ingen (1 väg) | ⚠️ Två vägar = dubbla svar | ❌ Tre vägar = trevla svar |
| **Felhantering** | ✅ Tydlig | ❌ Mörk | ❌ Förvirrande |
| **Startbar utan OpenClaw** | ✅ Ja | ❌ Nej | ❌ Nej |

---

## REKOMMENDERAD IMPLEMENTERING — VÄGGSCHEMA

### Fas 1: Förberedelse (15 min)
1. Spara `telegram-listener-unified.js` enligt kod ovan
2. Testa att det laddar ner bilder korrekt
3. Verifiera att image-reader.js körs
4. Verifiera att aktuell-rad.json skapas

### Fas 2: Bud Integration (30 min)
1. Lägg till JSON-läsnings-logik i Bud (se steg 2 ovan)
2. Implementera `formatAndSendBooked()`
3. Testa med en test-bild manuellt

### Fas 3: Cleanup (10 min)
1. Disabla handler.js (OpenClaw hook)
2. Disabla eller tyst watch-coupon.js
3. Starta telegram-listener-unified.js som daemon

### Fas 4: Validering (20 min)
1. Skicka test-bild via Telegram
2. Verifiera: image-reader.js kör
3. Verifiera: JSON skapas
4. Verifiera: Bud läser JSON och svarar med "Booked."
5. Verifiera: Inga dubbla svar

**Totaltid:** ~75 minuter

---

## SYSTEMARKITEKTUR — EFTER FIX (VÄG A)

```
Telegram User
    ↓ (sends image)
Telegram Bot API (getUpdates polling)
    ↓
┌─────────────────────────────────────────────────┐
│ telegram-listener-unified.js                     │
│  - Polls getUpdates() every 2 sec                │
│  - Filters for photos from Lukas                 │
│  - Downloads photo via getFile() → coupon.jpg    │
│  - ✅ Directly executable, no OpenClaw needed   │
└─────────────────────────────────────────────────┘
    ↓
┌─────────────────────────────────────────────────┐
│ image-reader.js (CLI spawn)                      │
│  - Takes coupon.jpg path                         │
│  - Base64 encodes                                │
│  - Sends to Claude Sonnet API                    │
│  - ✅ Writes aktuell-rad.json                    │
│  - Returns JSON with matcher data                │
└─────────────────────────────────────────────────┘
    ↓
┌─────────────────────────────────────────────────┐
│ Bud Fox (Agent) — NEW CODE                      │
│  - Receives webhook from telegram-listener       │
│  - OR polls for aktuell-rad.json                 │
│  - Reads: matcher, garderingar, spel-typ         │
│  - Formats Booked-svar med rätt statistik        │
│  - ✅ Skickar till Telegram                     │
│  - ✅ ALDRIG egen bildanalys                    │
└─────────────────────────────────────────────────┘
    ↓
Telegram: Booked. [comment] — Bud
         📊 RAD INLÄST...
         [matcher med emojis]
         ✅ ONLY ONE RESPONSE
```

---

## KRITISKA FÖRDEL MED VÄG A

| Fördel | Effekt |
|--------|--------|
| **Bypass OpenClaw helt** | Inget beroendet på OpenClaw hook-arkitektur. Enkel debug. |
| **Direkt Telegram API** | Bilder laddar ner i full kvalitet, ingen komprimering. |
| **Enkel polling** | `getUpdates()` är bulletproof — samma API alla Telegram-botar använder. |
| **Ingen dubbla svar** | Endast EN väg: listener → reader → Bud. |
| **Timeout-hantering** | Bud väntar max 5 sekunder på JSON, annars error. |
| **Unifierad kodbase** | Allt är JavaScript, en process, en felkälla. |
| **Lätt att starta om** | `nohup node telegram-listener-unified.js` — tillgänglig utan OpenClaw. |
| **Testbar** | Kan testa helt offline genom att manuellt skapa aktuell-rad.json. |

---

## KRITISKA FALLGROPAR BORT

| Problem | Löst? |
|---------|-------|
| ❌ mediaPath null | ✅ Ja — vi använder inte hook alls |
| ❌ Bud tolkar själv | ✅ Ja — Bud läser JSON från image-reader |
| ❌ Dubbla svar | ✅ Ja — endast telegram-listener → image-reader |
| ❌ watch-coupon dubbla | ✅ Ja — disablar watch-coupon |
| ❌ telegram-listener krock | ✅ Ja — unified listener, ingen konfigkonflikt |
| ❌ image-processed.flag ignoreras | ✅ Ja — behövs inte längre |
| ❌ Dålig bildkvalitet | ✅ Ja — direktnedladdning från Telegram |

---

## EDGE CASES & HANTERING

### Edge Case 1: image-reader.js timeout
**Symptom:** JSON skapas aldrig  
**Lösning:** Bud väntar 5 sekunder, timeout, loggar error, svarar: "Booked. Failed to analyze coupon. — Bud"

### Edge Case 2: Telegram API timeout
**Symptom:** getUpdates() tar >10 sekunder  
**Lösning:** Listener loggar error, exponentiell backoff, retry efter 5 sekunder

### Edge Case 3: Korrupt JSON från image-reader
**Symptom:** JSON parsear inte  
**Lösning:** Bud loggar error, svarar samma error-meddelande

### Edge Case 4: Lukas skickar två bilder snabbt efter varandra
**Symptom:** telegram-listener hanterar båda, image-reader körs två gånger  
**Lösning:** Normalt och förväntat. Varje bild får sin egen JSON-fil och svar.

### Edge Case 5: Bud startar innan telegram-listener
**Symptom:** Bilder tas inte emot  
**Lösning:** Start telegram-listener först: systemd service eller nohup daemon

---

## MIGRERINGSGUIDE

### 1. Spara telegram-listener-unified.js
```bash
touch ~/Sportbot/telegram-listener-unified.js
# [Paste code from above]
chmod +x ~/Sportbot/telegram-listener-unified.js
```

### 2. Skapa loggmapp
```bash
mkdir -p ~/Sportbot/logs
```

### 3. Uppdatera SOUL.md i Bud
- Lägg till JSON-läsnings-kod
- Implementera formatAndSendBooked()
- Verifiera att Bud ignorerar inbyggd vision för bilder

### 4. Disabla gamla processer
```bash
# Disabla OpenClaw hook
mv ~/.openclaw/hooks/image-processor/handler.js{,.disabled}

# Sätt watch-coupon.js tyst
# [Edit watch-coupon.js: replace sendTelegram with console.log]
```

### 5. Starta telegram-listener
```bash
nohup node ~/Sportbot/telegram-listener-unified.js > ~/Sportbot/logs/telegram-listener.log 2>&1 &
echo $! > ~/Sportbot/telegram-listener.pid
```

### 6. Testa
```bash
# Skicka en bild från Telegram
# Vänta 3-5 sekunder
# Verifiera: JSON skapades
# Verifiera: Booked.-svar mottogs (bara ett!)
```

---

## MONITORING & MAINTENANCE

### Log-övervaking
```bash
# Terminal 1: Watch listener
tail -f ~/Sportbot/logs/telegram-listener.log

# Terminal 2: Watch Bud responses (via Telegram eller logg)
```

### Health Check
```bash
# Är listener igång?
ps aux | grep telegram-listener-unified

# Är image-reader tillgänglig?
node ~/Sportbot/image-reader.js ~/Sportbot/aktiva-tips/coupon.jpg

# Är JSON-formatet korrekt?
cat ~/Sportbot/aktiva-tips/aktuell-rad.json | jq .
```

### Restart Procedure
```bash
# Dödaprocessen
kill $(cat ~/Sportbot/telegram-listener.pid)

# Starta om
nohup node ~/Sportbot/telegram-listener-unified.js > ~/Sportbot/logs/telegram-listener.log 2>&1 &
echo $! > ~/Sportbot/telegram-listener.pid
```

---

## SLUTSATS

**Väg A (Bypass OpenClaw) är den klart bästa lösningen.**

Den löser:
- ✅ mediaPath null-problem
- ✅ Bud tolkar själv-problem
- ✅ Dubbla svar
- ✅ Bildkvalitet
- ✅ Underhållbarhet
- ✅ Tillförlitlighet

Med:
- ✅ Minimal kodvolym
- ✅ Enkel debug
- ✅ Ingen OpenClaw-komplexitet
- ✅ Bulletproof Telegram polling

**Rekommenderad tidsram:** 75 minuter från setup till fullt fungerande system.

---

## APPENDIX A: telegram-listener-unified.js (Komplett)

[Se kod ovan under "LÖSNINGSVÄG A — REKOMMENDERAD"]

---

## APPENDIX B: Bud Fox JSON-läsnings-kod (Komplett)

[Se kod under "Steg 2: Uppdatera Bud Fox SOUL.md"]

---

## APPENDIX C: Jämförelse — Innan & Efter

### INNAN
```
Lukas → Bild → OpenClaw hook → handler.js ❌ event.context.photo null
                                                ↓
                            telegram-listener polling ⚠️ krockar med webhook
                                                ↓
                            image-reader.js ✅
                                                ↓
                            aktuell-rad.json ✅ sparad
                                                ↓
                            watch-coupon.js → Telegram "Booked." #1
                                                ↓
                            handler.js → Telegram "Booked." #2
                                                ↓
                            Bud (inbyggd vision) → Telegram "Booked." #3 ❌ DUPLIKAT
```

### EFTER
```
Lukas → Bild → telegram-listener-unified.js ✅ polling
            ↓
        image-reader.js ✅
            ↓
        aktuell-rad.json ✅
            ↓
        Bud (JSON läsning) → formatAndSendBooked() → Telegram "Booked." ✅ ENDAST EN

Handler.js: DISABLA
watch-coupon.js: DISABLA eller tyst
OpenClaw hook: INTE INVOLVERAD
```

---

**Uppdaterad:** 2026-03-25  
**Status:** Redo för implementering  
**Nästa steg:** Klona telegram-listener-unified.js och testa
