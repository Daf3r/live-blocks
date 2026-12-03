# live-blocks

Visualización en vivo de Bitcoin: **del mempool al bloque**. Cada cuadrado es una transacción
(tamaño = vbytes, color = fee en sat/vB). Las txs entran por la izquierda, y cuando se mina un
bloque las confirmadas vuelan hacia él. Inspirado en [Bitfeed](https://github.com/bitfeed-project/bitfeed),
pero reescrito como una web estática sin dependencias ni build.

## Cómo funciona

Frontend puro (HTML + canvas + ES modules). Habla con cualquier servidor que exponga la API de
**mempool.space** (REST + WebSocket), así que sirve tanto la instancia pública como la tuya:

| Dato | Endpoint |
|---|---|
| Txs nuevas (muestra) | `GET /api/mempool/recent` (cada 2 s) |
| Bloques nuevos | WebSocket `/api/v1/ws` (`blocks`) + sondeo de respaldo |
| Contenido de un bloque | `GET /api/v1/block/:hash/summary` (fallback: `/api/block/:hash/txids`) |
| Stats / fees / próximos bloques | WebSocket + `/api/v1/fees/mempool-blocks` |

## Usarlo con tu propio mempool

```
index.html?api=https://tu-mempool.ejemplo.com
```

o pulsa el botón ⚙ de la cabecera (se guarda en `localStorage`).
Tu instancia debe permitir **CORS** desde donde sirvas esta página (o sírvela desde el mismo origen,
p. ej. detrás del mismo nginx).

## Ejecutar

No hay build. Sirve la carpeta con cualquier servidor estático:

```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

`?demo=1` activa una fuente simulada (`&every=10` = segundos entre bloques) para probar la animación sin red.

## Estructura

- `src/api.js` – cliente REST/WebSocket (con reconexión)
- `src/scene.js` – render en canvas y animaciones
- `src/pack.js` – empaquetado de cuadrados (skyline)
- `src/color.js` – escala de color por fee
- `src/main.js` – UI: cabecera, tarjetas, tooltip, buscador
