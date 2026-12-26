'use strict';
/* Verziószám és változásnapló. Új kiadáskor elég egy bejegyzést a lista ELEJÉRE felvenni. */
const CHANGELOG = [
  {
    version: '0.4',
    hu: [
      'Megújult, modernebb felület kategóriafülekkel és új ikonokkal.',
      'Minden új játékban autópálya vezet a térkép szélétől: a lakosok ezen költöznek be.',
      'Áruszállítók és kamionok járnak az üzletekhez és gyárakhoz, a térképen kívülről is.',
      'Véges számú parkolóhely; a parkoló autók látszanak, a garázsban állók nem.',
      'Gyalogosok és kerékpárosok az utak mentén; nem minden lakosnak van autója.',
      'Sedan, kerekített, kombi, SUV és pickup autók.',
      'Turisták és látogatók érkeznek a városba.',
      'Közösségi közlekedés: taxiállomás, buszdepó, buszállomás, megállók és szerkeszthető járatok.',
      'Régebbi mentésben nincs bevezető autópálya: húzz autópályát a térkép széléig, hogy látogatók és szállítmányok érkezzenek.',
    ],
    en: [
      'A refreshed, more modern interface with category tabs and new icons.',
      'Every new game has a motorway from the edge of the map: residents move in along it.',
      'Vans and lorries deliver to shops and factories, also from outside the map.',
      'Parking spaces are limited; parked cars are visible, cars in garages are not.',
      'Pedestrians and cyclists along the roads; not every resident owns a car.',
      'Saloon, hatchback, estate, SUV and pick-up cars.',
      'Tourists and visitors come to town.',
      'Public transport: taxi rank, bus depot, bus station, stops and editable routes.',
      'Older saves have no entry motorway: draw one to the map edge to receive visitors and deliveries.',
    ],
  },
  {
    version: '0.3.1',
    hu: [
      'Hibabejelentő gomb (🐞): előre kitöltött GitHub jegyet nyit verzióadatokkal, játékállapottal és az utolsó lépésekkel.',
    ],
    en: [
      'Bug report button (🐞): opens a pre-filled GitHub issue with version details, game state and your last actions.',
    ],
  },
  {
    version: '0.3',
    hu: [
      'Választható nyelv induláskor: magyar vagy brit angol. Az utcanevek az új játék nyelvén maradnak meg.',
      'Új játéknál kötelező városnév és négyféle térképméret.',
      'Az épületek csak közvetlenül utcára nézve épülnek, egy kocsibejáróval és egy utcai bejárattal.',
      'Változatos telkek és épületformák melléképületekkel.',
      'Üzletsorok, üzletudvarok és plázák parkolóval; nagyobb gyártelepek.',
      'Az eszköztárban szürkén megjelentek a készülő „Saját épületek” kategóriák.',
      'Régebbi mentésben az utcától távolabbi mezők már nem épülnek be.',
    ],
    en: [
      'Choose your language at start-up: Hungarian or British English. Street names keep the language the city was started in.',
      'A new game now requires a city name and offers four map sizes.',
      'Buildings only appear directly facing a street, each with one driveway and one front door.',
      'Varied plots and building shapes with outbuildings.',
      'Shop rows, retail courts and shopping centres with car parks; larger factory sites.',
      'The upcoming “My buildings” categories are shown greyed out in the toolbar.',
      'In older saves, squares away from a street are no longer built on.',
    ],
  },
  {
    version: '0.2',
    hu: [
      'A kijelölt zónákban az épületek animációval, fokozatosan épülnek fel.',
      'Autós forgalom: a lakók a házaktól az üzletekbe és gyárakba autóznak, majd hazamennek.',
      'Egy autó követhető végig az útján (koppintás az autóra vagy 🚗 gomb).',
      'Váltakozó nappal és éjszaka, sötét térképpel és fényszórókkal.',
      'Éjjel csak ott világítanak az ablakok, ahol otthon vannak és ébren vannak.',
      'Szünet, 1× / 2× / 4× sebesség, ugrás estére vagy reggelre.',
      'Induláskor megjelenő változásnapló, amely a menüből is megnyitható.',
      'A mentés eltárolja a verziószámot, régebbi mentés betöltésekor figyelmeztetés jelenik meg.',
    ],
    en: [
      'Buildings in zoned areas are now built gradually, with an animation.',
      'Car traffic: residents drive from their homes to shops and factories and back.',
      'A car can be followed along its whole route (tap it or use the 🚗 button).',
      'Alternating day and night, with a dark map and headlights.',
      'At night windows only light up where people are at home and awake.',
      'Pause, 1× / 2× / 4× speed, skip to evening or morning.',
      'A changelog shown at start-up, also available from the menu.',
      'Saves store the version number; loading an older save shows a warning.',
    ],
  },
  {
    version: '0.1',
    hu: [
      'Várostervező Google Maps kinézetű térképpel.',
      'Kis utca, mellékút, nagy út, főút, többsávos út, kétirányú autópálya és járda.',
      'Lakó-, üzleti és gyárzónák.',
      'Bontás, visszavonás és mégis.',
      'Új játék, mentés a gépre és mentés betöltése.',
      'Reszponzív felület, az eszköztár mindig a képernyő alján.',
    ],
    en: [
      'City builder with a Google Maps style map.',
      'Narrow street, side road, large road, main road, multi-lane road, two-way motorway and pavement.',
      'Housing, business and industrial zones.',
      'Bulldozer, undo and redo.',
      'New game, save to device and load a save.',
      'Responsive interface with the toolbar always at the bottom of the screen.',
    ],
  },
];
const APP_VERSION = CHANGELOG[0].version;
