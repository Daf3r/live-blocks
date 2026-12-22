# Instrucciones para agentes · Live·Blocks

Web estática que muestra Bitcoin en vivo: cada cuadrado es una transacción (área = vbytes, color = sat/vB).
HTML, canvas 2D y módulos ES. **Sin dependencias, sin build y sin `package.json`**: lo que se sube es lo que se sirve.

Lee solo lo que necesites: `CONTRIBUTING.md` (reglas y cómo probar) y la sección «Estructura» de `README.md`
(una línea por módulo). El README pasa de 1.800 líneas: busca en él, no lo cargues entero.

## Modos

La app ya no es una sola pantalla. Antes de tocar algo, decide a qué modos afecta y pruébalos.

| Modo | URL | Estado en `src/main.js` | Dónde vive |
|---|---|---|---|
| En vivo (el de entrada) | `/` | `live` | `assembly.js`, `scene.js` |
| Explorador | `?view=explorer` | `!live` | `scene.js`, `explorer-paint.js`, `explore.js`, `report.js` |
| Inmersivo, o «Modo pantalla» en Herramientas | `?screen=1` (antes `?kiosk=1`) | `kiosk`, `live` | `setKiosk` en `main.js`; si se entra desde el Explorador, `kBack` lo devuelve al salir |
| Bloqueado | `?screen=1&lock=1` | `kiosk`, `kLock` | igual; no escribe en el navegador ni enseña el servidor |
| Exhibición (TV) | `?tv=1` | `tv`, `kiosk`, `kLock` | `tv.js`; solo datos públicos |
| Fondo transparente | `?overlay=1` | `overlay`, `kiosk`, `kLock` | sin controles ni salida: manda la URL |
| Ambiental | `?ambient=1` | clase y `lb.ambient` | `theme.js` y `main.js`; se suma a otro modo |
| Aprender: clases | `?learn=play`, `play-…` | `teaching` | `play.js`, `play-*.js`, `play.css` |
| Aprender: talleres y pizarras | `?learn=…` (el resto) | `teaching` | `classroom.js`, `class-*.js`, `classroom.css` |
| Demo | `?demo=1` | `demo` | `demo.js`; se suma a otro modo |

- Son variables sueltas, no una máquina de estados. Al añadir una condición, comprueba las combinaciones.
- El botón Atrás deshace el último cambio de modo (`viewStep` en `main.js`) y, en las clases, va de la clase a la portada y de ahí a
  la app (`trail` en `play.js`). Un cambio de modo que no salga de la barra sigue con `replaceState`. Pruébalo con `tests/visual/atras.mjs`.
- `?learn=` se ignora sin avisar si va con `?view=explorer`, `?screen=1` o `?api=`.
- En el Explorador cada cifra sale una sola vez y ninguna letra baja de 11 px (lo vigila `tests/visual/tres-modos.mjs`).
- La barra de modos enseña los cuatro en todas las vistas. En el Explorador, si falta sitio, solo lleva nombre el modo abierto.
- Al tocar un cuadrado se lee antes una frase sin unidades (`plain.js`: «Paga más que 97 de cada 100 que esperan») y debajo las cifras.
  En el mosaico solo están los que caben en el próximo bloque: una comparación tiene que contar también a los de detrás (`scene.waiting`).
  Quien usa la app no avisa si no entiende: la explicación va en lo primero que toca, no en un manual.
- Al caer un bloque, En vivo, Inmersivo y Exhibición muestran un aviso corto a un lado (`#toast`): nada puede tapar el mosaico mientras se sella.
- Bajo el bloque de En vivo van tres cifras que se entienden sin saber de fees: pagos dentro, cuánto cuesta entrar (en centavos,
  `payCost` en `format.js`; sin cotización, en sat/vB) y cada cuánto sale un bloque. Volver a armar el bloque está en Herramientas.
- La tarjeta «Cada cuadrado es un pago de bitcoin» sale una vez (`lb.guide`), también en En vivo. En pantalla se dice
  **«Próximo bloque»**, no «candidato»; **«Entrar es barato»**, no «corte bajo»; y **«En espera»** en En vivo; «mempool» queda para el Explorador y los talleres.

## Aula

- El botón **Aprender** abre las **clases** (`play.js`): 5 clases de 30 a 60 min, cada una con su duración. Reglas:
  cada paso lleva dibujo (`play-art.js`), tiempo y notas del docente (`play-lessons.js`); los minutos de los pasos suman
  los de la clase; las cuentas de los juegos van en `play-model.js`, sin pantalla (`tests/play.test.mjs`). Pocos botones.
  Cada clase abre y cierra con la misma pregunta (`ask`); la respuesta y el pago adoptado (`pet` en `play.js`) solo viven en memoria.
  Lo que hace falta para entender va en el paso, no en la Guía: la mayoría entra a solas.
  Un juego llama a `ready()` cuando se entiende; hasta entonces el botón dice «Saltar». Ninguna palabra técnica sin explicar
  donde sale: «sat» son pedacitos de bitcoin, un bloque es un autobús con asientos.
  La URL guarda clase y paso (`?learn=play-precios#step-3`). Al hablar de precios: sin consejos de inversión y con fuente.
- Desde ahí, «Ver los talleres» lleva a lo anterior, que tiene dos recorridos con cabeceras distintas: **12 talleres** (`?learn=work-…`, `class-studio.js`, `class-plan.js`) y
  **8 temas** más laboratorios (`?learn=class`, `intro`, `live`, `network`…, `classroom.js`, `class-activities.js`).
- El contenido de los talleres está **solo en español e inglés**. En portugués y francés los controles se traducen y el
  contenido sale en español.
- Los enlaces de los QR impresos deben seguir abriendo: no cambies identificadores de escena ni el orden que leen
  `#practice-…` numéricos (`practiceEntry` en `class-plan.js`).
- Si cambia una clase, hay que regenerar los PDF: `docs/print/README.md`.
- La sala compartida (`worker/aula.mjs`, Durable Object) solo admite las tres actividades de `src/class-protocol.js`.
  Cliente y Worker comparten ese archivo. No guarda nombres, texto ni respuestas; termina si se corta el docente.

## Reglas que no se negocian

- Nada de `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` ni `eval`: la CI falla. Todo dato externo entra
  por `textContent`, validado y recortado.
- CSP estricta: sin scripts ni estilos en línea. No toques `_headers` sin que el usuario lo pida.
- Ninguna petición de red nueva sin explicarla en el README (*Qué se pide*).
- Promesas de privacidad: el relé no guarda txids; las direcciones y los xpub solo van al servidor principal; un aviso
  o un diagnóstico no lleva identificadores. Cambiar una de ellas se consulta antes.
- `localStorage` solo a través de `src/store.js`. Un ajuste nuevo se apunta en el README (*Privacidad*) y en `BACKUP_KEYS`.
- Accesible: teclado, `prefers-reduced-motion`, 44 px en táctil y nada que dependa solo del color.

## Textos

- El español va en el código con T`…`, N`…` o `tr()`. Cada frase nueva necesita entrada en `i18n-en.js`, `i18n-pt.js` e
  `i18n-fr.js` (lo vigila `tests/i18n.test.mjs`). Las cifras se escriben con las funciones de `format.js`.
- Dentro de la app se trata de **tú**. Las portadas, el manifiesto y los metadatos usan **vos**. No lo mezcles en un mismo sitio.
- Pocas palabras, claras y sin copiar la interfaz de otros exploradores.

## Arranque

`tests/startup.test.mjs` limita el JavaScript inicial a 195 kB comprimidos y 25 módulos, y queda muy poco margen.
Lo nuevo se carga al usarlo, con `import()`. Si `main.js` pasa a importar algo de entrada, añádelo a los `modulepreload`
de `index.html`. `main.js` y `style.css` ya son enormes: el código de un modo nuevo va en su propio archivo.

## Probar

```sh
node --test --test-concurrency=1 tests/*.mjs        # como la CI (Node 22)
python3 -m http.server 3000 --bind 127.0.0.1        # y abre /?demo=1
NODE_PATH=$(npm root -g) node tests/visual/en-vivo.mjs /tmp/salida   # recorridos con Playwright; ver CONTRIBUTING
```

- Usa `?demo=1` para capturas: no hace peticiones. Mira el resultado en 1440×900 y 390×844, en cada modo afectado.
- Playwright abre la app en inglés por defecto: añade `&lang=es` o `locale: 'es-ES'`.
- Los gestos de iOS, la app instalada, el sonido y el push solo se dan por buenos en un dispositivo real. Dilo si no se probó.

## Publicar

- `claude/admiring-pascal-tal0qd` es la rama por defecto y **producción**: cada push despliega con Workers Builds en
  live-blocks.polarzero.dev. Trabaja en otra rama y no subas ahí sin que el usuario lo pida.
- La raíz del repo **se sirve en público**. Un archivo que no sea del sitio se añade a `.assetsignore`.
- El repositorio es público: ni txids, direcciones o datos del usuario en tests, docs o commits.
- Sube `BUILD` en `src/format.js` en cada despliegue. Un commit por tema, en español, que diga qué cambia para quien usa la app.
- El relé (`relay/`) corre en el servidor del usuario: un cambio ahí no llega con el push y se despliega aparte.
