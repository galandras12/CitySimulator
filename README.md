# CitySimulator

Böngészős (HTML5 Canvas) várostervező játék Google Maps-szerű térképpel.
Nincs build lépés és külső függőség.

**Androidra:** telepíthető, internet nélkül futó változat: [`App/CitySimulator.apk`](App/) (leírás: [App/README.md](App/README.md)).

## Funkciók

- **Utak:** kis utca, mellékút, nagy út, főút, többsávos út, kétirányú autópálya, járda
- **Zónák:** lakó, üzleti, gyár – csak utcára néző telkeken épül (egy kocsibejáró, egy bejárat)
- **Telkek:** változatos házformák, üzletsorok, üzletudvarok, plázák parkolóval, gyártelepek
- **Nyelv:** magyar vagy brit angol; az utcanevek nyelve az új játékkor rögzül
- **Térképméret:** kis, közepes, nagy, gigászi
- **Animált építkezés:** a kijelölt zónában a házak fokozatosan, daruval épülnek fel
- **Bevezető autópálya:** a lakosok a térkép széléről költöznek be; turisták és teherforgalom is erre érkezik
- **Parkolás:** véges számú hely, látható parkoló autók
- **Közművek:** erőművek, vízellátás, szemétszállítás, panaszbuborékok
- **Oktatás:** óvoda, általános és középiskola, egyetem, könyvtár; férőhelyek, iskolázottság, iskolába járó tanulók
- **Élő lakosság:** életkorok, születés, halál, kirepülő fiatalok, be- és elköltözés okokkal, korosztályok és népességgrafikon
- **Szociális intézmények:** bölcsőde, idősek klubja, idősotthon, családsegítő központ
- **Városvezetés:** városháza, 9 rendelet, kerületek saját adóval és helyi rendeletekkel, jegyárak
- **Villamos** (utakon futó pálya, megállók, kocsiszín) és **metró** (állomások, alagutak, felszín alatti nézet)
- **Repülőtér** (kis és nemzetközi) le- és felszálló gépekkel, **kikötő** (személy- és teherkikötő) a folyón közlekedő hajókkal
- **Domborzat:** sík, dombos vagy hegyvidéki térkép, tereprendezés, vízfelületek ásása és feltöltése
- **Extrém mód** (választható): árvíz, vihar, áramszünet, gátak és más védművek, küldetések csillagokkal
- **Összecsukható** adatkártya és eszköztár kis kijelzőkhöz
- **Íves utak**, **útátépítés** egy húzással, **buszsáv** és **kerékpárút**
- **Körforgalom** elsőbbségadással, **egyirányú utak**, **felüljárók** (út és vasút fölött), **autópálya-csomópont** rámpákkal
- **Forgalmi réteg** menetirányonkénti torlódással, **parkolási díj** és **komp** a kikötők között
- **Sport és szórakozás:** 22 hely a focipályától a strandon és a vidámparkon át az operáig, valódi vendégekkel, évszakfüggő nyitvatartással és rendezvényekkel
- **Posta és csomagszállítás:** postahivatal, csomagelosztó, csomagautomata, furgonos és kerékpáros futárok
- **Termelési láncok:** farm, erdészet, bánya, feldolgozó üzemek, raktár; természeti kincsek, import és kivitel
- **Sűrűségi zónák:** kertvárosi, normál, sűrű
- **Utcanevek:** több száz magyar és angol név, minden utca egyedi
- **Hidak, vasút és saját épületek** (cégek, látványosságok)
- **Célok, mérföldkövek, oktató mód és hang**
- **Térhatású grafika** éjszakai fényekkel; választható minőség (automatikus, magas, takarékos)
- **Városfejlődés:** 3 épületszint, elégedettség, térképrétegek, épület adatlap
- **Gazdaság** (költségek, adók, hitel, kereslet) és **kreatív mód**
- **Évszakok és időjárás**, hó, jég, útkarbantartás, balesetek
- **Előnézet és megerősítés** lerakás előtt
- **Vészhelyzeti szolgálatok:** mentő és mentőhelikopter, rendőrség, tűzoltóság, halottszállítás
- **Parkolók, parkolóházak, mélygarázs; közlekedési lámpák**
- **Gyalogosok, kerékpárosok, taxi és busz** (depó, állomás, megállók, szerkeszthető járatok)
- **Autós forgalom:** a lakók a házaktól az üzletekig és gyárakig autóznak, kikerülik a dugót és a rossz állapotú utakat; egy autó végig követhető
- **Nappal és éjszaka** (egy nap 4 perc), éjjel csak az otthon lévő, ébren lévő lakók ablaka világít
- Szünet, 2× / 4× sebesség, ugrás estére vagy reggelre
- **Bontás**, visszavonás / mégis, nagyítás, mozgatás (egér, érintés, billentyűzet)
- **Menü (jobb felül):** új játék, mentés fájlba, mentés betöltése, súgó
- Automatikus mentés a böngészőben (`localStorage`), és 12 **mentési hely** (`IndexedDB`)
- Változásnapló felugró ablakban (verziónként egyszer); a mentés tárolja a verziószámot
- **Hibabejelentés** (🐞): előre kitöltött GitHub Issue verzióadatokkal, játékállapottal és az utolsó lépésekkel
- Reszponzív HUD, az eszköztár mindig a képernyő alján

## Futtatás helyben

Nyisd meg az `index.html` fájlt, vagy: `python3 -m http.server` → <http://localhost:8000>

## Tesztek

`npm install --no-save playwright && npx playwright install chromium`, majd `node tests/run.js`. A GitHub Actions minden `main`-re küldött módosításnál lefuttatja őket.

## Közzététel GitHub Pages-en

Repository → **Settings → Pages → Build and deployment → Deploy from a branch**,
majd válaszd ki a játékot tartalmazó ágat és a `/ (root)` mappát.
