#!/bin/bash
# Compila ProteoDPS para PC con Neutralinojs: un único ejecutable (~3 MB) con la app dentro.
# Usa el navegador del sistema (WebView2 en Windows 10/11, WebKitGTK en Linux).
#
#   ./build.sh RUTA/neutralinojs-v6.11.0.zip
# El zip de binarios está en https://github.com/neutralinojs/neutralinojs/releases
# Necesita Node.js (usa «npx @neutralinojs/neu»).
set -euo pipefail
cd "$(dirname "$0")"
ZIP=${1:?Pasa la ruta del zip de binarios de Neutralinojs}
rm -rf resources bin dist .tmp && mkdir -p resources bin
cp ../docs/index.html ../docs/data.json ../docs/fotos.json ../docs/planos.json ../docs/misiones.json ../docs/misiones.js ../docs/holo3d.js ../docs/holo-nave.js ../docs/vs.js ../docs/ignis-vs.js ../docs/THREE-LICENSE.txt ../docs/extra.js ../docs/minar.json ../docs/precios.json resources/
cp -r ../docs/logos ../docs/icons ../docs/copiloto resources/
rm -rf resources/copiloto/vosk   # el motor de voz (55 MB) lo descarga la app la primera vez
mkdir -p resources/js && cp vendor/neutralino.js resources/js/
unzip -q -o "$ZIP" neutralino-win_x64.exe neutralino-linux_x64 -d bin
chmod +x bin/neutralino-linux_x64
npx --yes @neutralinojs/neu@11.8.0 build --embed-resources
VER=$(node -p "require('./neutralino.config.json').version")
mkdir -p ../dist-pc
cp dist/ProteoDPS/ProteoDPS-win_x64.exe "../dist-pc/ProteoDPS-$VER-Windows.exe"
cp dist/ProteoDPS/ProteoDPS-linux_x64 "../dist-pc/ProteoDPS-$VER-Linux"
chmod +x "../dist-pc/ProteoDPS-$VER-Linux"
rm -rf resources bin dist .tmp
ls -la ../dist-pc
