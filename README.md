# live-blocks

Bitcoin en vivo: **del mempool al bloque**. Cada cuadrado es una transacción (área = vbytes,
color = fee en sat/vB). A la izquierda espera el mempool; cuando se mina un bloque, sus txs saltan
en arco al bloque, este se sella y el anterior se encadena en el historial. Inspirado en
[Bitfeed](https://github.com/bitfeed-project/bitfeed), reescrito como web estática: HTML + canvas 2D
+ ES modules, sin dependencias ni build. Estética maxi: naranja sobre negro, tick tock, next block.

## Qué ves

- **Mempool** (izquierda, o arriba en móvil): el contenido estimado del **próximo bloque**, ordenado
  por fee y pegado al bloque (brillante); lo que no entra queda apagado «a la cola». Debajo, cuántas txs
  más esperan y a cuántos bloques de cola equivalen (dato real de `/api/mempool`, no cuadrados inventados).
- **Llegadas**: cada tx nueva cae a la profundidad que le toca por fee con un destello de su color que
  se apaga y una onda al aterrizar (más intensa cuanto más paga respecto a la mediana del próximo
  bloque); el resto se recoloca deslizándose. Las tandas se reparten en el tiempo (≈ 12 llegadas
  «con efecto» por segundo, las demás discretas); cientos de golpe se mueven sin efectos por tx y miles
  se reordenan en un solo deslizamiento. El feed «ENTRANDO» da tx/s y vB/s (estimados de la muestra) y
  las últimas txs (sat/vB, tamaño, valor); en ráfaga se agrupan en una fila «+N txs» con su rango de fees.
- **Cambios de plantilla** (deltas reales de `track-mempool-block`): las que entran en el próximo
  bloque se iluminan y avanzan, las que salen se apagan y retroceden, las sustituidas o expulsadas se
  disuelven y la línea de corte se desplaza suave. Un chip «↻ PLANTILLA +N entran · −M salen · ×K fuera»
  aparece y se desvanece (en demo, marcado «simulado») y la tarjeta del próximo bloque late.
  Con el mempool casi vacío se avisa: «✓ MEMPOOL LIMPIO».
- **Bloque** (derecha): el último bloque real, con pool, nº de txs, fees totales (≈ USD solo si tu
  servidor manda precio), mediana y hace cuánto. Al llegar uno nuevo: destello, onda, chispas, contador,
  vuelo escalonado de las txs que estabas viendo y sello «✓ SELLADO». Se respeta `prefers-reduced-motion`.
- **Móvil** (vertical): el mempool arriba y con escala propia, más grande, para que se vea llegar cada
  tx; el bloque debajo, más pequeño, con su etiqueta al lado; las cifras de la cabecera en dos filas.
- **Cadena** (pie): próximos bloques estimados (+3 +2 +1) → ahora → bloques confirmados; clic en uno
  para verlo («⟲ volver al último» para regresar).
- **Cabecera**: altura, tiempo desde el último bloque, tamaño del mempool, ritmo de entrada (vB/s),
  fees recomendadas, bloques hasta el halving y subsidio actual → siguiente (calculado de la altura) y
  *Moscow time* (sats por dólar) si el servidor da precio.
- **Color**: escala logarítmica de 0,1 a 100+ sat/vB (índigo → violeta → magenta → naranja → amarillo),
  con tantos matices en la zona barata (0,1–2) como en la cara. La leyenda marca el corte del próximo
  bloque y la fee de la tx bajo el cursor.

## Cómo funciona

Habla con cualquier servidor con la API de **mempool.space** (REST + WebSocket). Por defecto usa la
instancia propia `https://mempool.polarzero.dev`; con `?api=` o el botón ⚙ se puede cambiar a
`https://mempool.space` o a cualquier otra:

| Dato | Origen |
|---|---|
| Bloques nuevos, stats, próximos bloques, precio | WebSocket `/api/v1/ws` (`blocks`, `stats`, `mempool-blocks`) |
| Contenido estimado del próximo bloque | WebSocket `track-mempool-block` (lista completa + deltas) |
| Bloques recientes / huecos | `GET /api/v1/blocks` y `/api/v1/blocks/:altura` |
| Contenido de un bloque | `GET /api/v1/block/:hash/summary` (fallback: `/api/block/:hash/txids`) |
| Txs nuevas (muestra) | `GET /api/mempool/recent` (cada 2 s, pausado con la pestaña oculta) |
| Respaldo sin WebSocket | `/api/blocks/tip/height`, `/api/v1/fees/recommended`, `/api/v1/fees/mempool-blocks`, `/api/mempool` |

Si tu instancia no soporta `track-mempool-block`, el mempool se dibuja con la muestra de `/recent` y el
corte de fee de `mempool-blocks`. Robustez: reconexión del WebSocket con backoff, sondeo de respaldo,
relleno de bloques perdidos, detección de reorgs, timeouts y mensajes de error en español
(red/CORS, HTTP, formato), y la animación espera a que vuelvas a la pestaña.

## Usarlo con tu propio mempool

```
index.html?api=https://tu-mempool.ejemplo.com
```

(con o sin el sufijo `/api`, da igual) o pulsa ⚙ en la cabecera (se guarda en `localStorage`). Tu instancia debe permitir **CORS** desde donde
sirvas esta página (o sírvela desde el mismo origen, p. ej. detrás del mismo nginx).

## Ejecutar

No hay build. Sirve la carpeta con cualquier servidor estático:

```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

`?demo=1` activa una fuente **simulada** (marcada como tal en la cabecera; `&every=10` = segundos entre
bloques) para ver la animación sin red.

Teclado: `/` buscar txid, `?` ayuda, flechas para recorrer txs en el canvas, `Enter` abrir en el
explorador, `Esc` cerrar. En táctil, toca una tx para fijar el detalle.

## Estructura

- `src/api.js` – cliente REST/WebSocket (reconexión, respaldo, reorgs, proyección del próximo bloque)
- `src/demo.js` – fuente simulada para `?demo`
- `src/scene.js` – render en canvas, layout y animaciones
- `src/pack.js` – empaquetado de cuadrados (skyline; 1 celda = 25 vB)
- `src/color.js` – escala de color por fee
- `src/main.js` – UI: cabecera, etiquetas, cadena, tooltip, buscador, teclado
