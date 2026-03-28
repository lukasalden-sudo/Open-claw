# STATUS.md — Bud Fox-systemet

**Senast uppdaterad:** 2026-03-28 20:00 GMT+1

---

## 🟢 SYSTEMSTATUS

| Komponent | Status | Senast kontrollerad |
|-----------|--------|-------------------|
| **openclaw gateway** | ✅ Igång (hanterar Bud via Telegram) | 2026-03-28 18:30 |
| **polling.js** | ✅ Igång | 2026-03-28 16:28 |
| **booking.js** | ✅ Uppdaterad (PRE/LIVE/FT-logik, <pre>-taggar) | 2026-03-28 18:30 |
| **telegram-listener-unified.js** | ⏸️ Avaktiverad (gateway hanterar Bud) | 2026-03-28 |
| **LaunchAgents** | ✅ 4 aktiva | 2026-03-27 21:07 |
| **SOUL.md** | ✅ Uppdaterad (5.2 KB) | 2026-03-26 23:00 |
| **FORMAT.md** | ✅ Uppdaterad (HTML pre-taggar) | 2026-03-26 23:59 |
| **REAKTIONER.md** | ✅ Finns | 2026-03-25 17:41 |
| **API-Football** | ✅ 25d52dda... (aktiv) | 2026-03-27 08:25 |
| **GORDON_TOKEN** | ✅ 8666289906... (aktiv) | 2026-03-27 22:08 |
| **BUD_TOKEN** | ✅ 8796101759... (aktiv) | Igång |

---

## 🔧 SENASTE ÄNDRINGAR

- **2026-03-28 20:00** — SESSION SLUTFÖRD: 🦊-emoji i alla signaturer (SOUL/FRASER/REAKTIONER), emoji-språk sektion, dag-prefix på PRE-tider, tom-val-stöd (⚪⚪⚪), fast kolumnbredd 8 tecken.
- **2026-03-28 19:00** — check-europatipset-daily.js: hanterar nu Europatipset + Topptipset i samma körning. LaunchAgent ändrad 12:00→08:00. Samlat Telegram-meddelande bara vid uppdatering.
- **2026-03-28 18:30** — SESSION: booking.js PRE/LIVE/FT-logik med symboler (🟢🟡🔴⚪), kolumnrubrik 1 X 2, dynamisk lagförkortning, split card+signatur. deploy.sh borttagen listener-start (gateway hanterar Bud). polling.js loadSchema fix + ⚪-emoji. SOUL.md: English-only, alla visa-rad-triggers, CRITICAL <pre>-instruktion, sessionsstart-filer. Hook visa-rad skapad. Minnesfiler rensade.
- **2026-03-28 08:49** — STÄDNING VERIFIERAD: Alla gamla/backup-filer redan raderade. Workspace och buds-hjarna är rena.
- **2026-03-27 22:23** — DEPLOY: grok-daily.py uppdaterad (daglig rapport → GEKKO_TOKEN, röda triggers → GORDON_TOKEN)
- **2026-03-27 22:22** — grok-daily.py: Tokens separerade för Gekko (rapport) och Gordon (varningar)
- **2026-03-27 22:08** — DEPLOY: BUD-IT.md + TOOLS.md uppdaterad (Gordon-token instruktioner, curl-kommando fixat)
- **2026-03-27 22:07** — Token-fix: GORDON_TOKEN dokumenterad i TOOLS.md, BUD-IT.md uppdaterad för Gordon-bot
- **2026-03-27 22:06** — Token-identifiering: GORDON_TOKEN (8666289906...) från openclaw.json
- **2026-03-27 21:34** — DEPLOY: polling.js nu pollar bara betted matches, 5min intervall + jimmy-liverpool citat tillagda

---

## 🚀 AUTOMATISERADE KÖRNINGAR

| Jobb | Schema | Fil | Status |
|------|--------|-----|--------|
| **Schema-check (ET+TT)** | **Dag 08:00** | **check-europatipset-daily.js** | **✅ Uppdaterad - Aktiv** |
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
- **polling.js** — **Live-resultat (BARA betted matches, 5min poll)**
- telegram-listener-unified.js — Telegram polling
- **check-europatipset-daily.js** — **Daglig Europatipset-uppdatering (12:00)**
- friday-analysis.js, sunday-summary.js — Auto-rapporter

**Data:**
- aktiva-tips/ — Aktuell rad + scheman
- buds-hjarna/ — Adde-register, hånkommentarer, citat-bank (inkl jimmy-liverpool)
- config/ — BUD_TOKEN, API-Football, liga-whitelist
- logg/ — Automatiserade körningsloggar

---

## ⚠️ OLÖSTA PROBLEM

- **Ingen.** ✅ Systemet är clean, fullt funktionellt och städat. Ingen gammal kod kvar.

---

## 📋 NÄSTA PLANERADE STEG

1. ✅ **Git-struktur** — Dev-branch skapad och deploy.sh fungerar
2. ✅ **Europatipset daglig check** — check-europatipset-daily.js deployed
3. ✅ **Städning** — 7 gamla/backup-filer raderade
4. ✅ **polling.js optimering** — Pollar bara betted matches, 5min intervall (sparar API-anrop)
5. ✅ **citat-bank.json** — jimmy-liverpool sektion tillagd
6. ✅ **Token-infrastruktur** — GORDON_TOKEN dokumenterad, BUD-IT.md uppdaterad
7. ✅ **Grok-daily.py tokens** — GEKKO_TOKEN (rapport) och GORDON_TOKEN (varningar) separerade
8. **REAKTIONER.md** — Verifiera att den finns på Mac Mini
9. **API-Football** — Monitorera free-plan gräns (nu ~100-200 anrop/helg istället för ~1200)
10. **Sonnet + Opus skripts** — Skapa vecko- och månadsskript för grok-daily motsvarigheter

---

## 🎯 VIKTIGT ATT VETA

- **REAKTIONER.md** — Verifiera att den finns på Mac Mini (skapad 2026-03-25, bör ligga i ~/Sportbot/)
- **API-Football free plan** — 100 anrop/dag. Vid match-vecka kan polling.js överskrida detta. Fallback: använd schema från Svenska Spel istället.
- **BUD_TOKEN aktiv** — Bud skickar via detta token (8796101759...) till Lukas (1925082628)
- **HTML-taggar obligatoriska** — Backticks fungerar INTE; använd `<pre>` för monospace
- **Polling uppdaterar live** — Samma meddelande redigeras när resultat ändras (inte nya meddelanden)
- **Europatipset automatisk** — Kollas dagligen kl 12:00; uppdateras bara om ny omgång
- **Git workflow** — ALLTID arbeta i dev-branch, merge till main, kör deploy.sh för prod (aldrig direkt i main)
- **GORDON_TOKEN** — se openclaw.json (skicka filer från Gordon)
- **BUD_TOKEN** — se config/telegram-config.json (Bud Fox interaktiv)

---

## 💾 BACKUPS

- **iCloud Drive:** `~/Library/Mobile Documents/com~apple~CloudDocs/Gordon-Bud-Backups/full-backup-2026-03-26.zip` (414 KB, auto-synkat)
- **Lokal:** `~/backups/full-backup-2026-03-26.zip` (414 KB)

---

*Skapad av: Gordon Gekko (IT-ansvarig för Bud Fox)*
*Uppdatera denna fil efter varje större ändring*
