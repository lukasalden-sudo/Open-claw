import requests
import json
from datetime import datetime
import os

BUD_TOKEN = "8796101759:AAHjSVhuBlnNC0XAyefFKrD8HmUvV_eZEOQ"
BUD_CHAT_ID = "1925082628"

STRYK_PATH = os.path.expanduser("~/Sportbot/aktiva-tips/schema-stryktipset.json")
EURO_PATH = os.path.expanduser("~/Sportbot/aktiva-tips/schema-europatipset.json")

def hamta_draw(produkt):
    url = f"https://api.spela.svenskaspel.se/draw/1/{produkt}/draws"
    resp = requests.get(url).json()
    if not resp.get("draws"):
        return None
    draw = resp["draws"][0]
    return draw if draw["drawState"] == "Open" else None

def bygg_matcher(draw):
    matcher = []
    for e in draw["drawEvents"]:
        m = e["match"]
        f = e["svenskaFolket"]
        ttt = e.get("tioTidningarsTips")
        matcher.append({
            "fixture_id": m["matchId"],
            "match_nummer": e["eventNumber"],
            "hemma": m["participants"][0]["name"],
            "borta": m["participants"][1]["name"],
            "liga": m["league"]["name"],
            "starttid": m["matchStart"],
            "odds": {"one": e["odds"]["one"], "x": e["odds"]["x"], "two": e["odds"]["two"]},
            "startodds": {"one": e["startOdds"]["one"], "x": e["startOdds"]["x"], "two": e["startOdds"]["two"]},
            "streckning": {"one": f["one"], "x": f["x"], "two": f["two"]},
            "tio_tidningar": {
                "one": ttt["one"] if ttt else None,
                "x": ttt["x"] if ttt else None,
                "two": ttt["two"] if ttt else None
            },
            "val": None,
            "gardering": []
        })
    return matcher

def bygg_schema(draw, produkt, matcher):
    return {
        "produkt": produkt,
        "omgang": draw["regCloseDescription"],
        "spelstopp": draw["regCloseTime"],
        "omsattning": draw["currentNetSale"],
        "jackpot": draw.get("fund"),
        "hamtad": datetime.now().isoformat(),
        "matcher": matcher
    }

def bygg_msg(schema):
    jackpot = schema["jackpot"] if schema["jackpot"] else "Ingen jackpot"
    msg = f"{schema['produkt'].upper()} - {schema['omgang']}\n"
    msg += f"Spelstopp: {schema['spelstopp'][:10]} kl {schema['spelstopp'][11:16]}\n"
    msg += f"Omsattning: {schema['omsattning']} kr\n"
    msg += f"Jackpot: {jackpot}\n"
    msg += "=" * 40 + "\n"
    for m in schema["matcher"]:
        ttt = m["tio_tidningar"]
        tips = f"1:{ttt['one']} X:{ttt['x']} 2:{ttt['two']}" if ttt and ttt["one"] is not None else "ej tillg"
        msg += f"\n{m['match_nummer']}. {m['hemma']} - {m['borta']}\n"
        msg += f"   {m['liga']} | kl {m['starttid'][11:16]}\n"
        msg += f"   Odds:  1={m['odds']['one']} X={m['odds']['x']} 2={m['odds']['two']}\n"
        msg += f"   Start: 1={m['startodds']['one']} X={m['startodds']['x']} 2={m['startodds']['two']}\n"
        msg += f"   Streck:{m['streckning']['one']}/{m['streckning']['x']}/{m['streckning']['two']}%\n"
        msg += f"   10-t:  {tips}\n"
    return msg

def spara_json(path, schema):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(schema, f, ensure_ascii=False, indent=2)

def skicka_telegram(token, chat_id, msg):
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    r = requests.post(url, json={"chat_id": chat_id, "text": msg})
    return r.status_code == 200

print("Hamtar Stryktipset...")
draw = hamta_draw("stryktipset")
if draw:
    matcher = bygg_matcher(draw)
    schema = bygg_schema(draw, "stryktipset", matcher)
    spara_json(STRYK_PATH, schema)
    print(f"Stryktipset sparat: {STRYK_PATH}")
    if skicka_telegram(BUD_TOKEN, BUD_CHAT_ID, bygg_msg(schema)):
        print("Stryktipset skickat till Bud!")
    else:
        print("FEL: Telegram stryktipset misslyckades")
else:
    print("Ingen oppen Stryktipset-omgang")

print("Hamtar Europatipset...")
draw = hamta_draw("europatipset")
if draw:
    matcher = bygg_matcher(draw)
    schema = bygg_schema(draw, "europatipset", matcher)
    spara_json(EURO_PATH, schema)
    print(f"Europatipset sparat: {EURO_PATH}")
    if skicka_telegram(BUD_TOKEN, BUD_CHAT_ID, bygg_msg(schema)):
        print("Europatipset skickat till Bud!")
    else:
        print("FEL: Telegram europatipset misslyckades")
else:
    print("Ingen oppen Europatipset-omgang")
