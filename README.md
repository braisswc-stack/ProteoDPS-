# ProteoDPS

Calculadora de DPS **no oficial** para naves de Star Citizen, pensada para el móvil.
Datos extraídos de los archivos del juego (versión 4.10.3 LIVE) a través de
[scunpacked-data](https://github.com/StarCitizenWiki/scunpacked-data) de la Star Citizen Wiki.

Qué hace:

- **Equipar:** armas del piloto, torretas (cada una con sus armas), misiles y torpedos, y componentes (escudos, plantas de energía, refrigeradores, motor cuántico, radar). Solo ofrece piezas del tamaño y tipo que admite cada nave, como en el juego.
- DPS en ráfaga y sostenido, daño de la salva de misiles, energía y refrigeración, y tiempo para destruir una nave objetivo.
- **Hangar:** tus naves (pledge, compradas en el juego u otras, con seguro como LTI) y sus configuraciones guardadas.
- **Armas:** lista completa con filtros, y armas propias o modificadas.
- **Comparar:** tus configuraciones lado a lado.

## Dos versiones

| | Android | iPhone y iPad | PC | Web |
|---|---|---|---|---|
| Qué es | App nativa (APK) | App web instalable (PWA) | App de escritorio (Electron) | Página web |
| Dónde está | `docs/ProteoDPS.apk` | `docs/` con GitHub Pages | Releases (zips de Windows y Linux) | `docs/` con GitHub Pages |
| Código | `android/` + `docs/` | `docs/` | `desktop/` + `docs/` | `docs/` |

Todas usan la misma app (`docs/index.html` y `docs/data.json`), así que funcionan igual.

### PC (Windows y Linux)

App de escritorio hecha con Electron, en `desktop/`. Los zips ya compilados se publican en **Releases** del repositorio porque pesan más de 100 MB (el límite de GitHub para archivos dentro del repositorio).

- **Windows:** descomprime `ProteoDPS-1.8.0-Windows-x64.zip` y abre `ProteoDPS.exe`. No necesita instalación. La primera vez, Windows SmartScreen puede avisar porque el programa no está firmado: pulsa «Más información» y luego «Ejecutar de todas formas».
- **Linux:** descomprime `ProteoDPS-1.8.0-Linux-x64.zip` y ejecuta `proteodps`.
- **Alternativa sin descargar nada:** abre la versión web en Chrome o Edge y pulsa el icono «Instalar» de la barra de direcciones.

Para compilar: `desktop/build.sh` con los zips oficiales de Electron (ver los comentarios del script).

### Instalar en Android

1. Descarga `ProteoDPS.apk` (desde la página de GitHub Pages: `https://TU_USUARIO.github.io/NOMBRE_DEL_REPO/ProteoDPS.apk`, o desde la carpeta `docs` del repositorio).
2. Ábrelo y permite instalar apps de origen desconocido si te lo pide. Si sale Play Protect, pulsa «Instalar de todas formas».
3. Para actualizar, instala el APK nuevo encima del anterior, sin desinstalar, y no perderás tus datos.

### Instalar en iPhone o iPad

Apple no deja instalar apps fuera de la App Store, así que en iPhone ProteoDPS se instala como app web:

1. Abre `https://TU_USUARIO.github.io/NOMBRE_DEL_REPO/` en **Safari**.
2. Pulsa **Compartir** (el cuadrado con la flecha) y luego **«Añadir a pantalla de inicio»**.
3. Aparece el icono de ProteoDPS. Se abre a pantalla completa, sin barras de Safari, y funciona sin conexión después de abrirla una vez.

Tus datos (hangar, configuraciones e imágenes) se guardan solo en el dispositivo. Usa «Copiar copia de seguridad» en Hangar para pasarlos a otro móvil.

## Activar GitHub Pages (una vez)

En el repositorio: **Settings → Pages → Build and deployment → Source: «Deploy from a branch»**, rama `main`, carpeta **`/docs`**, y **Save**. En un par de minutos la app estará en `https://TU_USUARIO.github.io/NOMBRE_DEL_REPO/`.

## Para desarrolladores

- `docs/`: la app web completa (HTML, CSS y JS en un solo archivo), datos, logos, iconos, manifest y service worker para iPhone.
- `android/`: envoltorio Android (WebView que sirve la app desde dentro del APK). `KS_PASS=… android/build.sh` lo compila sin Gradle con las herramientas de Android de Ubuntu y deja el APK en `docs/`. El keystore de firma **no** está en el repositorio: guarda tu copia, porque sin él no podrás publicar actualizaciones que se instalen encima.
- `tools/extraer_datos.py`: regenera `docs/data.json` desde scunpacked-data:
  `python3 -I tools/extraer_datos.py RUTA/scunpacked-data "4.10.3-LIVE.13165946" docs/data.json`
- Al publicar una versión nueva de la web, cambia `VER` en `docs/sw.js` para que los iPhone descarguen la actualización.

## Aviso

Herramienta de fans, sin relación con Cloud Imperium Games ni Roberts Space Industries.
Star Citizen, los nombres de naves y fabricantes y sus logotipos son marcas de Cloud Imperium Games.
