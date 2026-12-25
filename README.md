# CitySimulator

Böngészős (HTML5 Canvas) várostervező játék Google Maps-szerű térképpel.
Nincs build lépés és külső függőség.

## Funkciók

- **Utak:** kis utca, mellékút, nagy út, főút, többsávos út, kétirányú autópálya, járda
- **Zónák:** lakó, üzleti, gyár – az épületek út közelében (2 mezőn belül) nőnek ki
- **Bontás**, visszavonás / mégis, nagyítás, mozgatás (egér, érintés, billentyűzet)
- **Menü (jobb felül):** új játék, mentés fájlba, mentés betöltése, súgó
- Automatikus mentés a böngészőben (`localStorage`)
- Reszponzív HUD, az eszköztár mindig a képernyő alján

## Futtatás helyben

Nyisd meg az `index.html` fájlt, vagy: `python3 -m http.server` → <http://localhost:8000>

## Közzététel GitHub Pages-en

Repository → **Settings → Pages → Build and deployment → Deploy from a branch**,
majd válaszd ki a játékot tartalmazó ágat és a `/ (root)` mappát.
