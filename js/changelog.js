'use strict';
/* Verziószám és változásnapló. Új kiadáskor elég egy bejegyzést a lista ELEJÉRE felvenni. */
const CHANGELOG = [
  {
    version: '0.2',
    changes: [
      'A kijelölt zónákban az épületek animációval, fokozatosan épülnek fel.',
      'Autós forgalom: a lakók a házaktól az üzletekbe és gyárakba autóznak, majd hazamennek.',
      'Egy autó követhető végig az útján (koppintás az autóra vagy 🚗 gomb).',
      'Váltakozó nappal és éjszaka, sötét térképpel és fényszórókkal.',
      'Éjjel csak ott világítanak az ablakok, ahol otthon vannak és ébren vannak.',
      'Szünet, 1× / 2× / 4× sebesség, ugrás estére vagy reggelre.',
      'Induláskor megjelenő változásnapló, amely a menüből is megnyitható.',
      'A mentés eltárolja a verziószámot, régebbi mentés betöltésekor figyelmeztetés jelenik meg.',
    ],
  },
  {
    version: '0.1',
    changes: [
      'Várostervező Google Maps kinézetű térképpel.',
      'Kis utca, mellékút, nagy út, főút, többsávos út, kétirányú autópálya és járda.',
      'Lakó-, üzleti és gyárzónák.',
      'Bontás, visszavonás és mégis.',
      'Új játék, mentés a gépre és mentés betöltése.',
      'Reszponzív felület, az eszköztár mindig a képernyő alján.',
    ],
  },
];
const APP_VERSION = CHANGELOG[0].version;
