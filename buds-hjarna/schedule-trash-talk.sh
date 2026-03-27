#!/bin/bash
# schedule-trash-talk.sh — Mondagsmeta-jobb som schemalägger två slumpmässiga trash talks denna vecka

LOG_FILE="/Users/lukas/Sportbot/logg/trash-talk-scheduler.log"
SCRIPT="/Users/lukas/Sportbot/buds-hjarna/trash-talk.sh"

echo "[$(date)] Schedule-trash-talk starting..." >> "$LOG_FILE"

# Slumpmässiga dagar: tisdag (2), onsdag (3), torsdag (4)
DAYS=(2 3 4)
SELECTED_DAYS=(${DAYS[$((RANDOM % 3))]} ${DAYS[$((RANDOM % 3))]})

# Slumpmässiga tider: 17:00 till 23:30
HOURS=(17 18 19 20 21 22 23)
HOUR1=${HOURS[$((RANDOM % 7))]}
HOUR2=${HOURS[$((RANDOM % 7))]}

MINUTE1=$((RANDOM % 60))
MINUTE2=$((RANDOM % 60))

# Formatera tiden för `at`-kommandot
DAY1=${SELECTED_DAYS[0]}
DAY2=${SELECTED_DAYS[1]}
TIME1=$(printf "%02d:%02d" $HOUR1 $MINUTE1)
TIME2=$(printf "%02d:%02d" $HOUR2 $MINUTE2)

echo "[$(date)] Scheduling trash talk 1: Day $DAY1 at $TIME1" >> "$LOG_FILE"
echo "[$(date)] Scheduling trash talk 2: Day $DAY2 at $TIME2" >> "$LOG_FILE"

# Använd `at` för att schemalägga jobben
echo "$SCRIPT" | at "$(date -v+${DAY1}d '+%A') $TIME1" 2>&1 >> "$LOG_FILE"
echo "$SCRIPT" | at "$(date -v+${DAY2}d '+%A') $TIME2" 2>&1 >> "$LOG_FILE"

echo "[$(date)] Scheduling complete" >> "$LOG_FILE"
