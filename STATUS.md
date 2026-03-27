# STATUS.md — Bud Fox-systemet

**Senast uppdaterad:** 2026-03-27 20:49 GMT+1

---

## 🟢 SYSTEMSTATUS

| Komponent | Status | Senast kontrollerad |
|-----------|--------|-------------------|
| **telegram-listener-unified.js** | ✅ Igång (PID 40787) | 2026-03-26 14:12 |
| **polling.js** | ✅ Igång (PID 43246) | 2026-03-27 08:25 |
| **booking.js** | ✅ Fungerar (importerad av listener) | 2026-03-26 20:50 |
| **LaunchAgents** | ✅ 3 aktiva | 2026-03-26 22:39 |
| **SOUL.md** | ✅ Uppdaterad (5.2 KB) | 2026-03-26 23:00 |
| **FORMAT.md** | ✅ Uppdaterad (HTML pre-taggar) | 2026-03-26 23:59 |
| **REAKTIONER.md** | ✅ Finns | 2026-03-25 17:41 |
| **API-Football** | ✅ 25d52dda... (aktiv) | 2026-03-27 08:25 |
| **BUD_TOKEN** | ✅ 8796101759... (aktiv) | Igång |

---

## 🔧 SENASTE ÄNDRINGAR

- **2026-03-27 20:50** — polling.js fixad för Europatipset (läser schema-europatipset.json, editerar live)
- **2026-03-26 23:59** — FORMAT.md uppdaterad (HTML `<pre>`-taggar istället för backticks)
- **2026-03-26 23:00** — SOUL.md uppdaterad (radbokning-sektion tillagd)
- **2026-03-26 14:13** — node_modules raderad (52 MB sparad)
- **2026-03-26 14:12** — telegram-listener-unified.js startat (PID 40787)

---

## 🚀 AUTOMATISERADE KÖRNINGAR

| Jobb | Schema | Fil | Status |
|------|--------|-----|--------|
| Trash-talk | Må 00:01 | schedule-trash-talk.js | ✅ Aktiv |
| Fredagsanalys | Fr 20:00 | friday-analysis.js | ✅ Aktiv |
| Söndagssummering | Sö 21:00 | sunday-summary.js | ✅ Aktiv |

---

## 📊 SYSTEMKONFIGURATION

**Mapp:** ~/Sportbot (500 KB, rensad från node_modules)

**Huvudfiler:**
- SOUL.md — Buds hjärna + radbokning
- FORMAT.md — Presentationsformat (HTML monospace)
- REAKTIONER.md — Mål, vinst, förlust, halvtid
- SYNDIKATET.md — Adde/Jimmy/Lukas gruppdynamik
- FRASER.md — Fredagsmall + betting-slang

**Automation:**
- booking.js — Radbokning match-för-match
- polling.js — Live-resultat (Europatipset aktiv)
- telegram-listener-unified.js — Telegram polling
- friday-analysis.js, sunday-summary.js — Auto-rapporter

**Data:**
- aktiva-tips/ — Aktuell rad + scheman
- buds-hjarna/ — Adde-register, hånkommentarer, citat-bank
- config/ — BUD_TOKEN, API-Football, liga-whitelist
- logg/ — Automatiserade körningsloggar

---

## ⚠️ OLÖSTA PROBLEM

- **Ingen känd.** ✅ Systemen fungerar.

---

## 📋 NÄSTA PLANERADE STEG

1. **Git-struktur** — Sätt upp dev-branch i ~/Sportbot (en gång)
2. **deploy.sh** — Skapa deploy-script för rollout main→prod
3. **REAKTIONER.md** — Verifiera att den finns på Mac Mini
4. **API-Football** — Monitorera free-plan gräns (100 anrop/dag under matcher)
5. **Städlista** — Vänta på godkännande att radera:
   - ~/.openclaw/workspace/BUD-*.md (3 filer)
   - ~/Sportbot/buds-hjarna/{SOUL,FORMAT}.md (backups)
   - ~/Sportbot/{INSTRUKTIONER-BILD,analyser/bildtolkning}.md

---

## 🎯 VIKTIGT ATT VETA

- **REAKTIONER.md** — Verifiera att den finns på Mac Mini (skapad 2026-03-25, bör ligga i ~/Sportbot/)
- **API-Football free plan** — 100 anrop/dag. Vid match-vecka kan polling.js överskrida detta. Fallback: använd schema från Svenska Spel istället.
- **BUD_TOKEN aktiv** — Bud skickar via detta token (8796101759...) till Lukas (1925082628)
- **HTML-taggar obligatoriska** — Backticks fungerar INTE; använd `<pre>` för monospace
- **Polling uppdaterar live** — Samma meddelande redigeras när resultat ändras (inte nya meddelanden)

---

## 💾 BACKUPS

- **iCloud Drive:** `~/Library/Mobile Documents/com~apple~CloudDocs/Gordon-Bud-Backups/full-backup-2026-03-26.zip` (414 KB, auto-synkat)
- **Lokal:** `~/backups/full-backup-2026-03-26.zip` (414 KB)

---

*Skapad av: Gordon Gekko (IT-ansvarig för Bud Fox)*
*Uppdatera denna fil efter varje större ändring*
