#!/bin/bash
# Compila el APK sin Gradle, con las herramientas de Android de Ubuntu
# (paquetes android-sdk, android-sdk-platform-23, openjdk-17-jdk-headless).
# La app web está en ../docs y se copia dentro del APK.
# Firma: usa android/release.keystore (no se sube a GitHub). Contraseña en KS_PASS.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_SDK:-/usr/lib/android-sdk}
BT=$(ls -d $SDK/build-tools/* | sort -V | tail -1); export PATH=$BT:$PATH
JAR=$SDK/platforms/android-23/android.jar
KS_PASS=${KS_PASS:?Pon la contraseña del keystore en KS_PASS}
rm -rf build assets && mkdir -p build/obj assets/www
cp ../docs/index.html ../docs/data.json ../docs/fotos.json ../docs/planos.json ../docs/misiones.json ../docs/misiones.js ../docs/holo3d.js ../docs/holo-nave.js ../docs/vs.js ../docs/ignis-vs.js ../docs/THREE-LICENSE.txt ../docs/extra.js ../docs/minar.json ../docs/precios.json assets/www/
cp -r ../docs/logos assets/www/logos
javac -source 8 -target 8 -nowarn -bootclasspath "$JAR" -d build/obj src/com/fanapps/dpscalc/*.java
${DX:-$BT/dx} --dex --output=build/classes.dex build/obj
aapt package -f -0 arsc -M AndroidManifest.xml -S res -A assets -I "$JAR" -F build/app.unsigned.apk
(cd build && aapt add app.unsigned.apk classes.dex >/dev/null)
zipalign -f 4 build/app.unsigned.apk build/app.aligned.apk
[ -f release.keystore ] || keytool -genkeypair -keystore release.keystore -storepass "$KS_PASS" -keypass "$KS_PASS" \
  -alias dpscalc -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=ProteoDPS, O=Fan app" >/dev/null 2>&1
apksigner sign --ks release.keystore --ks-pass env:KS_PASS --key-pass env:KS_PASS --out ../docs/ProteoDPS.apk build/app.aligned.apk
rm -f ../docs/ProteoDPS.apk.idsig
apksigner verify ../docs/ProteoDPS.apk && ls -la ../docs/ProteoDPS.apk
