# Dataminear Star Citizen desde los archivos del juego

Scripts en Python para sacar los datos directamente de tu instalación, sin depender de nadie.
Necesitan Python 3.9 o superior y dos librerías:

```
pip install -r requirements.txt
```

## 1. Extraer: `extraer.py`

Busca el `Data.p4k` (LIVE por defecto), saca `Data/Localization/english/global.ini` y `Data/Game2.dcb`
y los guarda en `versions/<versión>/`, junto a un `info.json` con el build exacto
(sacado del `build_manifest.id` de la carpeta LIVE/PTU), las fechas y el SHA-256 de cada archivo.

```
python extraer.py                         # LIVE, ruta por defecto de Windows
python extraer.py --canal PTU
python extraer.py --p4k "D:\Juegos\StarCitizen\LIVE"
python extraer.py --version 4.5.0-LIVE --idiomas
```

Si la instalación no está en una ruta estándar, pasa `--p4k` o define la variable `SC_DATA_P4K`.

El `Data.p4k` no siempre es un ZIP: el lector entiende los dos formatos que usa CIG.
- **ZIP64** con campos extra propios, Zstandard y algunas entradas cifradas con AES. La clave es pública: es la misma que usan unp4k y StarBreaker.
- **«v2»**, un formato nuevo con su propio índice al final del archivo, que ya no es un ZIP.

## 2. Explorar y exportar el DCB: `dcb.py`

```
python dcb.py --version 4.5.0-LIVE resumen
python dcb.py --version 4.5.0-LIVE structs --filtro Weapon --con-records
python dcb.py --version 4.5.0-LIVE struct SCItemWeaponComponentParams
python dcb.py --version 4.5.0-LIVE records --tipo EntityClassDefinition --filtro "*gladius*"
python dcb.py --version 4.5.0-LIVE exportar "*KLWE_LaserRepeater_S3*" --tipo EntityClassDefinition --traducir
python dcb.py --version 4.5.0-LIVE exportar "*scitem/ships/weapons*" --tipo EntityClassDefinition --salida json/
```

- El JSON tiene la misma forma que el de StarBreaker (`_RecordName_`, `_RecordId_`, `_RecordValue_`, `_Type_`…). Así se pueden comparar los dos.
- Las referencias a records de otro archivo salen como ruta (`file://./…json`). Las del mismo archivo salen dentro del propio record.
- Con `--traducir`, cada texto `@clave` se cambia por `{"clave": …, "texto": …}` con lo que pone en `global.ini`.

## 3. Comparar versiones: `comparar.py`

```
python comparar.py 4.4.0-LIVE 4.5.0-LIVE --tipo EntityClassDefinition --filtro "*scitem/ships/weapons*" --salida cambios.md
python comparar.py 4.5.0-LIVE 4.5.0-PTU --solo-textos
```

Informa de:
- **Textos:** claves nuevas, quitadas o cambiadas.
- **Esquema del DCB:** structs y campos añadidos o quitados.
- **Records:** los nuevos y los quitados.
- **Valores:** campo a campo, qué ha cambiado en cada record.

Junto al `.md` guarda un `.json` con todo el detalle. Comparar todos los records es lento en Python, así que acota con `--tipo` y `--filtro`.

## Validar contra StarBreaker: `validar.py`

```
starbreaker dcb extract --dcb versions\4.5.0-LIVE\Game2.dcb --format json -o sb_out --filter "**/*gladius*"
python validar.py --version 4.5.0-LIVE sb_out
```

Para cada JSON de StarBreaker, busca el mismo record por GUID, lo exporta con `dataforge.py` y compara campo a campo.
Si algo no coincide, lo más probable es que el fallo esté en nuestra interpretación y no en el juego.

## Pruebas

```
python -m unittest discover -s tests -v
```

Las pruebas construyen un `Game2.dcb` y dos `Data.p4k` sintéticos (ZIP64 cifrado y v2) siguiendo el formato.
Comprueban que el código sigue el formato tal como lo hemos entendido. **La prueba de verdad es `validar.py` con tu Game2.dcb real.**

## Errores típicos al sacar datos

- **Versiones:** cada parche y cada PTU trae su propio DCB. Por eso cada extracción va en su carpeta con `info.json`.
- **Nombres:** no están en el DCB. El DCB guarda claves `@...` que se resuelven con `global.ini` (opción `--traducir`).
- **Cadencia (RPM):** en armas con secuencia de disparo, la cadencia real es la menor entre el retardo de la secuencia y el fireRate interno.
- **Masa:** la de un arma o herramienta es la del objeto más lo que lleva enchufado (cargador, batería, contenedor, misiles).
- **Loadouts:** las piezas de una nave cuelgan de su loadout por referencias, a veces por GUID. Hay que resolver el árbol entero; `dataforge.py` ya resuelve las referencias.
- **Wiki:** no te fíes de ella para datos recientes. scunpacked-data sí es extracción del juego, pero va con retraso tras los parches.

## Origen del formato

El formato está documentado en el código de [StarBreaker](https://github.com/diogotr7/StarBreaker) (`crates/starbreaker-p4k` y `crates/starbreaker-datacore`) y de [unp4k](https://github.com/dolkensp/unp4k).
Herramienta de fans, sin relación con Cloud Imperium Games.
