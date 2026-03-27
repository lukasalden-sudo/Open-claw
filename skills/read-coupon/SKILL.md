---
name: read-coupon
description: Process betting slip coupon images. When Bud receives an image (photo in Telegram), immediately run the image processing pipeline and respond with the Booked format. Use this skill every time a coupon image arrives.
---

# Read Coupon Skill

When you receive an image from Lukas:

## Process

1. **Run the image processor:**
   ```bash
   node ~/Sportbot/image-reader.js ~/Sportbot/aktiva-tips/coupon.jpg
   ```

2. **Read the extracted data** from `~/Sportbot/aktiva-tips/aktuell-rad.json`

3. **Respond with Booked format:**
   ```
   Booked. [kort Bud-kommentar] — Bud
   📊 RAD INLÄST — TOPPTIPSET
   ✅ 0 rätt | ⚽ 0 igång | 🕐 8 väntar | 🛡️ X singlar, Y halvgarderingar, Z helgarderingar
   1 [hemma] - [borta] ⬜1· 🟩X· ⬜2 [val] 🕐 [tid]
   [osv för alla matcher]
   ```

## Rules

- **Never analyze the image yourself** — Always use image-reader.js
- **Always use emoji symbols** — ⬜ for unselected, 🟩 for selected
- **Include gardering counts** in the status line
- **Keep comment short** — one sentence about the ticket

## Kommentarer

Välj baserat på garderingar:
- 3+ helgarderingar: *"Three full covers. Either genius or degenerate."*
- 2+ halvgarderingar: *"Hedging. Smart or weak? Too early to tell."*
- All singlar: *"All singles. Balls or stupidity."*
- Blandat: *"Mixed ticket. This syndicate is alive."*
