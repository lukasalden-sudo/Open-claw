#!/bin/bash
set -e

DIR="/Users/lukas/Sportbot"
cd "$DIR"

echo "🚀 Bud Fox Deployment"
echo "===================="
echo ""

echo "⏹️  Stoppar gamla processer..."
pkill -f "$DIR/polling.js" 2>/dev/null || true
sleep 2

source ~/.zshrc 2>/dev/null || true

NODE_VERSION=$(node --version)
echo "✅ Node.js $NODE_VERSION"

echo "✅ Validerar kritiska filer..."
for file in SOUL.md FORMAT.md booking.js polling.js; do
    if [ ! -f "$DIR/$file" ]; then
        echo "❌ Missing: $file"
        exit 1
    fi
done

echo "✅ Validerar JSON..."
python3 -m json.tool "$DIR/config/telegram-config.json" > /dev/null || { echo "❌ telegram-config.json error"; exit 1; }
python3 -m json.tool "$DIR/buds-hjarna/adde-register.json" > /dev/null || { echo "❌ adde-register.json error"; exit 1; }

echo "🚀 Startar polling.js..."
node "$DIR/polling.js" > "$DIR/logg/polling.log" 2>&1 &
POLLING_PID=$!
sleep 2
ps -p $POLLING_PID > /dev/null && echo "✅ polling.js igång (PID $POLLING_PID)" || { echo "❌ polling.js failed"; cat "$DIR/logg/polling.log"; exit 1; }

echo ""
echo "✅ DEPLOYMENT COMPLETE"
echo "Loggar: $DIR/logg/"
