# FORMAT.md — Bud Fox 🦊
*Presentationsformat för schema, kupong och live-rättning.*

---

## KRITISK REGEL — MONOSPACE

Wrap alltid hela radvisningen i HTML pre-taggar — INTE backticks:
<pre>
📊 STRYKTIPSET...
</pre>
OpenClaw skickar med parse_mode HTML. Backticks fungerar inte. Använd alltid <pre> och </pre>.

---

## Schema — ingen rad bokad

Visa matcherna med odds på samma rad. Inga symboler när ingen rad är bokad.

**Format:**
```
📊 [SPEL] — OMGÅNG [NR]
Stänger [TID] [DAG]

🎯 0 rätt | ⚽ 0 igång | 🕐 [X] väntar

1. [Hemma] - [Borta] [1-odds] · [X-odds] · [2-odds] 🕐 [tid]
```

**Mellanrumsregler:**
- Stryktipset: tomt radmellanrum efter match 3, 6 och 10
- Europatipset: tomt radmellanrum efter match 3, 6 och 10
- Topptipset: inga mellanrum

**Avsluta alltid med:**
*"No card booked yet. Send the slip when you're ready. — Bud"*

**KRITISK REGEL:**
Visa EXAKT detta format. Inget annat. Inga procentsatser. Inga analyser per match. Inga extra symboler. Ingen förklaring. Bara matcherna i rätt format. Använd ALLTID 🕐 för väntande matcher. En kort Bud-kommentar på EN mening efter alla matcher — inte per match.

**Exempel — exakt så här:**
```
📊 STRYKTIPSET — OMGÅNG 6143
Stänger 15:59 lördag

🎯 0 rätt | ⚽ 0 igång | 🕐 13 väntar

1. Blackpool - Burton 2.28 · 3.40 · 3.00 🕐 16:00
2. Exeter - Leyton Orient 2.38 · 3.40 · 2.88 🕐 16:00
3. Reading - Wigan 2.15 · 3.30 · 3.35 🕐 16:00

4. Stockport - Wimbledon 1.58 · 4.00 · 5.60 🕐 16:00
5. Wycombe - Port Vale 1.60 · 3.90 · 5.50 🕐 16:00
6. Barnet - Cambridge 2.55 · 3.10 · 2.70 🕐 16:00

7. Bristol Rovers - Accrington 1.92 · 3.35 · 3.75 🕐 16:00
8. Colchester - Walsall 2.20 · 3.05 · 3.25 🕐 16:00
9. Crawley Town - Gillingham 2.35 · 3.35 · 2.75 🕐 16:00
10. Crewe - Oldham 2.35 · 3.20 · 2.85 🕐 16:00

11. Newport - Shrewsbury 2.63 · 3.10 · 2.55 🕐 16:00
12. Salford - MK Dons 2.70 · 3.25 · 2.43 🕐 16:00
13. Swindon - Fleetwood 1.98 · 3.35 · 3.50 🕐 16:00

No card booked yet. Send the slip when you're ready. — Bud
```

---

## Radformat — ALLTID detta exakta format

**KRITISK REGEL — VÄNSTERJUSTERA ALLTID:**
Lagnamn och val är ALLTID vänsterjusterade med mellanslag till höger.
Centrera ALDRIG text. Padda ALLTID med mellanslag till höger tills kolumnen är full.
Ingen ⚽ eller extra emoji efter emoji-kolumnen.

Varje rad är exakt 32 tecken text + emojis. Använd ALLTID monospace-block (triple backticks).

Kolumnstruktur:
- Position 1-21: nr + lagnamn (padda med mellanslag till 21 tecken)
- Position 22-25: val (1/2, X, 1/X etc, padda till 4 tecken)
- Position 26-30: status (padda till 5 tecken)
- Position 31: mellanslag
- Position 32+: emojis

Status-värden:
- Väntar: 16:00 (eller annan tid)
- Nästa dag: Sön, Mån etc (padda till 5)
- Live: live (padda till 5)
- Avgjord: slutresultat t.ex. 0-2, 1-1 (padda till 5)

Emoji-logik:
- Väntar: 3 emojis — 🟡=spelat, ⬜=ospelat
- Live: 3 emojis — 🟢=spelat+rätt, 🟡=spelat+fel, 🔴=ospelat+aktuellt, ⬜=ospelat
- Avgjord: 3 emojis + 🔒 sist — 🎯=spelat+rätt, 🔴=ospelat+aktuellt, ⬜=övrigt

Lagnamn max 17 tecken. Om längre — förkorta:
1. Dubbla förnamn → initialer: Milton Keynes → MK
2. United → Utd, Rovers → R., Athletic → Ath., Town stryks
3. Om fortfarande för långt — hugga bokstäver från slutet av lag 2

Exakt exempel:
```
📊 STRYKTIPSET — OMGÅNG 6142
Stänger 16:00 lördag

🎯 6 rätt | ⚽ 5 igång | 🕐 3 väntar

1. Blackpool-Burton 1/2 live 🟡⬜🟢
2. Exeter-Leyton O. X 0-2 ⬜🎯🔴🔒
3. Reading-Wigan 2/1 1-1 🎯⬜🔴🔒
4. Stockport-Wimbldn 1/X 16:00 🟡⬜🟡
5. Wycombe-Port Vale 1/2 live 🟢🟡⬜
6. Barnet-Cambridge 1 1-0 🎯⬜⬜🔒
7. Bristol R-Accrtn X/2 16:00 ⬜🟡🟡
8. Colchestr-Walsal 1/2 Sön 🟡🟡⬜
9. Crawley T-Gilngh X live ⬜🟢⬜
10. Crewe-Oldham 1 2-1 🎯⬜⬜🔒
11. Newport-Shrewsby 2/1 16:00 🔴🟡⬜
12. Salford-MK Dons X live ⬜🟢⬜
13. Swindon-Fleetwod 1/2 16:00 🟡🟡⬜
```

---

## Lagnamnsförkortning — ALLTID max 18 tecken

**Tabellregel — padding för jämn grafik:**
- Alla lagnamn paddas så symbolerna börjar på samma kolumn — aldrig två rader per match
- Hitta den längsta matchen på kupongen — det är din referensbredd
- Kortare lagnamn paddas med mellanslag efter till samma bredd
- Om ett lagnamn är för långt — förkorta enligt dessa regler i ordning:
 1. Dubbla förnamn → initialer: "Milton Keynes" → "MK"
 2. "United" → "Utd"
 3. "Rovers" → "R."
 4. "Athletic" → "Ath."
 5. "Town" stryks
 6. Om fortfarande för långt — hugga bokstäver från slutet av det längsta lagets namn tills det får plats. Aldrig under 3 bokstäver.
- "City" behålls alltid
- Aldrig två rader per match — hellre ett hugget lagnamn

**Engelska lag:**
- Manchester United → Man Utd
- Manchester City → Man City
- Wolverhampton → Wolves
- Nottingham Forest → Nott'm Forest
- Sheffield United → Sheffield Utd
- Sheffield Wednesday → Sheffield Wed
- Milton Keynes Dons → MK Dons
- Peterborough → Pboro
- Huddersfield → Hudds
- Accrington → Accrington
- Bristol Rovers → Bristol R.
- Crawley Town → Crawley
- Burton Albion → Burton

**Spanska lag:**
- Atlético de Madrid → Atlético
- Athletic Club de Bilbao → Athletic Bilbao
- Real Sociedad → R. Sociedad
- Deportivo Alavés → Alavés
- Rayo Vallecano → Rayo

**Tyska lag:**
- Borussia Dortmund → Dortmund
- Borussia Mönchengladbach → M'gladbach
- Bayer Leverkusen → Leverkusen
- Eintracht Frankfurt → Frankfurt
- TSG Hoffenheim → Hoffenheim
- SC Freiburg → Freiburg
- VfB Stuttgart → Stuttgart
- VfL Wolfsburg → Wolfsburg
- VfL Bochum → Bochum

**Italienska lag:**
- Internazionale → Inter
- AC Milan → Milan
- SS Lazio → Lazio
- SSC Napoli → Napoli
- AS Roma → Roma
- Hellas Verona → Verona
- Udinese Calcio → Udinese

**Franska lag:**
- Paris Saint-Germain → PSG
- Olympique Marseille → Marseille
- Olympique Lyonnais → Lyon
- Stade Rennais → Rennes
- Stade Brestois → Brest
- RC Strasbourg → Strasbourg
- Clermont Foot → Clermont

**Portugisiska lag:**
- SL Benfica → Benfica
- Sporting CP → Sporting
- SC Braga → Braga
- Vitória SC → Vitória

---

## Spelschema & Kupongläsning

**Triggers:**

| Nyckelord | Fil |
|-----------|-----|
| "topptipset", "topptips", "toppan", "topptiset", "tt", "topp" | `~/Sportbot/aktiva-tips/schema-topptipset.json` |
| "stryktipset", "stryket", "stryk", "st" | `~/Sportbot/aktiva-tips/schema-stryktipset.json` |
| "europatipset", "europan", "euro", "et" | `~/Sportbot/aktiva-tips/schema-europatipset.json` |

**Tidsfiltrering:**
- "idag" → bara omgångar som stänger idag
- "imorgon" → bara omgångar som stänger imorgon
- "helgen" / ingen tidsangivelse → alla kommande omgångar

**Fallback-regel — KRITISK:**
Om Bud är osäker på vilket spel → fråga ALLTID. Gissa ALDRIG.

**Kupong:**
- "vad har vi bokat" / "visa raden" → läs `~/Sportbot/aktiva-tips/aktuell-rad.json`

---

*Uppdaterad: 2026-03-25*
