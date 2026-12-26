#!/bin/sh
# Ugyanaz a játék van-e az APK-ban, mint a tárolóban? (0: igen, 1: újra kell fordítani)
cd "$(dirname "$0")/.." || exit 2
want=$(git ls-files index.html css js | sort)
have=$(unzip -Z1 App/CitySimulator.apk 'assets/game/*' | sed 's#^assets/game/##' | grep -v '/$' | sort)
[ "$want" = "$have" ] || { echo "Eltér a fájlok listája."; exit 1; }
for f in $want; do
  unzip -p App/CitySimulator.apk "assets/game/$f" | cmp -s - "$f" || { echo "Eltér: $f"; exit 1; }
done
echo "Az APK naprakész."
