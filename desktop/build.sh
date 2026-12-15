#!/bin/bash
# Empaqueta ProteoDPS para PC a partir de los zips oficiales de Electron.
#   ./build.sh RUTA/electron-vX-win32-x64.zip RUTA/electron-vX-linux-x64.zip
# Descárgalos de https://github.com/electron/electron/releases (comprueba SHASUMS256.txt).
# Para el icono del .exe hace falta Node con: npm i resedit pe-library  (NODE_PATH apuntando a ese node_modules)
set -euo pipefail
cd "$(dirname "$0")"
VER=$(node -p "require('./package.json').version")
rm -rf build dist && mkdir -p build/app/web dist
cp main.js package.json icon.png build/app/
cp ../docs/index.html ../docs/data.json build/app/web/
cp -r ../docs/logos ../docs/icons build/app/web/
for z in "$@"; do
  case "$z" in
    *win32-x64*) plat=Windows-x64; exe=electron.exe; new=ProteoDPS.exe ;;
    *linux-x64*) plat=Linux-x64;   exe=electron;     new=proteodps ;;
    *) echo "No sé qué plataforma es $z"; exit 1 ;;
  esac
  d=build/ProteoDPS-$plat
  mkdir -p "$d" && unzip -q "$z" -d "$d"
  rm -f "$d/resources/default_app.asar"
  cp -r build/app "$d/resources/app"
  mv "$d/$exe" "$d/$new"
  [ "$plat" = Windows-x64 ] && node seticon.js "$d/$new" icon.ico "$VER"
  [ "$plat" = Linux-x64 ] && chmod +x "$d/$new"
  (cd build && zip -qry "../dist/ProteoDPS-$VER-$plat.zip" "ProteoDPS-$plat")
  ls -la "dist/ProteoDPS-$VER-$plat.zip"
done
