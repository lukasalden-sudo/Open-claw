import requests
import json
from datetime import datetime
import os

# ================================
# CONFIG
# ================================
BUD_TOKEN = "8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ"
BUD_CHAT_ID = "1925082628"
TOPP_PATH = os.path.expanduser("~/Sportbot/aktiva-tips/schema-topptipset.json")
URL = "https://api.spela.svenskaspel.se/draw/1/topptipsetfamily/draws"

def hamta_topptipset():
    resp = requests.get(URL).json()
    if not resp.get("draws"):
        return []
    return [d for d in resp["draws"] if d["drawState"] == "Open"]

def bygg_matcher(draw):
    matcher = []
    for e in draw["drawEvents"]:
        m = e["match"]
        f = e.get("svenskaFolket", {})
        odds = e.get("odds") or {}
        matcher.append({
            "fixture_id": m["matchId"],
            "match_nummer": e["eventNumber"],
            "hemma": m["participants"][0]["name"],
            "borta": m["participants"][1]["name"],
            "liga": m["league"]["name"],
            "starttid": m["matchStart"],
            "odds": {"one": odds.get("one"), "x": odds.get("x"), "two": odds.get("two")},
            "streckning": {"one": f.get("one"), "x": f.get("x"), "two": f.get("two")},
            "val": None,
            "gardering": []
        })
    return matcher

def skicka_telegram(token, chat_id, msg):
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    r = requests.post(url, json={"chat_id": chat_id, "text": msg})
    if r.status_code != 200:
        print(f"Telegram-fel: {r.text}")
    return r.status_code == 200

# ================================
# KOR
# ================================
print("Hamtar Topptipset...")
draws = hamta_topptipset()

if not draws:
    print("Inga oppna Topptipset-omgangar hittades")
    exit()

antal = len(draws)
print(f"Hittade {antal} omgang(ar)")

# Filtrera: bara omgångar som fortfarande är öppna (stänger efter nu)
now = datetime.now()
today = now.strftime("%Y-%m-%d")
today_draws = [d for d in draws
               if d["regCloseTime"][:10] == today
               and datetime.fromisoformat(d["regCloseTime"].replace("+02:00","").replace("+01:00","")) > now]
print(f"Öppna idag ({today}): {len(today_draws)} av {len(draws)} omgångar")

# Bygg schema (bara dagens)
omgangar = []
for draw in today_draws:
    matcher = bygg_matcher(draw)
    omgangar.append({
        "omgang_nr": str(draw["drawNumber"]),
        "beskrivning": draw["regCloseDescription"],
        "spelstopp": draw["regCloseTime"],
        "matcher": matcher
    })

schema = {
    "produkt": "topptipset",
    "hamtad": datetime.now().isoformat(),
    "antal_omgangar": len(omgangar),
    "omgangar": omgangar
}

os.makedirs(os.path.dirname(TOPP_PATH), exist_ok=True)
with open(TOPP_PATH, "w", encoding="utf-8") as f:
    json.dump(schema, f, ensure_ascii=False, indent=2)
print(f"Sparat: {TOPP_PATH}")

# Tyst hämtning — ingen Telegram-notis
# Visa TT på beställning via "tt idag" / "tt imorgon"
print(f"Klart — {antal} omgångar hämtade (ingen Telegram-notis)")
