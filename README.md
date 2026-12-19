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

## Compartir con amigos: un solo enlace

**https://braisswc-stack.github.io/ProteoDPS-/**

Mándales ese enlace. La web detecta el dispositivo y el botón **«Instalar»** (arriba a la derecha) muestra solo lo que hace falta:

- **Android:** un botón descarga la app (APK) y tres pasos para instalarla.
- **iPhone y iPad:** tres pasos en Safari («Compartir» → «Añadir a pantalla de inicio»). Funciona sin conexión.
- **PC:** descarga un único `.exe` para Windows (o el ejecutable para Linux), o se usa directamente en el navegador.

En PC la web usa un diseño de dos columnas: la nave y su DPS a la izquierda, y armas, torretas, misiles y componentes a la derecha.

## Versiones

| | Android | iPhone y iPad | PC | Web |
|---|---|---|---|---|
| Qué es | App nativa (APK) | App web instalable (PWA) | Un solo ejecutable (Neutralinojs) | Página web |
| Descarga | `docs/ProteoDPS.apk` | el enlace de arriba | `docs/ProteoDPS-Windows.exe` y `docs/ProteoDPS-Linux` | el enlace de arriba |
| Código | `android/` + `docs/` | `docs/` | `desktop/` + `docs/` | `docs/` |

Todas usan la misma app (`docs/index.html` y `docs/data.json`), así que funcionan igual.

### PC (Windows y Linux)

Un único archivo de unos 5 MB, sin instalar ni descomprimir: la app va dentro y usa el navegador integrado del sistema, así que no incluye ningún motor.

- **Windows 10/11:** descarga `ProteoDPS-Windows.exe` y ábrelo. Usa WebView2, que ya viene con Windows. La primera vez, SmartScreen puede avisar porque el programa no está firmado: pulsa «Más información» y luego «Ejecutar de todas formas».
- **Linux:** descarga `ProteoDPS-Linux`, dale permiso de ejecución (`chmod +x`) y ábrelo. Necesita WebKitGTK (`libwebkit2gtk-4.1-0`).
- Tus datos se guardan en el propio PC y se conservan entre versiones.

Para compilar: `desktop/build.sh RUTA/neutralinojs-v6.11.0.zip` (necesita Node.js). Deja los ejecutables en `dist-pc/`.

### Copiloto de voz (solo app de PC)

En la app de PC hay una pestaña **Copiloto**: órdenes de voz en español para Star Citizen («enciende la nave», «tren de aterrizaje», «abre el hangar», «salto cuántico», «energía a los escudos», «recarga»…) con respuestas de una voz de droide propia.

- **Lee tus controles** del juego: busca la carpeta de Star Citizen, lee `LIVE\user\client\0\Profiles\default\actionmaps.xml` y lo vuelve a leer solo cada pocos segundos si cambias algo en el juego. Lo que no hayas cambiado usa las teclas de serie (`docs/copiloto/controles.json`, sacadas de `defaultProfile.xml` de Data.p4k con `copiloto/generar_catalogo.py`). Solo lee archivos de configuración; nunca la memoria del juego.
- **Pulsa las teclas** como un teclado (SendInput con códigos de exploración en Windows, igual que VoiceAttack; xdotool en Linux).
- **Reconoce la voz** con [Vosk](https://alphacephei.com/vosk) (sin internet, modelo español pequeño, Apache 2.0). La app lo descarga la primera vez (unos 55 MB, desde `docs/copiloto/vosk/`) en `%LOCALAPPDATA%\ProteoDPS\vosk`. Usa dos reconocedores a la vez: uno libre, que transcribe lo que dices y busca la orden más parecida (así entiende «encender nave», «añade dos puntos de energía a las armas», «pantalla dos con comunicaciones» y no confunde la charla con órdenes), y otro de vocabulario cerrado para palabras sueltas («frena», «recarga»). Una orden completa y sin ambigüedad se ejecuta al momento, sin esperar al silencio final. Si Vosk no está disponible usa el motor de Windows (System.Speech). En Linux aún no hay reconocimiento de voz.
- **Números en las órdenes:** «añade N puntos de energía a…» repite la pulsación N veces; «pon comunicaciones en la pantalla N» elige antes esa pantalla (MFD).
- **Charla:** responde a saludos, «cómo estás», «quién eres», «cuéntame un chiste»… sin confundirlo con órdenes.
- **Minería:** base de datos de señales de las rocas sacada de los datos del juego (`docs/copiloto/mineria.json`): pregunta «¿qué señal da el stileron?» y responde «Firma 3185 por roca». En la pestaña del copiloto se puede buscar cada mineral con sus rocas, porcentajes y dónde sale.
- **Aviso de firmas de minería:** al escanear rocas, un aviso abajo a la izquierda (se puede mover) dice qué es cada firma: «3200 · Savrilium», «6370 · 2 × Stileron (3185)». Las firmas y rocas salen de los datos del juego (`mineria.json`); un grupo de rocas iguales suma su firma, así que también reconoce múltiplos. Por voz: «señal tres mil doscientos». Opcional: «Leer las firmas de la pantalla» usa el OCR de Windows sobre una zona de la pantalla (`docs/copiloto/ocr-windows.ps1`, como una captura de OBS; no lee la memoria del juego). Necesita el paquete de idioma de Windows con reconocimiento óptico y el juego en «ventana sin bordes». En la búsqueda de minería también se puede escribir una firma (6370).
- **Rutas:** «créame una ruta hasta Levski» abre el mapa estelar, busca el destino y fija la ruta. Se enseña una vez con «Enseñar la ruta»: haces una ruta a mano y graba tus 3 clics.
- **Pantallas y modos:** «pantalla 2 estado de la nave», «pantalla 1 energía», «modo armas», «modo componentes», «modo misiles»… Como Star Citizen no trae tecla de serie para estas acciones, el botón «Asignar teclas que faltan» les pone combinaciones libres (Alt der./Ctrl der. + teclado numérico o F1–F12) en tu actionmaps.xml, con el juego cerrado y guardando copia.
- **Energía por puntos:** «añade dos puntos a las armas» suma; «pon las armas a cuatro» o «escudos a tres puntos» deja ese módulo en ese nivel exacto.
- **Apps del mobiGlas:** «contratos», «naves», «diario», «comercio», «cartera»… abre el mobiGlas y hace clic en la app. La primera vez que pides una, haces clic en ella dentro del juego y se la aprende.
- **Lo que pasa en el juego:** lee del Game.log los avisos del HUD (contrato aceptado/completado/fallido, armisticio, espacio vigilado, nuevo objetivo), los dice por voz y los enseña en el holograma. «¿Qué está pasando?» da un resumen (nave, contrato, zona).
- **Holograma:** un panel cian encima del juego con lo que ha entendido y hecho, las señales de minería y las bienvenidas. Es una ventana transparente que no recibe clics ni foco y no toca el juego; necesita el juego en «ventana sin bordes».
- **Bienvenida a bordo:** el ayudante lee el registro de texto del juego (`LIVE\Game.log`) y, al tomar el control de una nave, dice «Bienvenido a la …» (205 naves, `docs/copiloto/voz/naves/`).
- **Aprende:** «Corregir» en lo último que ha oído añade la frase que dijiste a la orden correcta; cada orden se puede editar (frases, acción del juego, tecla, mantener o doble pulsación) y se pueden crear órdenes nuevas para cualquier acción del juego. Di «eso no» para deshacer la última orden.
- La voz se genera con `copiloto/voz/generar_voz.py` (Piper es_ES + efectos). Los audios están en `docs/copiloto/voz/`.

### Instalar en Android

1. Descarga `ProteoDPS.apk` (desde la página de GitHub Pages: `https://braisswc-stack.github.io/ProteoDPS-/ProteoDPS.apk`, o desde la carpeta `docs` del repositorio).
2. Ábrelo y permite instalar apps de origen desconocido si te lo pide. Si sale Play Protect, pulsa «Instalar de todas formas».
3. Para actualizar, instala el APK nuevo encima del anterior, sin desinstalar, y no perderás tus datos.

### Instalar en iPhone o iPad

Apple no deja instalar apps fuera de la App Store, así que en iPhone ProteoDPS se instala como app web:

1. Abre `https://braisswc-stack.github.io/ProteoDPS-/` en **Safari**.
2. Pulsa **Compartir** (el cuadrado con la flecha) y luego **«Añadir a pantalla de inicio»**.
3. Aparece el icono de ProteoDPS. Se abre a pantalla completa, sin barras de Safari, y funciona sin conexión después de abrirla una vez.

Tus datos (hangar, configuraciones e imágenes) se guardan solo en el dispositivo. Usa «Copiar copia de seguridad» en Hangar para pasarlos a otro móvil.

## Activar GitHub Pages (una vez)

En el repositorio: **Settings → Pages → Build and deployment → Source: «Deploy from a branch»**, rama `main`, carpeta **`/docs`**, y **Save**. En un par de minutos la app estará en `https://braisswc-stack.github.io/ProteoDPS-/`.

## Para desarrolladores

- `docs/`: la app web completa (HTML, CSS y JS en un solo archivo), datos, logos, iconos, manifest y service worker para iPhone.
- `android/`: envoltorio Android (WebView que sirve la app desde dentro del APK). `KS_PASS=… android/build.sh` lo compila sin Gradle con las herramientas de Android de Ubuntu y deja el APK en `docs/`. El keystore de firma **no** está en el repositorio: guarda tu copia, porque sin él no podrás publicar actualizaciones que se instalen encima.
- `tools/extraer_datos.py`: regenera `docs/data.json` desde scunpacked-data:
  `python3 -I tools/extraer_datos.py RUTA/scunpacked-data "4.10.3-LIVE.13165946" docs/data.json`
- `tools/modulos.py`: después del anterior, añade carga, tripulación y módulos (RSI Galaxy: de serie, carga, médico; Aegis Retaliator: delantero y trasero, con los lanzatorpedos del de ordenanza):
  `python3 -I tools/modulos.py RUTA/scunpacked-data docs/data.json`
- `tools/fotos_wiki.py`: busca en la API de la [Star Citizen Wiki](https://api.star-citizen.wiki) la foto de cada nave y guarda los enlaces en `docs/fotos.json` (solo enlaces; las fotos se cargan desde la wiki). Si después falta alguna nave, la app la pide a la API ella sola. La imagen que sube el usuario tiene prioridad: `python3 tools/fotos_wiki.py`
- `tools/planos_app.py`: genera `docs/planos.json` (pestaña **Planos**) a partir del volcado de planos sacado de los archivos del juego (`Data.p4k`, registros de `crafting`, `contracts`, `mining` y `harvestable`). Incluye los materiales de cada plano, las misiones que lo dan con su probabilidad y dónde se mina cada material: tipo de roca, porcentaje del material en la roca y porcentaje de rocas de ese tipo en cada zona.
- Al publicar una versión nueva de la web, cambia `VER` en `docs/sw.js` para que los iPhone descarguen la actualización.

## Aviso

Herramienta de fans, sin relación con Cloud Imperium Games ni Roberts Space Industries.
Star Citizen, los nombres de naves y fabricantes y sus logotipos son marcas de Cloud Imperium Games.
