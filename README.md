# live-blocks

Bitcoin en vivo: **del mempool al bloque**. Cada cuadrado es una transacción (área = vbytes,
color = fee en sat/vB). A un lado espera el mempool; cuando se mina un bloque, sus txs saltan en
arco al bloque, este se sella y el anterior se encadena en el historial. Inspirado en
[Bitfeed](https://github.com/bitfeed-project/bitfeed), reescrito como web estática: HTML + canvas 2D
+ ES modules, **sin dependencias ni build**. Naranja sobre negro. Tick tock, next block.

## Qué ves

- **Mempool** (izquierda; arriba en móvil): el contenido estimado del **próximo bloque**, ordenado
  por fee y pegado al bloque; lo que no entra queda apagado, a la cola. Al lado, cuántas txs más
  esperan y a cuántos bloques equivalen (dato real de `/api/mempool`, no cuadrados inventados).
- **Llegadas**: cada tx nueva cae a la profundidad que le toca por fee con un destello de su color.
  El feed «ENTRANDO» da el ritmo (tx/s) y las últimas txs; las ráfagas se agrupan en una fila «+N».
- **Cambios de plantilla** (deltas reales de `track-mempool-block`): las que entran en el próximo
  bloque avanzan, las que salen retroceden y las sustituidas se disuelven. Un chip «↻ +N −M ✕K» lo
  resume y se desvanece.
- **Bloque** (derecha; abajo en móvil): el último bloque real con su pool, nº de txs y hace cuánto
  (fees y mediana, en el tooltip). Al llegar uno nuevo: destello, vuelo de las txs que estabas viendo
  y sello «✓ SELLADO».
- **Cadena** (pie): próximos bloques estimados (+3 +2 +1) → ahora → bloques confirmados. Clic en uno
  confirmado para verlo; «⟲ volver al último» para regresar.
- **Cabecera**: altura y tiempo desde el último bloque, mempool, ritmo de entrada, fee para el próximo
  bloque y para ~1 h, bloques hasta el halving y *Moscow time* si el servidor da precio. Los detalles
  están en los tooltips.
- **Color**: escala logarítmica de 0,1 a 100+ sat/vB (índigo → magenta → naranja → amarillo). La
  leyenda marca el corte del próximo bloque y la fee de la tx bajo el cursor, y es **interactiva**:
  pasa, arrastra o toca la barra (o usa las flechas con el foco en ella) y se resaltan las txs de
  ese tramo de fee, con su recuento; «Restablecer» o `Esc` lo quita. Pasar por una tarjeta de
  «Próximos» resalta las txs de ese bloque.

### Congestión

Solo con datos reales y solo cuando aplica:

- Junto a «MEMPOOL» aparece **CON COLA / SATURADA / EN LLAMAS** según los bloques de cola
  (vsize ÷ 1 MvB) y la fee de corte del próximo bloque.
- Junto a «Próximos», una **escalera de fees** con los bloques +4…+N de la cola. El último tramo que
  manda el servidor es el «resto» (todo lo demás junto): se marca como tal y no se le pone hora.

### Vista de transacción

Clic, toque o `Enter` sobre un cuadrado, buscar un txid o abrir `?tx=<txid>`: se abre un panel propio
(lateral en escritorio, hoja inferior en móvil) con el cuadrado de la tx, su fee, su recorrido
(mempool → próximo bloque → cadena), en qué bloque de la cola va y cuánto le falta para entrar,
confirmaciones, y un diagrama «Por dentro» con entradas, salidas y comisión a escala. Se actualiza
sola al cambiar la cola y al confirmarse. `Esc` la cierra; la URL cambia sin recargar. «Compartir»
copia el enlace (ver *Privacidad*).

### Buscar y enlazar

El buscador (`/`) acepta un **txid**, una **altura** (`978630`) o un **hash de bloque**. Solo
consulta al enviar. Enlaces con estado, siempre limpios:

| Enlace | Abre |
|---|---|
| `?tx=<txid>` | esa transacción |
| `?block=<altura o hash>` | ese bloque |
| `?api=https://tu-mempool` | otro servidor (ver abajo) |
| `?demo=1&every=10` | fuente **simulada** (marcada «DEMO»), un bloque cada 10 s |

Teclado: `/` buscar · `?` ayuda · flechas para recorrer txs en el lienzo · `Enter` abrir la tx ·
`Esc` cerrar.

## Servidores

Habla con cualquier servidor con la API de **mempool.space** (REST + WebSocket).

- **Principal**: `https://mempool.polarzero.dev`, la instancia del autor. Es la que usa todo
  visitante por defecto.
- **Respaldo**: `https://mempool.space`. Si el principal cae, la página pasa sola al respaldo **sin
  recargar** (se conserva el bloque mostrado; la cabecera indica «respaldo · mempool.space» en ámbar)
  y vuelve sola cuando el principal responde.
- **Tu propio mempool**: botón ⚙ o `?api=https://tu-mempool.ejemplo.com` (con o sin `/api`). Solo
  `https://`; `http://` únicamente para `localhost`/`127.0.0.1`. Tu instancia debe permitir **CORS**
  desde donde sirvas la página. Con servidor propio el respaldo está **apagado** salvo que lo actives
  en ⚙: si falla, verás un aviso con el botón «Usar mempool.space», pero no se conmuta a tus espaldas.

En ⚙ también puedes **probar la conexión** (latencia medida desde tu navegador, altura y si abre el
WebSocket), restaurar los valores por defecto y borrar tus datos locales.

### Cuándo se conmuta

El principal se da por caído al sumar 3 puntos en 2 minutos (un tropiezo suelto caduca solo):

| Señal | Puntos |
|---|---|
| La carga inicial (`/api/v1/blocks`) falla o no responde en 8 s | 3 (al respaldo ya: no hay nada que enseñar) |
| El WebSocket no abre (8 s), se cae, o abre y no dice nada en 10 s | 1 cada vez |
| 60 s sin un solo mensaje del WebSocket (ni pong) | 2 |
| Error de red, HTTP 5xx o 429 en el sondeo | 1 cada vez |

Con la pestaña oculta o el equipo sin red no se cuenta nada. Mientras se usa el respaldo, al
principal solo se le pregunta la altura (`/api/blocks/tip/height`) cada ~60 s con jitter, más
espaciado si falla o si ha habido idas y venidas (tope 10 min), respetando `Retry-After` y en pausa
con la pestaña oculta. Tras **2 respuestas buenas seguidas** (y al día), se vuelve al principal en un
momento tranquilo, nunca a mitad de la animación de un bloque.

Además, si el principal no tiene a mano el contenido de un bloque antiguo (su nodo tendría que
reconstruirlo), a los 12 s se pide al respaldo, si está activado.

### Nota para quien aloja el principal

Cada visitante abre un WebSocket y sondea `/api/mempool/recent` cada ~2 s (en pausa con la pestaña
oculta, y con espera creciente si falla). Con muchos visitantes eso son muchas peticiones idénticas
contra tu nodo: si llega a notarse, cachea esa ruta 1–2 s delante de tu instancia (una regla de caché
o un Worker de Cloudflare, o `proxy_cache` en nginx). No hace falta tocar esta página.

### Qué se pide

| Dato | Origen |
|---|---|
| Bloques nuevos, stats, próximos bloques, precio | WebSocket `/api/v1/ws` (`blocks`, `stats`, `mempool-blocks`) |
| Contenido estimado del próximo bloque | WebSocket `track-mempool-block` (lista completa + deltas) |
| Bloques recientes / huecos | `GET /api/v1/blocks` y `/api/v1/blocks/:altura` |
| Contenido de un bloque | `GET /api/v1/block/:hash/summary` (último recurso: `/api/block/:hash/txids`) |
| Un bloque por altura o hash | `GET /api/block-height/:altura`, `/api/v1/block/:hash` |
| Txs nuevas (muestra) | `GET /api/mempool/recent` |
| Sin WebSocket | `/api/blocks/tip/height`, `/api/v1/fees/recommended`, `/api/v1/fees/mempool-blocks`, `/api/mempool` |
| Vista de transacción | `GET /api/tx/:txid`, `/status`, `/outspends` y `/api/v1/cpfp/:txid` |

Si tu instancia no soporta `track-mempool-block`, el mempool se dibuja con la muestra de `/recent` y
el corte de `mempool-blocks`. Reconexión con backoff, relleno de bloques perdidos, detección de
reorgs, timeouts y errores en español.

## Privacidad

- **Cero terceros.** Ni analítica, ni fuentes, ni CDN, ni imágenes externas: la página solo carga
  sus propios archivos y solo habla con el servidor mempool elegido (y con el respaldo, si está
  activado y hace falta).
- **El servidor ve lo que consultas**: los txid, alturas y hashes que abras o busques, y tu IP, como
  cualquier explorador. Se avisa una vez, en la primera búsqueda. No se buscan direcciones.
- **Sin cookies.** En `localStorage` solo se guardan tus ajustes: `lb.api` (tu servidor), `lb.backup`
  (interruptor de respaldo), `lb.guide` y `lb.priv` (avisos ya vistos). Nunca se envían. Se borran
  con «Borrar mis datos locales» en ⚙.
- **Compartir no filtra tu nodo**: el enlace que copia «Compartir» nunca lleva `?api=` de un servidor
  propio o local (solo el de mempool.space, que es público).
- **Nada interno del nodo**: «Probar conexión» muestra altura, latencia y WebSocket; no se consultan
  versión, peers ni rutas de administración.
- Las peticiones van sin credenciales ni `Referer`.

## Seguridad

El archivo `_headers` (Cloudflare Pages) envía:

| Cabecera | Para qué |
|---|---|
| `Content-Security-Policy` | `default-src 'none'`; scripts y estilos solo del propio sitio (sin `unsafe-inline` ni `eval`); `img-src 'self'`; `object-src 'none'`; `base-uri 'none'`; `form-action 'none'`; `frame-ancestors 'none'` |
| `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` | sin adivinar tipos, sin iframes |
| `Referrer-Policy: no-referrer` | no se filtra la URL (que puede llevar un txid) |
| `Permissions-Policy` | cámara, micrófono, geolocalización, pagos y USB desactivados |
| `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security` | aislamiento y https |

**Por qué `connect-src` es amplio** (`https:` y `wss:`, más `localhost`): cada visitante puede elegir
su propio servidor mempool, así que no se puede limitar a un host. A cambio, el resto de la política
es estricta: aunque un servidor hostil devolviera HTML, no hay forma de ejecutarlo.

`script-src` admite además `static.cloudflareinsights.com` por si se activa Cloudflare Web Analytics
en Pages; la página no lo carga por sí misma. Si no lo usas, quítalo.

En el código: ni un `innerHTML` (todo dato del servidor entra como texto), txids y hashes validados
con `/^[0-9a-f]{64}$/`, respuestas con tamaño máximo y listas acotadas (un servidor elegido con
`?api=` no puede agotar la memoria), mensajes del WebSocket validados, `?api=` y lo guardado en
`localStorage` validados al leer, y enlaces externos con `rel="noopener noreferrer"`.

## Ejecutar y desplegar

No hay build. En local, cualquier servidor estático vale:

```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

**Cloudflare Pages**: conecta el repositorio, deja el *build command* vacío y pon `/` como
*output directory*. Cada push a la rama conectada redespliega. `_headers` aplica las cabeceras de
arriba; otros servidores lo ignoran (copia las cabeceras a tu nginx o similar).

Antes de desplegar tu propia copia:

- El **servidor por defecto es la instancia del autor**. Cámbialo por el tuyo en `DEFAULT_API`
  (`src/main.js`) o usa `https://mempool.space`.
- `og:url`, `og:image`, `twitter:image` y `canonical` de `index.html` apuntan al dominio del autor.

## Estructura

- `index.html`, `style.css` – página y estilos
- `_headers` – cabeceras de seguridad y caché para Cloudflare Pages
- `favicon.svg`, `apple-touch-icon.png`, `og.png` – iconos e imagen para compartir
- `src/main.js` – interfaz: cabecera, etiquetas, cadena, buscador, diálogo de servidores, teclado
- `src/api.js` – cliente REST/WebSocket: validación, límites, reconexión, respaldo automático
- `src/tx.js` – vista de transacción
- `src/scene.js` – lienzo: maquetado y animaciones
- `src/pack.js` – empaquetado de cuadrados (1 celda = 25 vB)
- `src/color.js` – escala de color por fee
- `src/format.js` – números, fechas y URL limpia
- `src/demo.js` – fuente simulada para `?demo`
