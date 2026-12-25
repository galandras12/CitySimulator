'use strict';
/* Felületi nyelvek. Az utcanevek nyelve a városhoz tartozik (City.state.streetLang), nem ehhez. */
const I18N = (() => {
  const TEXT = {
    hu: {
      locale: 'hu-HU', title: 'CitySimulator – Várostervező játék',
      cityName: 'Város neve', population: 'Lakosság', jobs: 'Munkahelyek', roadLength: 'Úthálózat hossza', carsOut: 'Úton lévő autók',
      dayNight: 'Ugrás estére / reggelre', pause: 'Szünet (P)', speed: 'Sebesség', menu: 'Menü', toolbar: 'Eszköztár',
      followCar: 'Egy autó követése', followStop: 'Követés vége', undo: 'Visszavonás (Ctrl+Z)', redo: 'Mégis (Ctrl+Y)', zoomIn: 'Nagyítás', zoomOut: 'Kicsinyítés',
      newGame: 'Új játék', save: 'Mentés a gépre', load: 'Mentés betöltése', changelog: 'Változásnapló', help: 'Súgó', language: 'Nyelv',
      pan: 'Mozgatás', street: 'Kis utca', side: 'Mellékút', big: 'Nagy út', main: 'Főút', multilane: 'Többsávos út', highway: 'Autópálya', walk: 'Járda',
      res: 'Lakó', com: 'Üzleti', ind: 'Gyár', erase: 'Bontás',
      panHint: 'Húzd a térképet', roadHint: 'Húzd a térképen a vonal megrajzolásához', zoneHint: 'Húzz téglalapot a zóna kijelöléséhez (utca mellé)', eraseHint: 'Húzd végig a bontandó elemeken',
      own: 'Saját épületek', soon: 'Hamarosan', services: 'Közszolgáltatás', companies: 'Egyéni cégek', sights: 'Park és látványosság', transit: 'Közösségi közlekedés',
      lockedHint: '{name}: hamarosan érkezik',
      newWarn: 'A jelenlegi város elvész, ha nem mentetted el.', nameRequired: 'Városnév (kötelező)', mapSize: 'Térkép mérete',
      small: 'Kis terület', medium: 'Közepes terület', large: 'Nagy terület', huge: 'Gigászi terület',
      terrain: 'Terep', river: 'Folyó, tó és parkok', flat: 'Üres síkság', streetLang: 'Az utcanevek magyarok lesznek.',
      cancel: 'Mégse', start: 'Kezdés', ok: 'Rendben', gotIt: 'Értem', current: 'aktuális', versionWord: '{v} verzió',
      versionTitle: 'Eltérő verziójú mentés', versionText: 'Ez a mentés a(z) {old} verzióval készült, a játék jelenlegi verziója {now}.',
      versionWarn: 'A mentés elkészülte óta történhettek olyan változások, amelyek miatt egyes funkciók már nem elérhetők ebben a mentésben, vagy megváltoztak.',
      bugReport: 'Hibabejelentés', bugWhat: 'Mi történt, és mire számítottál?',
      bugPublic: 'A jegy nyilvános lesz a GitHubon (bejelentkezés kell). Ne írj bele személyes adatot. A városneved nem kerül bele.',
      bugPreview: 'Mit küld a játék?', bugSave: '💾 Mentés letöltése (csatold a jegyhez)', bugCopy: '📋 Teljes jelentés másolása',
      bugOpen: 'GitHub jegy megnyitása', bugCopied: 'A teljes jelentés a vágólapra került.', bugCopyFail: 'A másolás nem sikerült: jelöld ki a szöveget az előnézetben.',
      bugSaved: 'Letöltve. Húzd a fájlt a GitHub jegy szövegmezőjébe. A fájl tartalmazza a városnevet is.',
      started: 'Új játék indult', arrived: 'Az autó megérkezett', restored: 'A legutóbbi városod visszaállítva', saved: 'Mentés elkészült: {file}', loaded: 'Betöltve: {name}',
      noCar: 'Most nincs autó az úton. Kell lakózóna, üzleti vagy gyárzóna és összekötő út.',
      fromhome: 'Otthonról', fromwork: 'Munkahelyről', fromshop: 'Üzletből', tohome: 'haza', tofactory: 'a gyárba', toshopping: 'vásárolni', tostore: 'az üzletbe',
      loadFailed: 'Nem sikerült betölteni: ', errJson: 'a fájl nem érvényes JSON.', errBig: 'túl nagy fájl.', errApp: 'ez nem CitySimulator mentés.',
      errFormat: 'ismeretlen mentésformátum.', errSize: 'ismeretlen térképméret.', errData: 'sérült mentés.', unnamed: 'Névtelen város',
      helpItems: [
        ['Út / járda', 'válassz eszközt, majd húzd a térképen (egyenes és 45°-os szakaszok).'],
        ['Zóna', 'húzz téglalapot. Épület csak olyan telken nő ki, amely közvetlenül utcára néz (az autópálya nem számít).'],
        ['Telkek', 'a lakótelek legfeljebb 2 mező mély; az üzletek és gyárak nagyobb területet is beépíthetnek parkolóval, udvarral.'],
        ['Forgalom', 'a lakók a házaktól az üzletekbe és gyárakba autóznak, ha van összefüggő út.'],
        ['Autó követése', 'koppints egy autóra, vagy nyomd meg a 🚗 gombot.'],
        ['Napszak', 'a ☀️ / 🌙 gomb estére vagy reggelre ugrik; P = szünet.'],
        ['Mozgatás', '✋ eszköz, jobb / középső gomb, Szóköz + húzás, vagy két ujj. Nagyítás görgővel, csippentéssel, + / − gombbal.'],
        ['Billentyűk', '0–9, E, R eszközök · Ctrl+Z / Ctrl+Y · Ctrl+S mentés · Esc megszakítás.'],
      ],
    },
    en: {
      locale: 'en-GB', title: 'CitySimulator – City building game',
      cityName: 'City name', population: 'Population', jobs: 'Jobs', roadLength: 'Road network length', carsOut: 'Cars on the road',
      dayNight: 'Skip to evening / morning', pause: 'Pause (P)', speed: 'Speed', menu: 'Menu', toolbar: 'Toolbar',
      followCar: 'Follow a car', followStop: 'Stop following', undo: 'Undo (Ctrl+Z)', redo: 'Redo (Ctrl+Y)', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
      newGame: 'New game', save: 'Save to device', load: 'Load save', changelog: 'Changelog', help: 'Help', language: 'Language',
      pan: 'Move', street: 'Narrow street', side: 'Side road', big: 'Large road', main: 'Main road', multilane: 'Multi-lane road', highway: 'Motorway', walk: 'Pavement',
      res: 'Housing', com: 'Business', ind: 'Industry', erase: 'Bulldoze',
      panHint: 'Drag the map', roadHint: 'Drag on the map to draw the line', zoneHint: 'Drag a rectangle to zone (next to a street)', eraseHint: 'Drag across what you want to remove',
      own: 'My buildings', soon: 'Coming soon', services: 'Public services', companies: 'Companies', sights: 'Parks & sights', transit: 'Public transport',
      lockedHint: '{name}: coming soon',
      newWarn: 'Your current city will be lost unless you have saved it.', nameRequired: 'City name (required)', mapSize: 'Map size',
      small: 'Small area', medium: 'Medium area', large: 'Large area', huge: 'Gigantic area',
      terrain: 'Terrain', river: 'River, lake and parks', flat: 'Empty plain', streetLang: 'Street names will be in English.',
      cancel: 'Cancel', start: 'Start', ok: 'OK', gotIt: 'Got it', current: 'current', versionWord: 'Version {v}',
      versionTitle: 'Save from another version', versionText: 'This save was made with version {old}; the game is now version {now}.',
      versionWarn: 'Since this save was made there may have been changes, so some features may no longer be available in it or may work differently.',
      bugReport: 'Report a bug', bugWhat: 'What happened, and what did you expect?',
      bugPublic: 'The issue will be public on GitHub (sign-in required). Do not include personal data. Your city name is not sent.',
      bugPreview: 'What does the game send?', bugSave: '💾 Download save (attach to the issue)', bugCopy: '📋 Copy full report',
      bugOpen: 'Open GitHub issue', bugCopied: 'The full report was copied to the clipboard.', bugCopyFail: 'Copying failed: select the text in the preview instead.',
      bugSaved: 'Downloaded. Drag the file into the GitHub issue text box. The file does contain your city name.',
      started: 'New game started', arrived: 'The car has arrived', restored: 'Your last city has been restored', saved: 'Saved: {file}', loaded: 'Loaded: {name}',
      noCar: 'No cars on the road right now. You need housing, business or industry and a connecting road.',
      fromhome: 'From home', fromwork: 'From work', fromshop: 'From the shops', tohome: 'to home', tofactory: 'to the factory', toshopping: 'to go shopping', tostore: 'to the store',
      loadFailed: 'Could not load: ', errJson: 'the file is not valid JSON.', errBig: 'the file is too large.', errApp: 'this is not a CitySimulator save.',
      errFormat: 'unknown save format.', errSize: 'unknown map size.', errData: 'the save is damaged.', unnamed: 'Unnamed city',
      helpItems: [
        ['Roads / pavement', 'pick a tool and drag on the map (straight and 45° segments).'],
        ['Zones', 'drag a rectangle. Buildings only appear on plots that directly face a street (motorways do not count).'],
        ['Plots', 'housing plots are at most 2 squares deep; shops and factories may use larger areas with car parks and yards.'],
        ['Traffic', 'residents drive from their homes to shops and factories when the roads connect.'],
        ['Follow a car', 'tap a car or press the 🚗 button.'],
        ['Time of day', 'the ☀️ / 🌙 button skips to evening or morning; P = pause.'],
        ['Moving', '✋ tool, right / middle button, Space + drag, or two fingers. Zoom with the wheel, pinch or + / −.'],
        ['Keys', '0–9, E, R tools · Ctrl+Z / Ctrl+Y · Ctrl+S save · Esc cancel.'],
      ],
    },
  };
  let lang = 'hu';
  const t = (key, vars = {}) => (TEXT[lang][key] ?? key).toString().replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

  function apply() {
    document.documentElement.lang = lang === 'en' ? 'en-GB' : 'hu';
    document.title = t('title');
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
    for (const el of document.querySelectorAll('[data-i18n-title], [data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria || el.dataset.i18nTitle));
  }

  return {
    t, apply,
    list: key => TEXT[lang][key],
    has: l => Object.hasOwn(TEXT, l),
    set(l) { if (Object.hasOwn(TEXT, l)) lang = l; apply(); },
    get lang() { return lang; },
  };
})();
