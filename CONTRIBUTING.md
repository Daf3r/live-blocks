# Contribuir a live-blocks

Gracias por mirar. El proyecto es pequeño a propósito; estas son sus reglas.

## Reglas

- **Sin dependencias ni build.** HTML, un `style.css`, canvas 2D y módulos ES en `src/`. No hay
  `package.json`: lo que se sube es lo que se sirve.
- **Los datos entran por `textContent`.** Nada de `innerHTML`, `insertAdjacentHTML` ni `eval`. Todo lo
  que llega de un servidor (txids, nombres de pool, direcciones) se valida y se recorta antes de usarlo.
- **CSP estricta.** `_headers` no permite scripts ni estilos en línea, ni atributos `style`: los
  estilos se cambian por CSSOM o con clases. Si un cambio pide tocar `_headers`, ábrelo antes como issue.
- **Sin red nueva sin avisar.** La página solo habla con el servidor mempool elegido. Cada petición
  nueva se explica en el README (*Qué se pide*) y, si la dispara el usuario, solo al pulsar.
- **Diseño propio.** Se consume la API de mempool; no se copia su interfaz. Textos en español,
  pocos y claros.
- **Accesible.** Todo con teclado, respeta `prefers-reduced-motion` y no depende solo del color.

## Cómo probar

```sh
node --test --test-concurrency=1 tests/*.mjs   # tests puros (Node 22), de uno en uno, sin instalar nada; o uno solo: node --test tests/store.test.mjs
python3 -m http.server 8000      # y abre http://localhost:8000/?demo=1 (modo demo, sin red)
```

Para depurar, en `localhost`/`127.0.0.1` (o en cualquier sitio con `?debug=1`) la consola tiene `__scene`,
`__src`, `__alerts`, `__kiosk`, `__lang`, `__spike`, `__card` y `__touch()` (qué ha pasado con el dedo). En
producción, sin ese parámetro, no se cuelga nada de `window`.

Para un cambio visual, capturas a seis tamaños (necesita Playwright, que no es dependencia del proyecto):

```sh
npm i -g playwright && npx playwright install chromium
NODE_PATH=$(npm root -g) node tests/visual/capturas.mjs capturas/
```

Para probar el montaje, la pausa, la repetición, los pagos y la navegación, sirve el proyecto
en `localhost:3000` con `python3 -m http.server 3000` y ejecuta los recorridos en otra terminal.

```sh
NODE_PATH=$(npm root -g) node tests/visual/en-vivo.mjs
NODE_PATH=$(npm root -g) node tests/visual/instantanea.mjs
NODE_PATH=$(npm root -g) node tests/visual/recorridos.mjs
NODE_PATH=$(npm root -g) node tests/visual/servidor.mjs
NODE_PATH=$(npm root -g) node tests/visual/informe.mjs capturas/informe/
NODE_PATH=$(npm root -g) node tests/visual/clases.mjs capturas/clases/ precios movil es
NODE_PATH=$(npm root -g) node tests/visual/atras.mjs        # botón Atrás entre modos, clases y talleres
NODE_PATH=$(npm root -g) node tests/visual/talleres.mjs capturas/talleres/
NODE_PATH=$(npm root -g) node tests/visual/pizarras.mjs capturas/pizarras/
```

`informe.mjs` usa el cliente real con transacciones de prueba, permisos simulados y respuestas
locales. Comprueba el informe, la privacidad, la vuelta a la lista, las alertas, los ajustes
del relé y la navegación desde avisos en cuatro idiomas. Con `WEBKIT_PATH` apunta al ejecutable
de WebKit de Playwright. Las entregas push reales se prueban aparte en equipos físicos.

Míralas una a una: 1920, 1440, 1024, 820, 390 y 320 px. Nada cortado, nada montado, 0 errores en consola.

## Antes de subir

- **Sube `BUILD`** (`src/format.js`, la fecha y una letra) en cada despliegue: es lo que se ve en Ajustes → App y
  en «Copiar diagnóstico», y así se sabe si un iPhone con la app instalada ya tiene la versión nueva.
- **Un commit por tema**, con un mensaje en español que diga qué cambia para quien usa la app.
- Tests en verde y la escena fluida (60 fps) en escritorio y móvil.
- Probado con teclado y con «reducir movimiento».
- Si añades un ajuste que se guarda, apúntalo en el README (*Privacidad*) y en la copia de seguridad.
- La CI (`.github/workflows/ci.yml`) repite los tests y falla si aparece `innerHTML`, `insertAdjacentHTML` o `eval` en `src/`.
