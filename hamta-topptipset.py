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

# Bygg schema
omgangar = []
for draw in draws:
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
    "antal_omgangar": antal,
    "omgangar": omgangar
}

os.makedirs(os.path.dirname(TOPP_PATH), exist_ok=True)
with open(TOPP_PATH, "w", encoding="utf-8") as f:
    json.dump(schema, f, ensure_ascii=False, indent=2)
print(f"Sparat: {TOPP_PATH}")

# Skicka ett meddelande per omgang
# Forst ett sammandrag
intro = f"TOPPTIPSET - {datetime.now().strftime('%Y-%m-%d')}\n"
intro += f"Det finns {antal} omgang(ar) idag\n"
skicka_telegram(BUD_TOKEN, BUD_CHAT_ID, intro)

# Sedan ett meddelande per omgang
for idx, omg in enumerate(omgangar, 1):
    msg = f"OMGANG {idx} - {omg['beskrivning']}\n"
    msg += f"Spelstopp: {omg['spelstopp'][:10]} kl {omg['spelstopp'][11:16]}\n"
    msg += "=" * 35 + "\n"
    for m in omg["matcher"]:
        msg += f"\n{m['match_nummer']}. {m['hemma']} - {m['borta']}\n"
        msg += f"   {m['liga']} | kl {m['starttid'][11:16]}\n"
        msg += f"   Odds: 1={m['odds']['one']} X={m['odds']['x']} 2={m['odds']['two']}\n"
        msg += f"   Streck: {m['streckning']['one']}/{m['streckning']['x']}/{m['streckning']['two']}%\n"

    if skicka_telegram(BUD_TOKEN, BUD_CHAT_ID, msg):
        print(f"Omgang {idx} skickad till Bud!")
    else:
        print(f"FEL: Omgang {idx} misslyckades")
