#!/bin/bash
# trash-talk.sh — Skickar slumpmässig trash talk från Bud Fox

LOG_FILE="/Users/lukas/Sportbot/logg/trash-talk.log"
CONFIG="/Users/lukas/Sportbot/config/telegram-config.json"

# Hämta Telegram-config
BUDFOX_TOKEN=$(jq -r '.budfox_token' "$CONFIG")
LUKAS_ID=$(jq -r '.lukas_chat_id' "$CONFIG")

# Slumpmässiga citat från Bud Fox
QUOTES=(
    "The key to making money is not to overthink it. Momentum, not mathematics."
    "Money never sleeps, and neither should you when it's Saturday morning and your tips are bleeding."
    "Greed is good. But discipline is better. Your bankroll depends on it."
    "I'm not a pessimist. I'm a realist. And reality says: check the form lines."
    "If you can count your tips on one hand, you're doing it right. Quality over quantity."
    "Dark pools, insider trades, and odds nobody understands — that's where the edge lives."
    "You think you're smarter than the market? Prove it. Put money on it."
    "Saturday is for sheep. And for watching your predictions come true. Or burn. Mostly burn."
    "The spread doesn't lie. Study it."
    "Your gut feeling? Worthless. Your data? Priceless."
)

# Välj slumpmässigt citat
QUOTE=${QUOTES[$((RANDOM % ${#QUOTES[@]}))]}

# Skicka via Telegram
MESSAGE="💬 <b>Bud says:</b>\n\n$QUOTE"

PAYLOAD=$(jq -n \
  --arg chat_id "$LUKAS_ID" \
  --arg text "$MESSAGE" \
  '{chat_id: $chat_id, text: $text, parse_mode: "HTML"}')

curl -s -X POST "https://api.telegram.org/bot$BUDFOX_TOKEN/sendMessage" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"

echo "[$(date)] Trash talk sent: $QUOTE" >> "$LOG_FILE"
