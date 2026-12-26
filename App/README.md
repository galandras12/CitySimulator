# CitySimulator Androidra

**`CitySimulator.apk`**: a teljes játék egyetlen telepíthető fájlban. A játékfájlok a csomagban vannak, ezért internet nélkül is fut. Az alkalmazás semmilyen engedélyt nem kér.

- **Kell hozzá:** Android 8.0 vagy újabb, naprakész *Android System WebView* (105 vagy újabb).
- **Telepítés:** töltsd le az APK-t a telefonra, nyisd meg, és engedélyezd az ismeretlen forrásból való telepítést.
- **Mentés:** az automatikus mentés az alkalmazásban marad, és eltávolításkor törlődhet. A menü mentés gombjával fájlba is menthetsz. Így hozhatod át a böngészős városodat is: ott mentsd fájlba, itt töltsd be.

## Újrafordítás

A `android/` mappa önálló Gradle-projekt (JDK 17+, Android SDK 36). A játékot és a verziószámot a tároló gyökeréből veszi:

```
cd App/android
./gradlew apk
```

Az eredmény az `App/CitySimulator.apk` fájlba kerül. **A játék módosítása után az APK-t újra kell fordítani.** Hogy naprakész-e, az `App/check-apk.sh` mondja meg.

### Aláírás

Az Android csak azonos kulccsal aláírt frissítést enged a meglévő fölé telepíteni. A kulcs (`citysimulator-release.jks`) és a jelszava (`keystore.properties`) szándékosan nincs a nyilvános tárolóban. Fordítás előtt mindkettőt az `App/android/` mappába kell másolni. Nélkülük fejlesztői kulccsal készül az APK, amely nem telepíthető a korábbi fölé.

### Automatikus fordítás

A GitHub Actions minden `main`-re küldött módosításnál ellenőrzi az APK-t, és ha elavult, újrafordítja és feltölti. Ehhez egyszer meg kell adni a kulcsot a tároló titkai között (**Settings → Secrets and variables → Actions → New repository secret**):

- `KEYSTORE_BASE64`: a `citysimulator-release.jks` fájl Base64-kódolva (`base64 -w0 citysimulator-release.jks`)
- `KEYSTORE_PROPERTIES`: a `keystore.properties` fájl teljes tartalma

Kulcs nélkül a folyamat csak figyelmeztet, nem fordít.
