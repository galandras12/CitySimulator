'use strict';
/* Mentési helyek a böngészőben. IndexedDB-t használ, mert egy nagy város mentése több megabájt is lehet.
   A lista adatai (meta) külön tárban vannak, így a mentések szövegét nem kell beolvasni a megjelenítéshez. */
const Slots = (() => {
  const MAX = 12;
  let db = null;
  const wait = request => new Promise((ok, fail) => { request.onsuccess = () => ok(request.result); request.onerror = () => fail(request.error); });

  function open() {
    if (db) return db;
    db = new Promise((ok, fail) => {
      const request = indexedDB.open('citysimulator', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('meta', { keyPath: 'id', autoIncrement: true });
        request.result.createObjectStore('data');
      };
      request.onblocked = () => fail(new Error('blocked'));
      request.onerror = () => fail(request.error);
      request.onsuccess = () => {
        // ha egy másik lap frissítené vagy törölné az adatbázist, ne tartsuk fel
        request.result.onversionchange = () => { request.result.close(); db = null; };
        ok(request.result);
      };
    });
    db.catch(() => { db = null; });
    return db;
  }

  // A két tár mindig egy tranzakcióban változik: félbemaradt mentés nem keletkezhet.
  async function write(run) {
    const tx = (await open()).transaction(['meta', 'data'], 'readwrite');
    const done = new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => fail(tx.error || new Error('aborted')); });
    done.catch(() => {});
    const result = await run(tx.objectStore('meta'), tx.objectStore('data'));
    await done;
    return result;
  }

  return {
    MAX,
    async list() {
      const all = await wait((await open()).transaction('meta').objectStore('meta').getAll());
      return all.sort((a, b) => b.savedAt - a.savedAt);
    },
    // id nélkül új mentési helyet nyit, különben felülírja a megadottat
    save: (info, text, id) => write(async (meta, data) => {
      if (id === undefined && await wait(meta.count()) >= MAX) throw new Error('slotsFull');
      const key = await wait(meta.put(id === undefined ? info : { ...info, id }));
      await wait(data.put(text, key));
      return key;
    }),
    async read(id) {
      const text = await wait((await open()).transaction('data').objectStore('data').get(id));
      if (typeof text !== 'string') throw new Error('errData');
      return text;
    },
    remove: id => write((meta, data) => Promise.all([wait(meta.delete(id)), wait(data.delete(id))])),
  };
})();
