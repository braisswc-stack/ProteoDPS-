# Ignis Battle Engine V3 (regalo de Caballeros Ignis)

VS mejorado: precisión por piloto, intercambiar naves, línea de tiempo con pausa, velocidades,
cámara lenta, panel «Efectos y colores», sonido sintetizado (apagado por defecto), informe de
combate, «Copiar para Discord» y tarjeta PNG. Escudo hexagonal 3D con Three.js (licencia MIT,
ver docs/THREE-LICENSE.txt).

Recompilar (genera docs/vs.js y docs/ignis-vs.js a partir del VS original de ProteoDPS):

    cd tools/ignis && npm i three@0.180.0 esbuild@0.25.10
    git show 46c93a0:docs/vs.js > vs-original.js && node compilar.cjs vs-original.js
    cp instalar/vs.js instalar/ignis-vs.js ../../docs/
