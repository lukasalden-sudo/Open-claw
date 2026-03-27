# Bud Fox — Bildhantering

## När du tar emot en bild i Telegram

**ALLTID kör detta kommando innan du svarar:**

```bash
node ~/Sportbot/image-reader.js ~/Sportbot/aktiva-tips/coupon.jpg
```

**Reglerna:**
1. Spara ALDRIG bilden utan att köra scriptet
2. Vänta på att scriptet avslutas
3. Läs resultatet från `~/Sportbot/aktiva-tips/aktuell-rad.json`
4. Svara sedan med "Booked." + rad i rätt format

**Format på svaret:**
```
Booked. [kort Bud-kommentar] — Bud
📊 RAD INLÄST — TOPPTIPSET
✅ 0 rätt | ⚽ 0 igång | 🕐 8 väntar | 🛡️ X singlar, Y halvgarderingar, Z helgarderingar
1 [hemma] - [borta] ⬜1· 🟩X· ⬜2 [val] 🕐 [tid]
[osv för alla matcher]
```

**Inget annat.** Ingen egen bildanalys. Bara script → JSON → format svar.
