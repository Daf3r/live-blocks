<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/firma-oscuro.svg">
    <img src="brand/firma-claro.svg" alt="Live·Blocks" width="320">
  </picture>
</h1>

<p align="center">
  <strong>Bitcoin, bloque a bloque.</strong><br>
  Cada cuadrado es una transacción. Seguí su recorrido desde la cola de espera hasta un bloque.
</p>

<p align="center">
  <a href="https://live-blocks.polarzero.dev"><strong>Ver Bitcoin en vivo</strong></a> ·
  <a href="https://live-blocks.polarzero.dev/?demo=1">Demo sin servidor</a> ·
  <a href="https://live-blocks.polarzero.dev/?learn=play&amp;lang=es">Probar una clase</a> ·
  <a href="https://live-blocks.polarzero.dev/?lang=en">English UI</a> ·
  <a href="docs/tour.mp4">Vídeo (34 s)</a>
</p>

<p align="center">
  <img src="docs/hero.webp" width="900" alt="Live·Blocks en escritorio con la cola, el bloque candidato y el último bloque minado"><br>
  <sub>Vista En vivo en modo demo. La plantilla estima qué podría incluir el próximo bloque.</sub>
</p>

<p align="center">
  <a href="docs/tour.mp4"><img src="docs/preview.gif" width="640" alt="Recorrido por el Explorador con el mempool, la lupa, la llegada de un bloque real y su informe"></a><br>
  <sub>Recorrido por el Explorador grabado en producción durante el minado de un bloque.</sub>
</p>

Web estática: HTML + canvas 2D + módulos ES, **sin dependencias ni build**, con licencia MIT.
Área = vbytes, color = fee en sat/vB; naranja sobre negro. *Tick tock, next block.* Inspirada en
[Bitfeed](https://github.com/bitfeed-project/bitfeed). En vivo consulta el servidor de mempool elegido.
Las salas compartidas y los avisos push son opcionales y tienen sus propios servicios.

> **English.** Live Bitcoin, **from mempool to block**: every square is a transaction (area = vbytes,
> colour = fee in sat/vB). The static app requires no build or dependencies. Group polls and
> optional push alerts use separate services. Zoom into the mempool, replay how a block filled up, verify a block
> (proof of work + Merkle root) in your own browser, follow a transaction until it confirms. The
> interface is in **Spanish, English, Portuguese and French**: it follows your browser's language, and
> you can switch it in Tools → Settings → Preferences → Language (or with `?lang=en`, `?lang=pt`,
> `?lang=fr`). This README is in Spanish.

## Por qué existe

- **El bloque se arma a la vista.** Cada cuadrado del candidato representa una transacción.
  El tamaño refleja sus vbytes y el color indica su tarifa. La plantilla cambia con la red.
- **Aprender.** Cinco clases ilustradas de 30 a 60 minutos: por qué suben los precios, qué pasa si algo
  vale mañana el doble o la mitad, por qué algo llega a valer más, cómo se llena un bloque y cómo reconocer una estafa. Hay además una
  pizarra para explicar en grupo, talleres de práctica y un glosario para consultar al explorar.
- **Es tuyo.** Pensada para funcionar con tu propio nodo (Umbrel, Start9, RaspiBlitz…): la guía está
  más abajo. Lo que sigues, buscas y ajustas se queda en tu navegador.
- **No confíes, verifica.** Un botón comprueba un bloque con las cuentas de Bitcoin en tu navegador.
- **Ligera y rápida.** Sin framework ni build; 60 fps con miles de cuadrados.

## Un vistazo

| | |
|---|---|
| <img src="docs/lupa.webp" alt="Lupa sobre el mempool con minimapa"> | <img src="docs/verificar.webp" alt="Informe del bloque con la verificación hecha en el navegador"> |
| **Lupa.** Rueda o `+` `−` `0`; con el dedo, arrastra o pellizca. Los cuadrados se repintan nítidos y el minimapa muestra dónde estás. | **Informe y «No confíes, verifica».** Pool, recompensa, cuánto se llenó, OP_RETURN… y cuatro comprobaciones hechas por tu navegador. |
| <img src="docs/repeticion.webp" alt="Repetición de cómo se llenó el bloque"> | <img src="docs/pulso.webp" alt="Pulso de la red con quién mina, ritmo y ajuste de dificultad"> |
| **Ver cómo se llenó.** Repite en el cubo la llegada de las txs del bloque, unas 30 veces más deprisa. | **Pulso de la red.** ¿Está barato?, ritmo de bloques, quién mina (24 h), dificultad, halving y el mínimo del nodo. |
| <img src="docs/tx.webp" alt="Vista de una transacción sin confirmar"> | <img src="docs/siguiendo.webp" alt="Panel Siguiendo con una tx y su aviso al confirmarse"> |
| **Una tx por dentro.** Su recorrido (mempool → próximo bloque → cadena), cuánto le falta y un consejo según su estado. | **Siguiendo.** Hasta 20 txs, con nota, ETA y aviso al confirmarse (solo si lo activas). |
| <img src="docs/herramientas.webp" alt="Menú Herramientas con fichas y pestañas"> | <img src="docs/en.webp" alt="La interfaz en inglés"> |
| **Herramientas.** Fichas rápidas, Acciones · Ver y ⚙ Ajustes; `Ctrl+K` abre la paleta. | **Español, inglés, portugués y francés.** Sigue el idioma del navegador; se cambia sin recargar. |

<p align="center">
  <img src="docs/movil.webp" width="300" alt="El bloque candidato entre el mempool y el último minado en la vista móvil">
  &nbsp;&nbsp;
  <img src="docs/overlay.webp" width="560" alt="Modo fondo transparente (?overlay=1) sobre un degradado">
</p>
<p align="center"><sub>En el móvil las transacciones caen desde el mempool hacia el centro. Con <code>?overlay=1</code> puedes usar la escena del Explorador con fondo transparente en OBS o en un proyector.</sub></p>

<sub>Las capturas de En vivo en escritorio y móvil usan datos simulados. El vídeo y las demás capturas se tomaron en producción el 4 de diciembre de 2026.
Los archivos están en <a href="docs/"><code>docs/</code></a> y no se publican con el sitio (`.assetsignore`).</sub>

## Probarlo en 10 segundos

La raíz abre la visualización en vivo. La firma de la cabecera abre una presentación aparte en español o inglés, sin copiar la consulta ni el fragmento que estés viendo. Las dos portadas ofrecen el directo y una clase con datos simulados. [Guía de marca, pruebas y vuelta atrás](docs/marca.md).

| | |
|---|---|
| `https://live-blocks.polarzero.dev` | en vivo, con la instancia del autor (y `mempool.space` de respaldo) |
| `…/es/` y `…/en/` | portadas para compartir, con tarjeta social en el idioma elegido |
| `…/?demo=1` | mempool y bloques simulados, sin servidor |
| `…/?learn=play&lang=es` | abrir las clases (también desde «Probar una clase», en las portadas) |
| `…/?learn=center&lang=es` | abrir la pizarra de los doce talleres |
| `…/?learn=guide&lang=es` | buscar taller, idioma y duración |
| `…/?demo=1&learn=work-mempool&lang=es#practice-30-build` | armar un bloque y volver a intentarlo con un espacio menos |
| `…/?learn=class&lang=es` | explicar la mempool desde cero y después pasar al directo |
| `…/?demo=1&learn=intro&lang=es` | practicar el viaje de un pago con ejemplos ficticios |
| `…/?learn=live&lang=es` | abrir directamente la pizarra del nodo actual |
| `…/?demo=1&learn=live&lang=es` | ensayar la explicación con transacciones simuladas |
| `…/?demo=1&learn=fit&lang=es` | empezar el taller El último hueco |
| `…/?view=explorer` | Explorador con la cola, el corte y los datos de red |
| `…/?screen=1` | montaje del candidato en modo inmersivo |
| `…/?demo=1&screen=1&pressure=3` | simula la cola y el corte con ritmo máximo |
| `…/?screen=1&ambient=1` | Inmersivo con luz, sonido y movimiento atenuados |
| `…/?tv=1` | exhibición con datos públicos para una pantalla compartida |
| `…/?api=https://tu-nodo` | con tu propio servidor de mempool |
| `…/?lang=en` | interfaz en inglés (`pt` portugués, `fr` francés, `es` español) |
| `…/?overlay=1` | solo la escena, con fondo transparente |
| `…/?tx=<txid>` · `…/?block=<altura>` | abre una tx o un bloque |

Usa `/` para buscar, `i` para abrir el informe del bloque, `Ctrl+K` para ver las herramientas y
`?` para consultar la ayuda. El botón Atrás deshace el último cambio de vista. En el Explorador, cambia de bloque con `←` y `→` o controla la lupa con
`+`, `−` y `0`. También puedes arrastrar el mosaico, pellizcar para acercarte, tocar una tx para
abrirla y deslizar sobre el cubo para cambiar de bloque.

## Qué hay en este README

[Qué ves](#qué-ves) (referencia de cada pieza) · [Servidores](#servidores) (tu nodo, respaldo, qué se pide) ·
[Privacidad](#privacidad) ([avisos con la app cerrada](#avisos-con-la-app-cerrada-qué-ve-cada-parte)) · [Seguridad](#seguridad) · [Ejecutar y desplegar](#ejecutar-y-desplegar) ·
[Estructura](#estructura) · [Licencia](#licencia)

## Qué ves

### Explorar sin perder la posición

- **En directo.** Al llegar un bloque, la altura se actualiza. Si estás leyendo un informe,
  mirando un bloque anterior o en mitad de una repetición, «Nuevo bloque» permite saltar al
  último cuando quieras. Con `P` puedes pausar la escena y volver al directo.
- **En el teléfono.** Toca un cuadrado para ver el resumen y pulsa «Detalles» para abrir la
  ficha completa. Una pulsación larga muestra la lupa sobre el dedo. Junto al número de bloque
  puedes ampliarlo. El botón de la tira inferior da acceso a las acciones frecuentes.
- **Explorar.** En una pantalla ancha, la lista se abre en el hueco de la izquierda y deja a la vista el
  próximo bloque y el último minado. Toma una muestra al abrirse. Puedes ordenarla, combinar un tipo de
  transacción con un intervalo de tarifas y elegir A y B para compararlas. Las filas conservan
  su posición mientras avanza la red. Cierra y vuelve a abrir para renovar la muestra.
  `Ctrl+K` o `⌘K` muestra acciones para la transacción o el bloque que tienes delante.
- **Tarifas.** Pulsa la tarifa estimada para ver juntas la recomendación del servidor, el corte
  del candidato y la mediana del bloque minado. En el simulador, 200 vB a 3 sat/vB cuestan
  600 sats. El ejemplo permanece en tu navegador y se excluye del recuento del mempool.
- **Informe.** Si antes de la llegada se recibió una plantilla completa y reciente del mismo
  servidor, puedes examinar qué transacciones coincidieron, cuáles quedaron fuera y cuáles
  se añadieron. El cálculo excluye la coinbase. Una ausencia de la lista local no indica rechazo.
  La repetición tiene capítulos y control de velocidad. El reto de tres decisiones usa datos simulados.
- **Siguiendo.** Agrupa pagos y elige cuántas confirmaciones necesitas. La última observación
  permite ver qué cambió al volver. Si cambia el bloque donde se incluyó un pago, se revisa
  su estado con el servidor principal antes de dar por válida la confirmación.
- **Vista discreta.** Oculta datos personales en pantalla durante la sesión. Las alertas externas
  tienen su propia configuración. Antes de compartir tu pantalla revisa también los permisos de
  notificación del navegador y del sistema.

### En vivo

En PC las piezas entran por la izquierda y se apoyan en el borde derecho. En móvil caen y se
apilan desde abajo. Los cuadrados que siguen en espera circulan en la cola. Es una animación de
una muestra del mempool. Cada vuelta representa la misma transacción y el total viene del servidor.
Los signos **+** y **−** resumen los cambios de la última actualización de la plantilla.

El **próximo bloque** es una estimación de lo que podría minarse a continuación (el «bloque candidato»). La barra muestra los vbytes en
pantalla respecto a 1 millón. Puede bajar cuando salen transacciones. La tarifa es la mínima entre
las piezas representadas. Si falta la plantilla completa, la vista identifica la **muestra** o muestra
las cifras agregadas disponibles mientras espera las transacciones. El tiempo hasta el próximo
bloque es imprevisible.

- Pulsa **Tarifa** para colorear los cuadrados por tarifa efectiva, antigüedad según el servidor,
  entradas del último minuto, estabilidad o tipo. También puedes abrir `?layer=fee`, `age`, `recent`,
  `stability` o `type`. El gris indica que falta información. Si hay varias marcas, la prioridad es
  OP_RETURN, Taproot, SegWit v0 y otros. El menú da recuentos y la ficha de la pieza explica su color.
  La cola y el bloque minado mantienen las tarifas. Cambiar de color conserva la posición y el tamaño.
- **Estabilidad** y **Actividad** se apoyan en lo observado desde que se abrió la página. El primer lote
  sirve de referencia. Un regreso cuenta si la pieza está entre las últimas 4.096 ausentes. El registro
  está en memoria y se reinicia al perder la plantilla, cambiar de servidor, reanudar la escena o pasar
  al bloque siguiente.
- **Descubre** es el botón junto al título (también está en Herramientas → Transacciones). Ofrece cinco pagos
  para seguir: el que más ocupa, el que lleva más rato aquí, el último en entrar, el que más se ha movido
  y el que más paga. **Actualizar** toma
  otra muestra. En el móvil, al tocar una pieza puedes elegir entre ella y hasta ocho vecinas de ese
  instante. La lupa y el recorrido trabajan en el dispositivo. Abrir **Detalles** consulta el ID elegido.
- **Volver a armar el bloque** está en Herramientas → Transacciones, solo en En vivo. Las piezas se separan
  y encajan de nuevo con la misma plantilla. Las actualizaciones pendientes se aplican al terminar. La
  misma opción, con el armado en marcha, salta al presente.
- Debajo del bloque hay tres cifras: los **pagos dentro**, desde cuánto cuesta **entrar** y cada cuánto **suele
  salir** un bloque. El precio es el de un pago corriente (unos 141 vB) a la tarifa mínima estimada, en
  dólares; al pasar el ratón se lee en sat/vB. Sin cotización se enseña en sat/vB.
- Si llegan muchas transacciones a la vez, unas pocas trazan el recorrido desde la cola y las demás
  aparecen en su celda. La vista reduce las estelas y los vuelos simultáneos cuando el navegador
  tarda más en dibujar. Las piezas de mayor tamaño tardan más en llegar y las entradas se aceleran
  con el volumen de cambios. Entre cambios, se actualizan la cola y el reflejo de las piezas
  grandes unas 30 veces por segundo. La luz se detiene al pausar o al reducir el movimiento.
  El relieve se adapta al espacio disponible y deja paso a los bordes al activar el contraste alto.
  Los totales incluyen todas las piezas representadas.
- Al encajar una pieza se ilumina brevemente su entorno. Mueve el puntero sobre el mosaico para
  producir una onda local. El color de cada pieza vuelve a la escala elegida.
- Cuando se mina el bloque, se incorporan las diferencias con la plantilla observada. El bloque
  adquiere relieve y se desplaza a **Último minado** mientras empieza a armarse el siguiente.
  Con la plantilla previa reciente del mismo servidor y el bloque completo, se iluminan las
  incorporaciones. Un aviso corto, a un lado para no tapar el sellado, dice «Bloque nuevo» y cuántos
  pagos se han confirmado, sin contar la coinbase. Si el bloque es especial (un récord entre los
  últimos, un halving, un bloque raro), dice por qué. La tarjeta grande sobre el mosaico es solo del Explorador.
- **Pausa** congela el fotograma hasta que vuelvas o pasen diez minutos. También funciona la tecla `P`.
  Al volver continúa el movimiento desde donde quedó. Si se minó un bloque, la escena pasa al nuevo.
  El ahorro de energía y la preferencia de movimiento reducido desactivan las animaciones automáticas
  y quitan de Herramientas la opción de volver a armarlo.
- Toca un cuadrado y elige **Lupa**. El rótulo indica si la transacción está en espera, en el candidato
  o fuera de la muestra. Solo indica **Confirmada** cuando aparece en el bloque minado. Si deja de
  verse un momento, la lupa se recupera al reaparecer la pieza. También puedes usar la rueda en PC.
  En **Recorrido de la transacción** puedes alternar entre **Seguir con lupa** y **Solo resaltar**.
  El recorrido conserva en memoria hasta 12 cambios observados, con su hora. Una reubicación es un
  cambio de posición en el dibujo. El contador de confirmaciones avanza con los bloques posteriores.
  Al cerrar el seguimiento con `Esc` o tocando la lupa o el rótulo, se borra el recorrido. Abrir un
  aviso de una tx visible puede activar la lupa en directo. La lupa utiliza solo los datos ya cargados.
- **Repetir** permite volver a ver hasta 15 segundos de la escena observada, incluido el cierre y el
  comienzo del siguiente bloque. **Minado** deja la reproducción justo antes del cierre. Arrastra la
  barra o pulsa reproducir y toca la velocidad para alternar entre 1×, 2×, 0,25× y 0,5×.
  La duración depende del tiempo de observación y del número de cambios. La app conserva en memoria
  hasta 24 cambios y 72.000 piezas de candidatos por secuencia, con los tiempos y las posiciones que
  necesita para dibujar. La repetición se ajusta a la pantalla actual. No guarda capturas, fichas ni
  búsquedas. El registro se descarta al cambiar de servidor o salir de la vista.
- **Repetir → Cronología** recorre los cambios observados del candidato durante un máximo de diez
  minutos. Las franjas señalan cuando faltó la plantilla o hubo más de dos segundos sin observación.
  Con diez minutos continuos puedes resumirlos en quince segundos. El deslizador, las flechas y `P`
  permiten ir al detalle. Este registro mantiene en memoria hasta 1.024 observaciones y 360.000
  referencias a piezas, con una muestra de hasta 72 en cola. Puede acortarse si hay mucha actividad.
  Se desactiva con ahorro de energía o movimiento reducido. Se borra al salir o cambiar de servidor.
- **Lo más interesante de este bloque** en el informe incluye la diferencia entre las horas declaradas
  de ambos bloques, la parte que ocupan las diez transacciones más grandes y la proporción vista
  más de una hora antes. Se excluye la coinbase. El informe señala cuándo faltan horas y solo cuenta
  las válidas. Si hay una plantilla previa válida, muestra las incorporaciones.
  **Comparar con los 144 anteriores** calcula las medianas de transacciones, ocupación y tarifa
  mediana. Solo destaca extremos si hay 144 referencias y la cifra supera o queda por debajo
  de al menos 137 de ellas, sin contar empates. Puedes cancelar la consulta.
- **Ver armado** reconstruye el último bloque por hora de llegada si hay datos suficientes. En su
  defecto ordena las transacciones por tarifa y lo indica en los controles. Esta es la opción que se
  abre directamente si te perdiste el cierre, con movimiento reducido o con ahorro de energía.
- **Vibrar al minar** está desactivado de inicio. Aparece en Ajustes si el navegador admite vibración.
  Con la vista activa y después de interactuar con la página, emite un pulso corto al llegar un nuevo
  bloque. Se omite en pausa, en una repetición, en el historial, en modo inmersivo o discreto y con
  reducción de movimiento.
- **Cambios** aparece en la repetición si la página observó la plantilla reciente del mismo servidor antes
  de minarse el bloque. Resalta las transacciones minadas que faltaban en esa plantilla, excluyendo la
  coinbase. El informe permite consultar también las que quedaron fuera.
- **Inmersivo** mantiene visibles la cola del mempool y los últimos cambios de la plantilla. En el
  centro se ven la altura, los pagos que lleva, lo que cuesta entrar y cada cuánto sale un bloque. Del
  último bloque se muestran la altura, quién lo minó y hace cuánto. Tras cuatro segundos sin actividad,
  se retiran los controles y la ficha al pasar el ratón. La cabecera no lleva cifras, solo el reloj si hay
  espacio. Hay un solo Inmersivo, el de En vivo: si se abre desde el Explorador, al salir se vuelve a él.
  Mueve el ratón o toca la pantalla para recuperar los controles. El atajo `F` alterna la pantalla completa de la página.
  «Salir» cierra tanto el modo inmersivo como la pantalla completa solicitada por la aplicación.
  Si activaste la del navegador con `F11`, vuelve a pulsar esa tecla o usa el menú del navegador.
- **Explorador** conserva la conexión al viajar a otra altura. En modo adaptativo, la escala de
  tarifas usa el bloque seleccionado durante la consulta histórica y la reconstrucción. El modo absoluto
  conserva sus límites fijos. Desde una barra de tarifas del informe, **Ver en el bloque** aplica su
  intervalo exacto al mosaico. `Esc` quita el filtro.
- **Modo ambiental nocturno** en Ajustes → Escena reduce la luz y la velocidad de las
  piezas, evita las estelas, los cometas y la vibración de minado y atenúa el audio en
  12 dB. Respeta el alto contraste y el estado del sonido. Al desactivarlo vuelve el tema
  anterior. La preferencia `lb.ambient` se incluye en la copia. Usa `?ambient=1` o
  `?ambient=0` para cambiarlo solo en la visita actual.
- **Calidad gráfica** se encuentra en Ajustes → Escena. **Auto** reduce los reflejos y estelas tras
  una ralentización sostenida, y los recupera gradualmente cuando mejora la fluidez. **Económica** limita
  la escena a 30 fps. **Equilibrada** conserva el relieve con menos reflejos y **Cinemática** mantiene el
  máximo detalle. El navegador puede solicitar ahorro de datos. La preferencia de movimiento reducido
  se respeta también al enfocar, desplazar y sellar el bloque.

### Clases de 30 a 60 minutos

[Aprender](https://live-blocks.polarzero.dev/?learn=play&lang=es) abre cinco clases listas para dar o para hacer a solas.
Cada paso tiene un dibujo, una pregunta o un juego. **Guía** muestra los minutos y la ayuda para quien da la clase.
Mientras un juego no termina, el botón de avanzar dice **Saltar**.
Cada clase empieza y termina con la misma pregunta, y al acabar propone la siguiente.
Están en español e inglés.

| Clase | Duración | Qué se hace |
|---|---|---|
| ¿Por qué todo sube de precio? | 60 min | Tu propio plato antes y ahora, subasta de tres panes, una canasta que se encoge y dónde guardar 1.000 si se rompe la nevera |
| ¿Y si mañana vale el doble? ¿O la mitad? | 45 min | Una botella en la tienda y en un concierto, tres sobres con cinco años de un precio real, entrar y salir en otros años y cinco noticias para adivinar |
| ¿Por qué algo llega a valer más? | 50 min | Una apuesta a diez años, tres retos en una isla de conchas, una figurita que pasa de mano en mano y el cofre con lo que pasó de verdad |
| ¿Por qué mi pago tarda? | 40 min | El bloque como un autobús con doce asientos, un pago real que se adopta al empezar, cuándo dar por cobrada una bici y la fila de ese momento |
| Estafas que te van a intentar | 30 min | Qué son las 12 palabras, ocho mensajes para revisar y una trampa que se arma por piezas para encontrarle la señal |

La dirección guarda la clase y el paso: al recargar sigues donde estabas. Las clases no piden nada nuevo a la red ni guardan
nada: lo que escribes, lo que contestas al empezar y el pago que adoptas viven en memoria hasta que cierras las clases.
Los precios de bitcoin van dentro de la app, tomados del historial público de mempool.space: uno por año, cerca del 1 de
enero, y los de las fechas de cinco noticias. El de hoy es el que ya muestra la app. Las subidas de precios vienen de
Eurostat, DANE, INDEC y BLS; las casas y el oro, de S&P Case-Shiller y el Banco Mundial. Cada clase las cita al final. No son un consejo para invertir.

### Centro educativo

[Ver los talleres](https://live-blocks.polarzero.dev/?learn=center&lang=es) abre **Bitcoin y dinero** con la pregunta
«¿Qué es Bitcoin?». Al regresar en la misma sesión retoma el último paso. En PC elige
otro taller en el lateral. En móvil desliza la fila de talleres
o toca la cuadrícula. Para volver al centro con los tres recorridos, usa **Opciones**.

- **Aprender a mi ritmo**. Elige Descubrir para ejemplos cortos con fichas, Comprender para
  seguir el viaje de Ana o Profundizar para ver cifras y reglas. En cada tema, **Explorar el
  tema** abre una lectura breve y prácticas relacionadas. El reto propone dos variantes con
  tres opciones y pistas. El reto final mezcla los ocho temas y propone repasar los errores.
  Las respuestas y el progreso son locales y duran lo que dure la pizarra.
- **Talleres de Bitcoin**. [Doce guiones](https://live-blocks.polarzero.dev/?learn=guide&lang=es)
  en español e inglés con versiones de 30, 45 y 60 minutos, preguntas de apertura, fuentes,
  actividad, respuesta y regreso al punto del guion. Se pueden imprimir en
  [español](talleres-es.pdf) o [inglés](talleres-en.pdf). Cada guía incluye un QR por taller y 12 hojas con fichas y soluciones.
  Desde **Guion** también puedes imprimir [las hojas del grupo](fichas-es.pdf) o
  [su versión en inglés](fichas-en.pdf). Incluyen espacio para responder sin revelar la solución.
  Para evaluar al grupo, usa el caso del taller desde la página 13 de las fichas.
  Las respuestas orientativas empiezan en la página 26 de la guía docente. La página 32
  propone una prueba de 15 minutos con una persona que empieza y espacio para anotar dudas sin nombres.
  En **Opciones** puedes buscar en ambos idiomas con o sin tildes y elegir el nivel.
  Cada taller comienza con una explicación desde cero, un ejemplo y una primera práctica
  de 2 minutos cada uno. Siguen 8 minutos de explicación, 5 de laboratorio,
  7 de trabajo en parejas y 4 de cierre. El plan de 45 minutos añade un experimento de
  15 minutos. El de 60 incluye además un debate de 15 minutos antes del cierre.
  Son tiempos orientativos para una clase con discusión. La pizarra permite avanzar al ritmo del grupo.

  | Plan por taller | Diapositivas | Prácticas con fichas | Rondas en equipo |
  | --- | --- | --- | --- |
  | 30 min | 14–16 | 7 | 0 |
  | 45 min | 17–19 | 9 | 1 |
  | 60 min | 20–22 | 11 | 2 |

  Los doce talleres completos reúnen 248 pasos con 56 escenas ilustradas, 60 casos y
  132 prácticas con fichas. Las 24 rondas en equipo forman parte del experimento y el debate.
  Selecciona fichas para ordenar pasos, sumar cantidades o llenar un bloque. Al cambiar
  una condición, contrasta la selección anterior con la actual y justifica el resultado.
  Al resolver la segunda variante aparece una pregunta para discutir en grupo.
  En **Explicar** puedes dibujar, abrir el **Guion** y revelar la explicación al grupo.
  En **Practicar**, si se piden dos opciones, el contador indica cuántas llevas.
  Toca de nuevo una tarjeta para quitarla. El símbolo ✓ aparece al comprobar el acierto.
  Si te atascas, pulsa **Pista**. En el [paso 3 de Bitcoin y dinero](https://live-blocks.polarzero.dev/?demo=1&learn=work-bitcoin&lang=es#practice-30-try)
  la pista te ayuda a distinguir lo que Ana compra de las formas de pagar.
  En el [paso 5](https://live-blocks.polarzero.dev/?demo=1&learn=work-bitcoin&lang=es#practice-30-node)
  sigue el pago P desde el teléfono de Ana hasta el nodo. En **Explicar**, pulsa
  **Enviar al nodo** y luego **Revisar el pago**. En los dos pasos siguientes
  compara las copias en dos computadoras y observa la primera confirmación.
  El teléfono, el nodo, el equipo de minería y la tienda conservan su dibujo en el simulador de red.
  Una computadora puede ejecutar tanto el programa de la cartera como el del nodo.
  Abre **Guion → Qué significa cada dibujo** para leer las definiciones del taller.
  La lámina de los 16 dibujos se puede imprimir en [español](dibujos-es.pdf)
  o [inglés](dibujos-en.pdf).
  Al cambiar de modo se
  conserva el paso, con intentos independientes. Pulsa los números para saltar entre pasos.
  Las flechas del teclado retroceden y avanzan. Pulsa 1 o 2 para responder cuando hay dos opciones.
  En las prácticas, las teclas del 1 al 4 eligen o quitan las fichas A, B, C y D.
  **Actividad**, o **Laboratorio** en las diapositivas con fichas, abre una práctica adicional.
  Vuelve a la pizarra para retomar la clase.
  Junto a **Mapa**, **Evaluar** abre un caso nuevo con tres preguntas sin opciones ni pistas.
  Pide al grupo que responda en voz alta o en papel. Revela cada explicación por separado
  y usa **Ocultar** para repetir el caso. **Volver a clase** recupera el paso y las fichas elegidas.
  Las respuestas abiertas no se graban ni se envían. Esta práctica es opcional y queda fuera del tiempo del guion.
  Desde **Opciones** puedes compartir el ejercicio exacto mediante un QR. El enlace abre la
  [práctica individual en simulación](https://live-blocks.polarzero.dev/?demo=1&learn=work-lightning&lang=es#practice-60-example).
  El enlace identifica la actividad por su nombre. Los QR numéricos anteriores siguen
  abriendo la actividad original. No se incluyen anotaciones, respuestas ni códigos de aula.
- **Laboratorio**. [La red en clase](https://live-blocks.polarzero.dev/?demo=1&learn=network&lang=es)
  reparte siete papeles. La cartera propone una tarifa, tres nodos eligen políticas y conexión,
  dos mineros forman propuestas y la tienda decide si espera. El ganador es aleatorio con
  potencias iguales. El taller comprueba si hay pago confirmado, gasto doble o un pago omitido.
  También hay un canal Lightning simplificado, seguridad, unidades, RBF y CPFP, orden de un pago,
  construcción de bloques y [nueve bloques históricos](https://live-blocks.polarzero.dev/?demo=1&learn=timeline&lang=es)
  de 2020, 2023 y 2024. Los datos agregados proceden de mempool.space y se incluyen en el sitio.

#### Cómo organizar la clase

Elige 30, 45 o 60 minutos en **Guion**. Cada opción cambia las actividades disponibles.
Los tiempos incluyen resolver en parejas, contrastar datos y explicar el resultado.

| Actividad | Tiempo | Planes |
|---|---|---|
| Apertura con una pregunta | 3 min | Todos |
| Explicación con ejemplos | 6 min | Todos |
| Laboratorio y predicción | 8 min | Todos |
| Ejercicio en parejas | 9 min | Todos |
| Experimento y reto en equipo | 15 min | 45 y 60 min |
| Debate y reto en equipo | 15 min | 60 min |
| Cierre y comprobación | 4 min | Todos |

En un tramo de 15 minutos, dedica 3 a la predicción, 8 al reto y 4 a contrastar los razonamientos.
Después de la primera respuesta, **Reto en equipo** presenta dos condiciones distintas en la
pizarra. Cada equipo trabaja un lado y defiende su resultado antes de pulsar **Comparar resultados**.
Los ejercicios abiertos también pueden resolverse de forma individual y sin abrir una sala.

#### Taller de la mempool

[Empezar en vivo](https://live-blocks.polarzero.dev/?learn=work-mempool&lang=es) o
[ensayar con una simulación](https://live-blocks.polarzero.dev/?demo=1&learn=work-mempool&lang=es).
En la pizarra localiza el pago P y compara las dos piezas del segundo paso. En el paso 3, pulsa
**Actividad** para abrir la mempool.
En **Explicar**, pulsa **Fijar**, cambia de tarifa a antigüedad y abre **Predecir el bloque**. La predicción
elige dos piezas de la misma captura. El resultado solo se contrasta con un bloque sucesor
verificable de la misma fuente. Si no llega a tiempo, usa **El último hueco**. Vuelve al guion
para probar dos niveles de demanda sin perder la captura. En el [reto de los dos nodos](https://live-blocks.polarzero.dev/?demo=1&learn=work-mempool&lang=es#practice-60-6-team),
tacha los pagos del bloque en cada lista. Compara cuántos quedan y cuáles comparten los nodos.
En **Practicar**, la captura se fija automáticamente. **Predecir el bloque** usa las mismas
piezas A y B que se ven en la pizarra. La elección se mantiene en ese dispositivo mientras
se conserva la pareja. **Nueva muestra** descarta la predicción y vuelve a fijar la imagen.
Para abrir una votación del aula, cambia a **Explicar**. Al reanudar el directo se descarta la predicción.

#### Aula compartida opcional

El QR de **Compartir ejercicio** abre una práctica independiente. Para votar, selecciona
**Aula compartida → Crear sala** o **Invitar al grupo** desde una actividad. Proyecta ese QR y
pide a los participantes que pulsen **Entrar en la sala**. El profesor puede cambiar de reto
sin repartir otro enlace. Los papeles se eligen voluntariamente. El voto es consultivo y el
docente toma la decisión en el simulador. Hay un voto por conexión y ronda, con un máximo
de 60 participantes, además del docente. Durante una votación abierta cuentan las conexiones
activas. Si te desconectas en esa fase, vuelve a entrar con la invitación y vota de nuevo.
Los papeles se eligen en el dispositivo. En la simulación se ven por separado los votos y
las conexiones totales. Al cerrar un reto o verificar una predicción, se fija el recuento
de esa ronda, aunque alguien salga. Se puede volver a mostrar el QR sin reiniciar el reto.
Quien tenga el enlace puede entrar mientras haya plazas y la sala siga abierta.
No sirve para exámenes vinculados a una identidad.

El enlace de invitación lleva un código aleatorio en el fragmento. El cliente lo retira de la
barra al abrirlo y lo usa en la negociación del canal con este mismo origen. Los controles
del profesor pertenecen a la conexión que creó la sala. Se pide confirmación al salir de la
pizarra, y se solicita al navegador que avise antes de recargar. El aviso depende del navegador.
Al perder o cerrar esa conexión, abandonar la
pizarra o llegar a dos horas, la sala termina. Para cursos largos abre otra sala en la sesión
siguiente. Si no se dispone de servidor, las actividades funcionan en una sola pantalla.

### Aprender con una pizarra

Abre **Aprender** y pulsa **Ver los talleres**, o busca **Pizarra interactiva** en Herramientas.
[Explicar desde cero](https://live-blocks.polarzero.dev/?learn=class&lang=es) empieza con
una pregunta, «¿Qué es la mempool?». Sigue el pago de Ana a Leo y resuelve otros casos en 18 escenas. También
puedes [ensayar con una red simulada](https://live-blocks.polarzero.dev/?demo=1&learn=class&lang=es)
o [abrir la práctica individual](https://live-blocks.polarzero.dev/?demo=1&learn=intro&lang=es).

Abre **Temas** desde las opciones del taller para elegir un capítulo, un laboratorio o la vista en vivo. Puedes saltar a una pregunta
concreta y volver a la actividad que dejaste abierta.

| Tema y enlace a su práctica | Pregunta para el grupo | Clase de 60 min | Clase de 90 min |
| --- | --- | --- | --- |
| [La mempool](https://live-blocks.polarzero.dev/?demo=1&learn=intro&lang=es) | ¿Qué se puede saber por el tamaño de un cuadro? | 0–5 | 0–10 |
| [La cartera](https://live-blocks.polarzero.dev/?demo=1&learn=wallet&lang=es) | ¿Qué diferencia hay entre firmar y enviar? | 5–10 | 10–20 |
| [Nodos y reglas](https://live-blocks.polarzero.dev/?demo=1&learn=rules&lang=es) | ¿Qué diferencia hay entre una copia y un segundo gasto? | 10–20 | 20–30 |
| [Comisiones](https://live-blocks.polarzero.dev/?demo=1&learn=fees&lang=es) | ¿Quién recibe menos si aumenta la comisión? | 20–30 | 30–45 |
| [Red congestionada](https://live-blocks.polarzero.dev/?demo=1&learn=demand&lang=es) | ¿Puede crecer la lista aunque se minen bloques? | 30–35 | 45–55 |
| [Minería](https://live-blocks.polarzero.dev/?demo=1&learn=mining&lang=es) | ¿Basta con resolver la prueba de trabajo? | 35–45 | 55–70 |
| [Confirmaciones](https://live-blocks.polarzero.dev/?demo=1&learn=chain&lang=es) | ¿Qué pasa si el nodo elige otra rama? | 45–50 | 70–80 |
| [Privacidad y pruebas](https://live-blocks.polarzero.dev/?demo=1&learn=evidence&lang=es) | ¿Qué se puede afirmar sobre un pago y su destinatario? | 50–60 | 80–90 |

Cada tema propone **dos variantes** para discutir. Los ejemplos de la primera guía se conservan en **Casos de la guía impresa**. Pulsa **Reto** al terminar la última escena
o **Reto en dos rondas** en el índice. Después de acertar, pulsa **Siguiente** para practicar otra variante. **Ver cifras** permite abrir las cuentas en
las escenas de comisiones.

En **Explicar**, abre **Guía docente** para elegir una pregunta, una respuesta o una actividad
por parejas. Con **Dibujar** puedes señalar o anotar la escena. En **Practicar** hay pistas y
reintentos. Las acciones se pueden hacer con botones y teclado. El dibujo tiene una descripción
que cambia con el ejercicio. **Opciones** permite ampliar el texto, compartir por QR y proyectar
a pantalla completa.

El **Plan de clase** de **Temas** u **Opciones** incluye recorridos de 15, 30, 60, 90 y 120 minutos y un curso de 4, 5 o 6 horas. La tabla anterior describe los dos planes centrales. En **Guía docente →
Tiempo de este tema** se desglosan los minutos de explicación, taller y reto. Son orientativos.
Al final de un tema puedes abrir el taller sugerido y usar **Volver al tema** para recuperar
la pizarra. La clase larga incluye una visita al directo y actividades por parejas. Todos los
talleres se pueden abrir también desde el índice, independientemente del plan elegido.

La [guía imprimible en español](aula.pdf) incluye los ocho temas, actividades, respuestas
razonadas en la página 10 y dos hojas de trabajo para las parejas en las páginas 11 y 12.

| Actividad | Qué se puede hacer en clase |
| --- | --- |
| [Mempool en vivo](https://live-blocks.polarzero.dev/?learn=live&lang=es) | Fijar una muestra, comparar dos pagos, ampliar una pieza y cambiar entre tarifa y antigüedad. |
| [Dos nodos](https://live-blocks.polarzero.dev/?demo=1&learn=nodes&lang=es) | Ver cómo se propaga un mismo pago entre dos nodos. |
| [El último hueco](https://live-blocks.polarzero.dev/?demo=1&learn=fit&lang=es) | Votar por A o B, ver llegar C y comprobar quién se confirma. |
| [Arma el bloque](https://live-blocks.polarzero.dev/?demo=1&learn=build&lang=es) | Llenar 400 vB con una pieza grande o dos pequeñas y comparar comisiones. |
| [La red se llena](https://live-blocks.polarzero.dev/?demo=1&learn=traffic&lang=es) | Cambiar demanda y tarifa de un pago por separado y observar nueve plazas. |
| [Huellas de un pago](https://live-blocks.polarzero.dev/?demo=1&learn=privacy&lang=es) | Identificar una dirección reutilizada y distinguir una pista de una identidad. |

La muestra de la izquierda puede incluir transacciones de la propuesta de la derecha.
Una misma letra en ambas vistas indica el mismo pago, aún sin confirmar. **Fijar** conserva
la escena, incluso si se mina un bloque mientras explicas. Al tocar una pieza o dibujar sobre
el directo también se fija la escena. Usa el puntero, el lápiz o el resaltador y pulsa
**Volver al directo** para dejar la captura. **Llegó un bloque** permite contrastar la
propuesta con el bloque siguiente cuando los datos están completos, proceden del mismo
servidor y se conserva la continuidad de la cadena. Una pieza que deja de verse en la
muestra puede seguir pendiente.

La historia y los talleres simplifican el trabajo de los mineros y las reglas de los
nodos. Sus resultados sirven para discutir decisiones en clase. El QR individual se genera localmente
y abre el ejercicio del taller o el inicio del tema del curso. Desde el directo abre *El último hueco*.
Cada dispositivo avanza por su cuenta. El enlace indica simulación, actividad e idioma y puede
indicar nivel, duración, paso y ronda. Al cerrar la pizarra se descartan capturas, elecciones y
anotaciones. Solo se recuerda el último taller, su posición, duración, idioma y modo hasta recargar la página. La app sigue recibiendo los datos de la vista subyacente. Antes de proyectar
conviene silenciar las notificaciones del sistema.

### La escena del Explorador

- **Mempool** (izquierda; arriba en móvil): el contenido estimado del **próximo bloque**, ordenado
  por fee y pegado al bloque. Una línea de corte lo separa de la **cola**, que queda detrás, más
  tenue: lo que entra está siempre a un lado y lo que espera al otro. Al fondo, cuántas txs más
  esperan y a cuántos bloques equivalen (dato real de `/api/mempool`, no cuadrados inventados).
- **Llegadas**: cada tx nueva cae a la profundidad que le toca por fee con un destello de su color.
  El feed «ENTRANDO» da el ritmo (tx/s) y las últimas txs; las ráfagas se agrupan en una fila «+N».
- **Pasar por una tx** (o señalarla con el teclado): fee rate, tamaño, importe, comisión en sats (y en
  USD si el servidor da precio), dónde está y, si espera, **cuándo podría confirmarse**: «≈ 10 min de
  media» si va en el próximo bloque, «≈ 30 min · bloque +3» si va más atrás, o «+N bloques · sin hora»
  más allá de lo estimado. Siempre marcado como *estimado*: sale de los próximos bloques que la
  página ya tiene (ninguna petición), y un bloque puede tardar un minuto o una hora.
- **Cambios de plantilla** (deltas reales de `track-mempool-block`): se aplican por lotes, uno por
  ciclo. Las que entran en el próximo bloque cruzan el corte y se encienden, las que salen se apagan
  y retroceden, y las sustituidas se disuelven; entre lote y lote el mosaico queda quieto. Un chip
  «↻ +N −M ✕K» lo resume y se desvanece.
- **Bloque** (derecha; abajo en móvil): el último bloque real con su pool y nº de txs (fees y mediana,
  en el tooltip). El tiempo desde el último bloque corre en la cabecera, junto a la altura, y no se
  repite; un bloque anterior sí dice hace cuánto. Al llegar uno nuevo: destello, vuelo de las txs que estabas viendo
  y sello «✓ SELLADO».
- **En el móvil** (de pie) manda el mosaico. La cabecera va en una sola fila, con cualquier alto (también
  un iPhone grande con la app instalada): logo, la altura con su reloj, el fee del próximo bloque, la lupa
  y el menú. El ⚙ queda en el menú («⚙ Ajustes») y «En ~1 h», en «¿Cuánto pago?» (con «~30 min» y «Sin
  prisa»); Entrada, Halving, Sats por $ y el nº de txs del mempool siguen en «Pulso de la red» y «Mempool
  en el tiempo». La cadena va sin título y con tarjetas de dos líneas, y bajo ella la barra de inicio del
  iPhone se queda con 22 px en vez de 34. El cubo del bloque cede lo justo para que el mosaico suba un
  salto de escala (va a medios píxeles físicos) y el próximo bloque entero siga cabiendo, y mide un
  salto justo del bloque (sin franja vacía debajo). En la app instalada en un iPhone 15 Pro Max (430×873)
  el mosaico pasa del 28 % al 34 % del alto. Con menos de 700 px de alto (un iPhone en Safari, un SE),
  además, la fila «ENTRANDO» no sale: el mempool pasa del 40 % del alto visible. El modo pantalla y
  `?overlay=1` no cambian.
- **Cadena** (pie): próximos bloques estimados (+3 +2 +1) → ahora → bloques confirmados. Clic en uno
  confirmado para verlo; «⟲» para regresar al último. Con `←` `→` (o ‹ › junto a la altura) pasas de
  bloque en bloque, también más atrás de los que hay en la tira.
- **Informe del bloque** («Informe» o `i`). Junto al mosaico aparecen el pool, la hora, la ocupación,
  la tarifa mediana y los accesos a Repetir y Comparar. Elige una columna del gráfico de tarifas o
  una marca **RBF**, **CPFP** u **OP_RETURN** para ver las tres transacciones más grandes del grupo.
  El gráfico cuenta transacciones y excluye la coinbase y los datos incompletos. Las marcas pueden
  coincidir en una misma transacción. El informe indica la cobertura si solo se conocen algunas.
  Para quitar el filtro, toca de nuevo el botón activo o pulsa `Esc`. Un clic en el pool resalta sus
  bloques recientes. Más abajo puedes consultar la recompensa, el tamaño virtual y la verificación.
- **Privacidad de una transacción**. Los filtros usan los datos ya cargados. Fuera de la demo y de
  la vista discreta, el escudo del informe o de la lista abre el análisis de esa transacción.
  Abrir la ficha puede consultar su txid al servidor de datos. El navegador calcula los indicios,
  su nivel de confianza y las entradas y salidas afectadas. «Ver evidencia» amplía las limitaciones
  de cada indicio. Volver conserva el filtro, la posición y la selección A/B en la lista.
- **Ver cómo se llenó** (en el Informe): repite en el cubo la llegada de las txs del bloque, unas 30
  veces más deprisa, por la hora en que el servidor vio cada una (las que llevaban más de 20 minutos
  esperando entran al principio y la coinbase al final). Si la reconstrucción dejaría más de dos
  segundos sin entradas, se acortan las pausas y se reparte el 60 % del tiempo entre las piezas para que las ráfagas
  se vean mejor. La barra indica «por llegada · pausas breves».
  La repetición instantánea de la escena observada conserva sus tiempos. Si las horas faltan o son dudosas,
  entran por fee y se dice («orden por fee»). Con pausa, barra para moverse y `Esc` para salir. No
  pide nada: usa el resumen del bloque ya cargado. Con «reducir movimiento» no arranca sola.
- **Verificar este bloque** (al pie del Informe): no confíes, verifica. Al pulsarlo —y solo entonces—
  se piden el encabezado del bloque (80 bytes) y su lista de txids, y **tu navegador** hace las cuentas:
  1. el doble SHA-256 del encabezado es el id del bloque;
  2. ese hash no supera el objetivo que sale del campo `bits` (prueba de trabajo);
  3. la raíz de Merkle recalculada con los txids es la del encabezado;
  4. el encabezado apunta al bloque anterior que tienes cargado.

  Cada línea sale con ✓, ✗ o «–» (no se pudo: el servidor no dio ese dato, o el bloque anterior no
  está cargado). Lo que **no** hace: validar firmas, scripts, importes ni el resto de reglas de
  consenso, ni saber si esa es la cadena con más trabajo. Eso lo hace un nodo. En modo demo no aparece.
- **Vídeo de 10 s** (Herramientas → Compartir): graba la escena —mempool y bloque, con una franja al
  pie que dice qué se ve, la fecha y el dominio público— y te deja descargarla. Todo en tu
  navegador (`canvas.captureStream()` + `MediaRecorder`): no se sube ni se guarda nada, y el servidor
  al que estás conectado no aparece. MP4 o WebM según lo que sepa grabar el navegador (si no sabe, la
  opción no sale), como mucho 30 fps y 1080p. Depende del navegador: está probado en Chromium; en
  Safari y Firefox el formato y la calidad pueden variar. Cuenta atrás a la vista y botón «Parar». Con la
  pantalla bloqueada no se graba.
- **Grabar el próximo bloque.** Selecciona el formato vertical (9∶16) o panorámico (16∶9).
  La app reserva la primera llegada aunque sigas leyendo otro bloque y dibuja una tarjeta
  independiente con altura, leyenda, hora y la indicación de demo cuando corresponde.
  No incluye los datos de los pagos seguidos. Si el navegador carece de grabación, ofrece
  una imagen PNG. Mantén la pestaña visible para que termine la grabación.
- **Copiar diagnóstico** (Herramientas → Ajustes): copia al portapapeles un texto para pedir ayuda
  —versión, tipo de servidor (por defecto, público o «propio», sin su dirección), estado y latencias,
  pantalla, opciones y navegador—, y seis líneas para depurar sin cable (`Touch`, `Touch ev`, `Page`,
  `Viewport`, `Scene`, `WS`: si `touch.js` llegó, cuántos toques y cuáles se quedó la escena, qué hizo el último gesto, qué
  había bajo el primer dedo; fuera del lienzo, dónde fue el último toque y quién se lo quedó —una hoja, el
  tirón de recarga o el navegador—, si la página intentó ampliarse y cuántas veces se cerró o volvió una
  hoja; los márgenes seguros que da el sistema (`sa=` arriba, derecha, abajo, izquierda), la ventana, la
  pantalla, el `visualViewport`, si es la app instalada y lo que miden la cabecera, la leyenda, el lienzo y la
  cadena; si la escena pinta y le llegan txs; y del WebSocket solo cifras: intentos, aperturas, cierres y pérdidas, el código del
  último cierre y hace cuánto pasó cada cosa). Sin datos personales: ni tu servidor,
  ni las txs que sigues, ni lo que has buscado, ni tus direcciones o carteras. No pide nada.
- **Modo aprender** (Herramientas → Ver → Aprender; apagado por defecto): un «?» pequeño junto a
  cada rótulo clave (altura, mempool, vB, próximo bloque, halving, cola, bloque, sat/vB, corte,
  próximos y confirmados). Al tocarlo o enfocarlo sale una frase de 14 palabras como mucho, y un
  «Más» con otra. En la vista de una tx, el «qué significa» y el «qué puedes hacer» de cada hallazgo
  de privacidad quedan a la vista. El **Glosario** (mismo sitio) reúne los 27 términos, incluida la
  jerga de la ficha de una tx (reutilización, cambio, coinjoin, PayJoin, Stonewall, RBF, CPFP,
  SegWit/Taproot, OP_RETURN). Todo son cadenas cortas (menos de 4 KB, vigilado por un test), sin
  red; apagado, no deja nada en la página.
- **Copia de seguridad** (Herramientas → Ajustes): «Guardar» descarga un JSON con tus ajustes y las
  txs que sigues; «Restaurar…» lo vuelve a cargar (solo claves conocidas, validadas al leerlas). No
  incluye la dirección de tu servidor, la caché, tus búsquedas recientes, tus direcciones ni tus
  carteras (xpub), y no sale de tu equipo.
- **Sonido** (Herramientas → Ajustes → Sonido; apagado por defecto): una campanada grave y larga
  cuando se mina un bloque; un arpegio de cristal que sube y brilla, lo más alegre y lo más largo,
  cuando se confirma una tx que sigues; dos notas de madera con los hitos (y las alertas de fee), y un
  destello discreto, que cambia un poco cada vez, con los cometas (si están encendidos). Es una
  sola familia (instrumentos golpeados en re mayor pentatónico, con una sala corta), sintetizada en el
  navegador (Web Audio), sin archivos ni red. Está hecha para el altavoz de un móvil: casi toda la
  energía entre 500 Hz y 4 kHz (en casi todos los avisos, más de la mitad entre 1 y 4 kHz, donde el
  altavoz rinde y el oído es más sensible), nada por debajo de 440 Hz ni por encima de 5 kHz; la
  campana suena grave sin graves porque sus parciales son armónicos de un re3 que no suena (el
  «fundamental ausente»). Suena fuerte sin subir el pico: ataque rápido, unas décimas de sostén y
  dobletes que «florecen» justo después del golpe dejan el pico solo 3,5–5 dB por encima de la
  sonoridad (con el volumen Normal y un altavoz de móvil de modelo: bloque, tu tx y la prueba ≈ −10
  LUFS momentáneos, hito ≈ −13, cometa ≈ −21; picos hacia −5 dBTP). Un limitador deja los picos por
  debajo de −1 dBTP aunque coincidan varios avisos, y entonces manda el más importante
  (tu tx > bloque > hito > cometa): un cometa no suena encima de un bloque, lo menos importante baja,
  tu tx espera a que se oiga la campana y nunca hay más de 3 a la vez. Un mismo aviso no se repite
  antes de 1,5 s (bloque), 2 s (hito) o 4 s (cometa), y nada suena con la pestaña oculta (salvo tu tx
  confirmada, si no salió notificación). Al encenderlo suena la muestra y se comprueba que de verdad
  sale señal. Los navegadores no dejan sonar a una página hasta que la tocas: tras recargar, si el
  sonido está encendido pero bloqueado, una pastilla «🔇 Toca para activar el sonido» lo dice (y
  cualquier toque o tecla lo activa).
- **Estilos de sonido** en ⚙ Ajustes → Sonido → Estilo. Hay cinco opciones,
  con los mismos cinco avisos y la misma escala, para que elijas el que mejor te suene. Lo de arriba es
  el **Clásico**, que no cambia. **Marimba**: notas de madera, cálidas; el bloque son tres notas que
  suben (re, la, re) y un acorde de re mayor que se abre y se queda sonando, y tu tx, el mismo acorde
  arpegiado deprisa con un eco. **Calma**: acordes que se abren despacio, sin golpe, y se apagan solos;
  en el bloque, un acorde en suspenso que resuelve en re mayor (con la tercera en afinación justa: el
  acorde queda quieto) y un destello arriba. **Mínimo**: toques cortos y secos (toc, toc y una nota
  breve), a menor volumen. **Ambient** acompaña el bloque con un acorde abierto de re. Si activas
  **Al encajar**, cada grupo suena en la posición de la pieza que llega. Las piezas grandes suenan
  más graves y el volumen varía con el flujo. En estos cuatro estilos el bloque es el aviso
  principal y tu tx es más corta y 1–3,5 dB más ligera; el hito es breve y el cometa, discreto, como en
  el clásico. Son más graves y redondos (notas de 590 Hz a 1,8 kHz, casi nada por encima de 4 kHz) y
  siguen hechos para el altavoz de un móvil (más del 90 % de la energía entre 500 Hz y 4 kHz; solo el
  bloque de «Calma» lleva un re grave, flojo, que da cuerpo con auriculares). Al elegir un estilo suena
  su bloque. Todo sigue sintetizado en el navegador, sin archivos ni red, y pasa por la misma salida
  (sala, limitador, techo de −1 dBTP). Las mediciones de Clásico, Marimba, Calma y Mínimo en Chromium, WebKit y Firefox cubren cada
  estilo × aviso × volumen (84 renders en cada uno): pico por debajo de −1 dBTP, sin continua, empiezan
  y acaban en cero y en Normal ninguno llega al limitador (en Firefox, el bloque de «Calma» lo roza:
  0,2 dB); con el altavoz de móvil de modelo, el bloque queda en ≈ −10 LUFS momentáneos (clásico), −12
  (marimba y calma) y −17 (mínimo). De paso, en Firefox los avisos ya no pierden el ataque (su
  compresor se rehacía al cambiar de mono a estéreo y tardaba 0,13 s en dar su ganancia: el clásico
  salía con el golpe flojo; ahora le entra siempre una señal estéreo que no se oye, y suena igual que
  en los otros dos).
- **Ajustes** (el ⚙ de la cabecera, o «⚙ Ajustes» en Herramientas): una sola pantalla con todo lo
  que se configura, por secciones. **General**: Servidor (abre su diálogo), Idioma, Tema, Color,
  Paleta, Contraste y Hora. **Sonido**: No / Sí y, plegado bajo «Estilo, volumen y prueba»,
  **Al encajar** (`lb.landings`, apagado de inicio) añade un toque suave a las llegadas y a la
  reconstrucción. Deja al menos tres segundos entre toques y cede ante los avisos. Después de tres
  minutos de actividad el mínimo sube a cinco segundos y después de diez, a ocho. Se silencia
  en segundo plano, en vista discreta, con ahorro de energía o con movimiento reducido.
  **Estilo** Clásico / Marimba / Calma / Mínimo / Ambient (`lb.snd`, ver arriba), **Volumen** Bajo / Normal /
  Alto (`lb.vol`; −10 dB, 0 y +5 dB, para todos los avisos; en Normal un aviso suelto no llega al
  limitador, así que Alto suena de verdad 4–5 dB más, y sin pasar de −1 dBTP), **Escuchar** (Bloque,
  Tu tx, Hito y Cometa suenan tal cual, también con el sonido apagado; no lo enciende), «Probar
  sonido» (mide la señal de salida sin cambiar si los avisos están encendidos) y, en iPhone, «Con el iPhone
  en silencio: Calla / Suena» (`lb.ring`, donde Safari lo permite). **Avisos**: el control de tres
  niveles (siguiente punto), **Pantalla encendida** (`lb.wake`, apagado por defecto: mientras
  esperas una tx y la página está a la vista, la pantalla no se apaga; gasta batería), «Qué sale y
  quién lo ve» (tres líneas; a un toque, «Más detalle», «Qué guarda de mí» y «Borrar del relé») y «Tu
  propio servidor de avisos». **Escena** reúne Modo ambiental nocturno, Hitos, Cometas, Cámara y Calidad gráfica. **Datos**:
  copia de seguridad y «Borrar mis datos locales» (pide un segundo toque). **Carteras**: el
  interruptor de *Carteras (xpub)*, apagado por defecto. **App**: Cómo leerlo, Recargar, Copiar
  diagnóstico, Instalar app y la versión. Cada ajuste se encuentra también escribiendo su nombre en
  el filtro de Herramientas.
- **Avisos**: un solo control con las mismas tres palabras en Ajustes y en *Siguiendo*
  (*Direcciones* enlaza a él): **Apagados · Con la app abierta · También cerrada**. «Con la app
  abierta» pide el permiso de notificaciones y avisa mientras la página siga viva (`lb.notify`).
  «También cerrada» añade el aviso por push de cada tx que sigas (`lb.notify` + `lb.pauto`): la
  primera vez enseña qué sale y espera a «Activar»; después, un toque. Bajar de nivel quita tus txs
  del servidor de avisos. El panel indica el destino y el estado del permiso. «Probar en este
  dispositivo» comprueba los avisos locales. Cuando hay transacciones con aviso activo,
  «Probar el relé» envía una prueba sin txid por el servicio push. Al tocar un aviso genérico
  se abre la sección correspondiente. Con detalles puede abrirse la transacción concreta.
- **Sonido** permite añadir una firma de cinco notas derivada del hash del bloque. Puedes escucharla
  también desde el informe aunque los avisos estén apagados. Ambiente y Movimientos siguen las
  entradas y salidas de la plantilla, con prioridad para los pagos. Noche reduce 12 dB y silencia
  la escena y los cometas. Solo pagos limita el sonido automático a las confirmaciones seguidas.
  Las cinco opciones están apagadas al inicio y se sintetizan de forma local.
- **Hitos**: cuando un bloque tiene algo especial lleva un rombo ◆ en su tarjeta de la tira, una línea
  en el informe y, al llegar, una nota breve: altura redonda (cada 1.000), ajuste de dificultad (cada
  2.016), halving y su cuenta atrás (faltan 1.000, 100, 10, 1), bloque vacío, o récord claro entre
  los recientes («el más caro de los últimos 15 bloques»: solo se compara con los que hay en memoria,
  y así se dice). Sale de la altura y de cifras que ya se tienen: no pide ni guarda nada. Se apagan
  en Herramientas → Ajustes → Escena → Hitos. La pantalla bloqueada los omite.
  Al minarse, el halving, el ajuste de dificultad, los récords recientes y los bloques
  excepcionales tienen un rótulo de siete segundos. El modo ambiental, el ahorro y
  el movimiento reducido omiten la animación adicional.
  Con el mismo interruptor, y solo cuando el bloque llega **en vivo** (nunca al abrir la página ni en
  la demo), una nota si viene **casi vacío** (menos del 35 % del peso máximo), **muy tarde** (más de
  60 min tras el anterior) o **muy pronto** (menos de 60 s), con una frase que explica por qué es
  normal. Una por bloque; si el bloque ya tiene un hito, manda el hito. Los tiempos son los que
  declaran los propios bloques.
- **Cometas**: cuando entra una tx que se sale de lo normal —paga 20 veces la mediana del próximo
  bloque (y al menos 10 sat/vB) o pesa 100 kvB o más— cruza el mempool una estela fina hasta su
  hueco y una nota lo dice («Entra a 311 sat/vB: ×31 la mediana del próximo bloque»). Como mucho una
  por minuto y solo con txs reales: en la demo no hay. Con «reducir movimiento» no hay estela, solo
  la nota. Se apagan en Herramientas → Ajustes → Cometas; con la pantalla bloqueada no salen.
- **Comparar dos bloques** (en el informe, «Comparar con otro bloque…», o en Herramientas): el que
  miras frente a otro, con sus dos mosaicos en la misma escala de color, sus cifras y lo que cambia
  escrito en palabras («6.103 txs menos», «2,5 sat/vB más cara»), no solo con color. Abrirlo no pide
  nada: se compara con lo que ya hay en memoria. Si eliges un bloque que no está (flechas o su
  altura), sus cifras son una sola petición al servidor; su mosaico es otra descarga y solo se hace
  si pulsas «↓ Mosaico». «Copiar enlace» da `?block=A&vs=B`: las dos alturas y nada más, nunca el
  servidor. En móvil va apilado; con la pantalla bloqueada no se abre.
- **Cabecera**: altura y tiempo desde el último bloque, mempool, ritmo de entrada, fee para el próximo
  bloque y para ~1 h, bloques hasta el halving y sats por dólar (*Moscow time*) si el servidor da precio. Los detalles
  están en los tooltips. Una cifra de fee que cambia se enciende un instante (naranja si sube, verde si
  baja), y el lema bajo el nombre cede unos segundos su sitio al último evento: bloque minado, salto
  de fee de un 25 % o más, cambio de nivel del mempool o media hora sin bloque.
- **Pestaña viva**: el título lleva altura y fee («#978.742 · 3,5 sat/vB»), con «⛏» delante si llegó
  un bloque mientras no mirabas. El icono usa cuatro colores según el ritmo del mempool.
- **Tendencia de la fee**: una flecha ▲▼ junto a «Tarifa est.» si se ha movido un 10 % o más
  frente a hace ~10 min y, en pantallas anchas, la última hora en una línea y un anillo con lo que
  llevamos de la época de halving. Sale de lo que la página ya ha visto: no pide nada.
- **Pulso de la red** (Herramientas → Acciones): *¿está barato?* (dónde cae el corte del próximo
  bloque frente a la última semana, con la resolución del histórico del servidor: tramos de 1 sat/vB),
  ritmo de los últimos bloques y cuánto se desvía de los 10 min, próximo ajuste de dificultad
  estimado, halving y el mínimo para entrar en el mempool del nodo (con aviso si está purgando), y
  **Quién mina**: el reparto de los bloques de las últimas 24 h por pool (barra, % y nº de bloques;
  los cinco primeros y «otros»). Solo dos partes piden algo, una vez y al abrir la vista:
  «¿está barato?» (`/api/v1/statistics/1w`) y «Quién mina» (`/api/v1/mining/pools/24h`); si el
  servidor no da alguna (o guarda menos de un día de histórico), esa parte no aparece. Lo demás llega
  ya por el WebSocket.
- **¿Cuándo me conviene enviar?** (Herramientas → Acciones, junto a Pulso): el patrón de la fee de
  los bloques recientes por **día de la semana y hora**, en tu zona horaria (o en UTC si tienes
  activado `lb.utc`). Un mapa de calor de 7 × 24 en los colores de la escena (también con la paleta
  para daltonismo, contraste alto y colores forzados), cada casilla con su cifra para lectores de
  pantalla y navegable con flechas, y debajo **«Ver como tabla»** con las mismas cifras. Arriba, en
  palabras: «Las horas más baratas suelen ser entre las 02:00 y las 05:00; por días, los domingos»,
  con cuánto más barato y la franja más cara; luego **la mejor ventana de 3 h de las próximas 24 h**
  según ese patrón y, al lado, **la fee de ahora** frente a lo habitual a esta hora, con un botón a
  «¿Cuánto pago?». Es un patrón, no una garantía: lo que pagas lo decide la cola de ahora, y así lo dice.
  - **De dónde sale**: una petición, `GET /api/v1/mining/blocks/fee-rates/1m`, al servidor que estés
    usando y solo al abrir la vista. Devuelve la mediana de fee de los bloques en tramos de 30 min del
    último mes (~1.350 puntos, ~200 KB); hace falta un mempool con los bloques indexados (el servidor
    del autor tiene ~11.500, unos 80 días). Esas medianas llegan **redondeadas a enteros** (sat/vB), así
    que la cifra típica de cada casilla es la mediana de datos agrupados (cada entero cubre su medio
    sat/vB) y «<0,5» quiere decir menos de medio sat/vB.
  - **Cuánto**: «4 semanas» (por defecto, ~4.000 bloques, cada casilla junta ~4 días) o «1 semana»
    (cada casilla es un solo día: se avisa). Con menos de 3 días de datos dice que no hay bastante en
    vez de sacar un patrón; con menos de dos semanas no compara días; y si la diferencia es pequeña
    (menos de un 10 % por horas, un 12 % por días), dice que no hay un momento claramente más barato.
  - **Qué no hace**: no lleva txid, dirección ni nada tuyo (es una cifra pública, igual para todos); no
    pregunta a ningún otro servidor si el tuyo no la da (lo dice); si falla por red o 5xx reintenta
    una vez; se guarda solo en memoria (6 h) y nada en `localStorage`.
- **Tira de bloques**: cada tarjeta confirmada dice cuánto se llenó el bloque y lleva un punto con
  el color de su pool (estable por nombre; ocho tonos que se distinguen con daltonismo).
- **Asistente CPFP** (vista de una tx que no entra en el próximo bloque, en «¿Y si sube la fee?»):
  lo que debería pagar una hija de ~140 vB para que el conjunto llegue a la fee elegida. Cálculo
  local; no firma ni envía nada.
- **Termómetro de congestión**: una regla fina en el borde izquierdo del mempool que sube con los
  bloques de cola (escala logarítmica; las muescas son los tres umbrales). No sale en móvil.
- **Ventana flotante** (Herramientas → Ver; solo donde el navegador tiene *Document
  Picture-in-Picture*, hoy Chromium de escritorio): altura, reloj del último bloque, fee y nivel del
  mempool en una ventanita siempre encima. No pide nada a la red.
- **Color**: escala logarítmica de 0,1 a 100+ sat/vB (índigo → magenta → naranja → amarillo). La
  leyenda marca el corte del próximo bloque y la fee de la tx bajo el cursor, y es **interactiva**:
  pasa, arrastra o toca la barra (o usa las flechas con el foco en ella) y se resaltan las txs de
  ese tramo de fee, con su recuento; «Restablecer» o `Esc` lo quita. Pasar por una tarjeta de
  «Próximos» resalta las txs de ese bloque. La escala nace **adaptativa** en todos los modos: el degradé
  se reparte entre las fees que hay ahora en el mempool, para ver matices cuando el mercado está plano,
  y el mismo bloque sale igual se entre por donde se entre. Con **Absoluto** (Herramientas → Ver → Color,
  o `?color=abs`) un color significa siempre lo mismo.
  Cuando el bloque candidato concentra muchas tarifas muy cercanas, esa parte de la escala se amplía.
  Las tarifas iguales mantienen el mismo color base. La leyenda, los filtros y la ficha usan la misma
  escala y muestran más decimales al ampliar. Pulsa «absoluto» o «adaptativo» en la leyenda para
  cambiar de modo. Con menos de 400 transacciones a la vista no hay con qué repartirla y se queda en absoluta.

### Congestión

En **Inmersivo**, bajo el total en espera, un aviso dice en palabras cuánto cuesta entrar y cómo es la fila:
«Entrar es barato · Fila muy larga». Su color es el del precio, y en el Explorador sale solo el precio.
Púlsalo para separar las dos preguntas. El volumen en
MvB dice cuánto espacio está en espera. La tarifa mínima estimada del próximo bloque
indica cuánta competencia hay por entrar. Una cola de 31,9 MvB con un corte de
0,14 sat/vB se describe como **fila larga** y **poca competencia**.

| Ritmo visual | Cola desde | Competencia desde |
|---|---:|---:|
| En calma | 0 MvB | 0 sat/vB |
| Medio | 4 MvB | 8 sat/vB |
| Alto | 12 MvB | 20 sat/vB |
| Máximo | 40 MvB | 50 sat/vB |

Las barras del aviso siguen el precio; la velocidad de las piezas, el mayor de los dos niveles. Si falta
un corte reciente, la tarifa rápida solo orienta el ritmo. El texto avisa de que falta el
corte. Se descartan datos de hace dos minutos o más. Los umbrales son orientativos y
el tiempo hasta una confirmación sigue siendo incierto.

El panel enseña el ritmo de entrada en vB/s y, tras un minuto de observación continua,
el cambio en el volumen y en la tarifa. Si el histograma tiene menos de 90 segundos y
su volumen coincide con el total dentro de un 5 %, muestra el porcentaje de espacio
por debajo de 8 sat/vB. Se usa el histograma ya recibido. El Explorador identifica el
corte con la misma escala.

En el panel puedes recorrer los niveles con las flechas, Inicio y Fin. En la demo también
puedes cambiar la cola simulada con un toque o con `&pressure=0` a `&pressure=3`.
Las ondas y la velocidad se adaptan al ahorro de energía y a la preferencia de movimiento
reducido.

  **Paleta para daltonismo** (Herramientas → Ver → Paleta, o `?palette=cb`): el mismo degradé en azul → verde
  → amarillo, que no cruza rojo con verde y sube de claridad de principio a fin; cambia a la vez la
  escena, la leyenda, las miniaturas, la vista de tx y la imagen para compartir.
- Junto a «MEMPOOL» aparece **CON COLA / SATURADA / EN LLAMAS** según los bloques en cola
  (vsize ÷ 1 MvB) y la fee de corte del próximo bloque.
- Debajo, **una sola línea de estado** y un solo número de cola para toda la página: «32 bloques en
  cola · casi todo paga 0,1–0,15». La segunda parte solo sale si un tramo reúne el 90 % o más de lo
  que espera y el servidor da `fee_histogram` (con el dato que ya hay: no pide nada).
- En el hueco de la cola, bajo «+N txs», la **cola por fee** cuando sí hay reparto que enseñar: una
  barra con lo que espera fuera del próximo bloque, por tramos (`<N`, `≥N` sat/vB) y sus MvB. Solo si
  el servidor da `fee_histogram` en `/api/mempool` (un mempool propio sin backend esplora lo deja
  vacío: entonces no se pinta).
- Junto a «Próximos», una **escalera de fees** con los bloques +4…+N de la cola. El último tramo que
  manda el servidor es el «resto» (todo lo demás junto): se marca como tal y no se le pone hora.

### Vista de transacción

Clic, toque o `Enter` sobre un cuadrado, buscar un txid o abrir `?tx=<txid>`: se abre un panel propio
(lateral en escritorio, hoja inferior en móvil) con el cuadrado de la tx, su fee, su recorrido
(mempool → próximo bloque → cadena), en qué bloque de la cola va y cuánto le falta para entrar,
confirmaciones, y un diagrama «Por dentro» con entradas, salidas y comisión a escala. Se actualiza
sola al cambiar la cola y al confirmarse. `Esc` la cierra; la URL cambia sin recargar. «Compartir»
copia el enlace (ver *Privacidad*).

### Herramientas

Abre **Herramientas** en la cabecera o usa `Ctrl+K` / `⌘K` para buscar una acción.
En PC se abre un panel y en móvil aparece una hoja inferior. Los seis accesos rápidos se
adaptan al dispositivo y a las funciones disponibles. **Acciones** y **Ver** recuerdan la última
pestaña en `lb.tab`. El índice de **Ajustes** permite ir directamente a cada sección.

El filtro admite varias palabras en cualquier orden, con o sin tildes. Prueba «transacciones explorar»
o «relay avisos». Las flechas mueven el foco. `Esc` vuelve de una subvista, borra la búsqueda
o cierra el menú según dónde estés. Al cerrar se recupera el foco de quien abrió el panel.
«Animaciones», «movimiento» y «FPS» llevan a **Ajustes → Escena**. «Compartir» abre
el editor de imagen con Entrar. Si la fila ofrece varias acciones como descargar o grabar,
Entrar enfoca la coincidencia y una segunda pulsación la ejecuta. El botón **↑** vuelve
al inicio de una lista larga. El glosario busca varias palabras dentro de la definición.

Al escribir o desplazarte, la escena reduce brevemente el dibujo de fondo. El reloj,
los datos de la red y la cronología siguen avanzando. La reproducción y la grabación
mantienen su cadencia.

En **Siguiendo**, filtra por confirmaciones y vuelve a **Todas** para exportar, quitar o
vaciar la lista. **Direcciones** permite cargar un archivo desde la lista vacía y vuelve
a pedir consentimiento si editas la dirección. **Tu actividad** separa las novedades
por origen. En **Revisar mi tx** puedes desplegar las direcciones y los identificadores.
Editar la entrada o salir de la revisión descarta el análisis de esa vista.

- **Color**: Absoluto / Adaptativo.
- **Resaltar…** (Ver): atenúa todo menos lo que elijas. Por **tipo** (RBF, CPFP, OP_RETURN) o por
  **espera** (vistas hace +1 h, +6 h o +1 día; en un bloque, lo que esperaron hasta confirmarse), con
  las marcas y la hora que el servidor ya manda en cada tx de la plantilla y de cada bloque: ni una
  petición. Si tu servidor no manda marcas, solo queda la espera (y se dice). O un **tramo de fee**,
  en la leyenda. Uno cada vez; `Esc` o «Restablecer» lo quitan. El tooltip de cada tx dice sus marcas.
- **Pausar la escena** (Acciones, o `P`): lo que llega (txs, cambios de la plantilla, bloques) espera y la
  escena se queda quieta para mirarla; las cifras de arriba y la tira de bloques siguen al día. Un
  aviso «En pausa · +N bloques» con **Volver a lo vivo** la pone al día (el último bloque, con su
  animación; si alguno de los que llegaron entretanto era un hito, su nota sale entonces, con su altura:
  «◆ #979.776 · Ajuste de dificultad…». Igual al volver a una pestaña que estaba oculta). Como mucho
  10 minutos. No se graba vídeo en pausa.
- **Al señalar una tx** (ratón parado casi medio segundo, o flechas del teclado) las demás de su
  panel pierden algo de color, sin oscurecerse; el otro panel no cambia.
  Cuando se mina una tx que sigues, un hilo curvo une unos segundos su sitio en la cola con el del bloque.
- **Lupa**: la rueda del ratón, un pellizco o `+` / `−` acercan el mempool o el bloque (hasta 12×) para
  estudiar una zona; se arrastra para moverse y «1×», `0` o `Esc` la quitan. Los cuadrados se repintan
  a ese aumento (nítidos, no una imagen estirada) y en la esquina un minimapa marca qué parte ves.
  Señalar, abrir, seguir y las flechas funcionan igual. Al llegar un bloque o cambiar de tamaño vuelve a 1×. Un panel
  muy pequeño (menos de ~96 px, como el cubo en un móvil bajo) no se amplía.
- **Con el dedo** el mosaico se maneja como un mapa (la tabla de gestos, en [Buscar y enlazar](#buscar-y-enlazar), tras los atajos de teclado):
  arrastrar un panel entra en la lupa a 2× justo donde está el dedo y ya lo sigue; al soltar en marcha
  sigue un poco por inercia y, si llega al borde, cede unos píxeles y vuelve. Con dos dedos se pellizca
  (el punto entre los dedos se queda quieto) y, soltando casi sin aumento, vuelve a 1×. Un toque sigue
  abriendo la tx al momento: no hay doble toque, para que ese toque no tenga que esperar a nada.
  Mientras hay lupa el «1×» mide 44 px, y la primera vez late dos veces para que se vea por dónde se sale. Con «reducir movimiento» no
  hay inercia ni animaciones: todo cambia de golpe. El lienzo empieza con los gestos del navegador
  (`touch-action:manipulation`) y pasa a los suyos (`touch-action:none`) en cuanto `touch.js` está cargado
  (no espera a un gesto «probado»: en iOS el navegador se llevaba el primer arrastre y nunca llegaba a
  probarse); si `touch.js` no llega o falla, o la página está ampliada por el navegador, se queda con los
  del navegador. En pantallas táctiles,
  «+» y «−» (44 px) acercan y alejan sin ningún gesto. Van dentro del mosaico, justo por debajo de la
  línea del corte, a la derecha: su sitio sale de la geometría real de la escena (`ctlSpot` en `scene.js`),
  así que nunca pisan «PRÓXIMO BLOQUE ▾», «▴ EN ESPERA», la línea, el «1×» ni el minimapa, ni quedan en el
  centro, donde caen los dedos de un pellizco. A los 4 s sin usarlos se quedan en un signo tenue, sin caja.
- **Preferencias** (⚙ Ajustes): **Idioma** (ver abajo), **Calidad gráfica** (en Económica se limita a 30 fps y se omiten la luz del corte y los cometas,
  se enciende solo si el navegador pide ahorrar datos), **Hora** local o UTC para las fechas, y
  **Contraste** alto (texto y bordes más marcados, txs con contorno) y **Cámara** (apagada por defecto:
  al sellarse un bloque nuevo la escena se acerca a él un momento y vuelve; no actúa con «reducir
  movimiento», en modo pantalla ni con algo abierto, y cualquier gesto la corta). También ahí «Copiar diagnóstico»
  e «Instalar app»: en Chrome, Edge y similares, un botón cuando el navegador lo ofrece; en iPhone y
  iPad (Safari), una línea que dice dónde está («Compartir → Añadir a pantalla de inicio»); con la app
  ya instalada no sale. En el menú se encuentra escribiendo «instalar», «añadir a inicio» o «app».
- **Tirar hacia abajo para recargar** (pantallas táctiles): la app instalada en un iPhone no tiene botón
  ni gesto de recarga, así que lleva el suyo. Pon el dedo en la franja de arriba (la cabecera; en el
  móvil, también el rótulo de la leyenda) y baja: sale una pastilla que sigue al dedo, se pone naranja
  con «Suelta para recargar» al pasar el umbral (unos 90 px) y gira al soltar. Si sueltas antes, vuelve
  sola. Qué hace al soltar:
  - **Recarga la página**, pero solo si el sitio contesta: antes le pregunta con una petición `HEAD` a
    esta misma página (mismo origen, sin caché, 4 s de plazo). Sin red o con el sitio caído, recargar
    dejaría la app en blanco y sin forma de volver; entonces no recarga, lo dice («Sin conexión: no se
    pudo recargar») y, si los datos no llegan, hace lo mismo que el botón «Reintentar». Al volver, lo
    que guardaste (`lb.*`) y el último estado siguen ahí.
  - Si la página lleva menos de 8 s abierta no vuelve a recargar (tirar tres veces seguidas no son
    tres arranques contra el servidor): reintenta la conexión si hace falta y nada más.
  - No compara versiones: la recarga ya trae los archivos nuevos.

  No empieza desde la escena (el lienzo es de sus gestos: arrastrar, pellizcar, tocar una tx, deslizar
  entre bloques), ni desde la regla de fee, ni con algo abierto (una tx, Herramientas, un diálogo, el Informe,
  la repetición), ni escribiendo, ni grabando vídeo, ni con un aviso a medio activar o quitar, ni en
  modo pantalla, ni con la página ampliada con dos dedos. Fuera de esa franja el navegador conserva sus
  propios gestos; dentro, mientras tiras, se le quita el suyo para que no haya dos recargas. Con
  «reducir movimiento» la pastilla no baja ni gira: sale quieta y dice «Recargando…». No se anuncia a
  los lectores de pantalla y no es la única forma: ⚙ Ajustes → App → «Recargar la app» sigue ahí.
  Llega con el primer toque (`src/pull.js`, 4 kB): al abrir no pesa, y por eso, si la red se va antes
  de haber tocado nada, el gesto no está (queda «Reintentar» en la franja de «Sin conexión»).
- **Compartir → La escena → Captura PNG**: la escena entera tal como la ves, con sus rótulos y la
  franja del dominio. Se guarda en tu equipo; no se sube.
- **¿Cuánto pago?**: eliges la urgencia (ya, ~30 min, ~1 h, sin prisa) y el tamaño (140, 225, 400 vB
  o el tuyo) y dice cuánto pagar en sat/vB, sats y USD, con las fees que ya recomienda tu servidor.
  Una tx fantasma cae en el mempool donde caería la tuya y la leyenda marca su fee. No pide nada
  nuevo a la red.
- **¿Y si sube la fee?**: en la vista de una tx que hoy no entra en el próximo bloque, un deslizador
  sobre la misma escala de color dice en qué bloque estimado caería pagando más, la espera aproximada
  y cuánto costaría de más (sats y USD); la fee elegida se marca en la leyenda. Es solo un cálculo con
  lo que ya hay en memoria: no pide nada a la red, no firma y no envía nada.
- **Seguir**: en la vista de una tx sin confirmar, «☆ Seguir» la añade a una lista local (máx. 20);
  también desde el buscador: con un txid entero en la caja aparecen «Ver» y «★ Seguir».
  **Siguiendo** (Herramientas → Acciones, o la banda cuando sigues varias) es su panel: una tarjeta
  por tx con su estado (en cola, próximo bloque, atascada, no está, confirmada), dónde va en la cola,
  una espera aproximada, lo que paga frente al corte del próximo bloque y una nota tuya (40
  caracteres, solo en tu navegador). Arriba, las que piden atención. Si lleva más de 3 bloques
  esperando, lo dice y explica RBF y CPFP (con la cifra de la hija si se conoce su tamaño), sin
  prometer tiempos. Al confirmarse la tarjeta no desaparece: pasa a «Confirmada en #N · tras X min»
  con su sello. «Exportar CSV» guarda la lista en tu equipo.
  **¿Y ahora qué?** Cada tarjeta, y la vista de la tx, acaban con una línea de consejo según el
  estado: esperar si entra pronto o va avanzando; las opciones si paga menos que el corte o lleva
  mucho (RBF si lo señaliza, CPFP si no); mirar el monedero si ya no está; y «Listo» con sus
  confirmaciones. Sale de lo que ya se sabe: no pide nada.
  Mientras alguna espera, una banda bajo la cabecera dice cuántos bloques le faltan; al confirmarse
  se celebra. **Avisos → Con la app abierta** (apagado por defecto) pide permiso de notificaciones al
  activarlo y avisa si no estás mirando la página (pestaña oculta u otra ventana delante); si la
  miras, o la notificación no sale, suena el acorde de confirmación (con el sonido encendido) y, si la
  miras en Android, vibra. La primera vez que se concede sale una de prueba. Si el navegador no
  enseña la petición (Chrome y Brave a veces solo ponen una campana en la barra), lo que pediste se
  recuerda y avisa en cuanto lo permitas: candado junto a la dirección → Notificaciones → Permitir; y
  si no suena, revisa «No molestar». Con la pestaña oculta, el título pasa a «★ Confirmada · …» y,
  con la app instalada, el icono lleva una marca. Tocar la notificación abre Siguiendo o, si permitiste detalles, esa tx. **Móvil**: en
  Android funciona con la pestaña abierta (la notificación la muestra `sw.js`); en iPhone y iPad
  solo con la app añadida a la pantalla de inicio (Compartir → Añadir a pantalla de inicio, y
  abrirla desde ahí). Así llega mientras el sistema mantenga la página viva; con la pantalla
  bloqueada el móvil la congela en un rato y lo ves al volver (se comprueba en cuanto vuelves).
  «Pantalla encendida» (⚙ Ajustes → Avisos) ayuda mientras esperas.
  **Aviso con la app cerrada** (opcional: tx a tx con la 🔔, o todas con *Avisos → También cerrada*): un aviso del sistema al confirmarse aunque
  cierres la app o bloquees la pantalla, por Web Push. Pasa por un servidor de avisos
  (`push.polarzero.dev`, [relay/](relay/README.md)). Al pulsar «☆ Seguir», la propia vista de la tx
  enseña su tarjeta «🔔 Aviso con la app cerrada»: junto al botón, en una frase, qué sale (este
  txid y la dirección de avisos del navegador, sellados para ese servidor), quién ve qué (Cloudflare
  solo la IP y un paquete de tamaño fijo; Apple, Google o Mozilla entregan el aviso cifrado) y cuánto
  dura (se borra al avisarte o a las 72 h), con el detalle completo a un toque; «Activar el aviso» o
  «Ahora no» (la 🔔 junto a «★ Siguiendo» la vuelve a traer). Nada sale hasta ese clic, ninguna
  casilla viene marcada y el permiso de notificaciones se pide en ese mismo gesto (iPhone no lo
  enseña de otro modo). Mientras se activa dice en qué paso va (tu permiso, la suscripción, el envío
  sellado) y ningún paso puede quedarse colgado. Ya activo, dice quién avisa y hasta cuándo
  («Caduca el 8 dic, 14:05»), y ofrece **«Aviso de prueba»**: el servidor de avisos manda ahora
  una notificación «Prueba de aviso» por el mismo camino
  que la de tu tx (servidor → Apple/Google/Mozilla → este dispositivo), sin ningún txid; cuando el
  sistema la enseña, la tarjeta dice «✓ Ha llegado» y la hora. Si algo falla, una frase con qué
  hacer: permiso bloqueado (dónde se cambia en iPhone, Android, Safari o el resto), petición cerrada
  sin elegir, sin conexión, servidor caído o lleno, reloj del móvil desajustado, suscripción anulada
  por el navegador, aviso caducado, demasiadas txs, o lo que contestó el servicio push a la prueba
  (p. ej. «Lo ha rechazado Apple por la firma del servidor de avisos (BadJwtToken)»), siempre sin
  identificadores. En iPhone y iPad en Safari (sin instalar), la tarjeta da los tres pasos para
  instalarla y un botón que copia el txid para pegarlo en la app instalada (el buscador acepta
  también un enlace `…?tx=<txid>` o de un explorador `…/tx/<txid>`); con un iOS anterior a 16.4, dice
  que hay que actualizarlo. En *Siguiendo* sigue el interruptor de cada tx (con el mismo
  consentimiento y la misma prueba) y, arriba, el control **Avisos**; en ⚙ Ajustes → Avisos, además,
  «Qué guarda de mí» y «Borrar del relé». Con **También cerrada**, cada tx que sigas se activa sola en
  ese dispositivo (`lb.pauto`).
  Ver [qué ve cada parte](#avisos-con-la-app-cerrada-qué-ve-cada-parte).
  **Verla viajar**: cada tx que sigues lleva un banderín ★ sobre su cuadrado, en la cola y luego en su
  bloque, y un punto en el raíl de la banda (un tramo por bloque estimado; el próximo, a la derecha).
  El punto y el cuadrado solo se mueven cuando cambia algo de verdad (la cola del servidor o un bloque
  nuevo); al entrar en el próximo bloque se avisa una vez. Con «reducir movimiento», sin animación.
  No añade peticiones.
- **Direcciones** (Herramientas → Acciones, junto a *Siguiendo*): hasta 20 direcciones Bitcoin tuyas,
  o a las que esperas un pago, con un nombre que solo vive en tu navegador (40 caracteres; ✎ para
  cambiarlo). Al pegarla se comprueba aquí, sin red: P2PKH («1…») y P2SH («3…») en base58check,
  SegWit v0 en bech32 (BIP 173) y Taproot en bech32m (BIP 350), con su suma de control, su versión y su
  longitud; una bc1 vale en mayúsculas (se guarda en minúsculas), no mezclada. Lo que se pega a menudo
  por error se rechaza diciendo qué es: un txid, una factura Lightning, una xpub (salvo con *Carteras
  (xpub)* encendido, abajo), una dirección de
  testnet o de pagos silenciosos (BIP 352). Si es una **clave privada** (WIF o xprv) se borra de la
  caja al instante y se avisa; no sale del navegador. Mientras la app está abierta pregunta por cada
  una al servidor principal cada ~60 s (cada ~3 min en segundo plano si tienes los avisos del sistema;
  si no, nada hasta que vuelvas, y entonces una ronda enseguida) y avisa en la app cuando llega o sale
  un pago sin confirmar («Llega un pago de 0,0015 BTC a Mi cartera (sin confirmar)»), cuando se
  confirma («Confirmado: el pago de 0,0015 BTC a Mi cartera, en el bloque #N»), cuando uno que
  esperaba se reemplaza (RBF) o desaparece del mempool (tras dos rondas seguidas sin verlo), si cambia
  el saldo sin que llegue la lista de movimientos y, al abrir, si hubo movimientos mientras no
  mirabas. Con **Avisos** encendidos (el mismo control; las direcciones solo avisan con la app abierta) y la página
  sin mirar, además una notificación del sistema por movimiento (como mucho 3 por ronda; tocarla
  abre esa tx). Cada fila: nombre, dirección abreviada (entera al tocarla) y su tipo, saldo
  confirmado y lo que cambia lo que espera, el último movimiento (o «Sin actividad») con «Ver la tx»,
  y × para dejar de seguirla. **Con la app cerrada no consulta ni avisa**: no pasa por el servidor de
  avisos, que nunca recibe una dirección. Sin direcciones no sale ni una petición. «Guardar la lista»
  y «Cargar una lista…» la llevan a un archivo tuyo y de vuelta (no va en la copia de seguridad
  general); «Vaciar» la borra. Con el mempool.space público como servidor, antes de añadir una (o de
  reanudar las añadidas con otro servidor) sale la misma tarjeta que en la vista de una tx: «Estás
  usando un servidor público». Ver [Privacidad](#privacidad).
- **Tu actividad** (Herramientas → Acciones, junto a *Direcciones*): lo que ha pasado con lo que sigues,
  **hoy, en 7 días o en 30 días** (días naturales en tu hora local, o en UTC si elegiste fechas en
  UTC). De las txs que sigues: cuántas se confirmaron, la espera media y la mediana (desde que
  empezaste a seguirla, o desde que entró en el mempool si se sabe, hasta su bloque), la que más
  esperó con «Ver la tx», la fee total pagada (en sats y, si la app tiene precio, en dólares al de
  ahora) y cuántas salieron del mempool (reemplazadas o descartadas). De tus direcciones: pagos
  recibidos (cuántos y cuánto) y los reemplazados o desaparecidos. Debajo, una barrita por día y «Lo
  último», en orden y con «Ver la tx» en cada fila. Cambiar de periodo no pide nada a ningún servidor:
  todo sale del registro local `lb.log` (ver [Privacidad](#privacidad)), que solo se llena con lo que
  *Siguiendo* y *Direcciones* ya detectan mientras la app está abierta; no añade consultas.
  **Aviso de tx fuera del mempool**: si una tx que sigues, ya vista en el mempool, deja de estar en
  el servidor principal (dos respuestas «no existe» separadas al menos 20 s, y nunca con el respaldo
  activo), la app lo dice una vez: en directo («La tx … ya no está en el mempool: reemplazada (RBF) o
  descartada. Mira tu monedero.») o, al volver a abrirla, «Mientras no mirabas, una tx que sigues
  salió del mempool…». Con **Avisos** encendidos y la página sin mirar, también una notificación
  del sistema hecha por tu navegador. **Con la app cerrada no se apunta nada ni hay este aviso**: el
  servidor de avisos no recibe nada nuevo y sigue sin guardar txids. «Guardar el registro» (Sí por
  defecto) lo apaga y lo borra, y «Borrar el registro» lo vacía.
- **Carteras (xpub) · en pruebas** (dentro de *Direcciones*; **apagado por defecto**, se enciende en
  ⚙ Ajustes → *Carteras*). Es nuevo y experimental: puede fallar con carteras
  grandes o servidores lentos, y cuesta bastantes más consultas que una dirección suelta. Pegas en la
  caja de «Direcciones» una clave pública extendida (xpub, ypub o zpub) o un descriptor de una sola
  firma —`pkh()`, `wpkh()`, `sh(wpkh())` o `tr()` de una clave (BIP 86), con `/<0;1>/*`, `/0/*` o `/1/*`,
  con o sin origen `[huella/ruta]` y suma de control `#…`; los dos de Bitcoin Core (recepción y cambio),
  en dos líneas o seguidos, también— y se sigue toda la cartera mientras la app está abierta. Las
  direcciones se derivan en tu navegador (BIP 32 público: secp256k1 con BigInt, HMAC-SHA512 y SHA-256
  de WebCrypto y RIPEMD-160 en JS; probado con los vectores de BIP 32, 49, 84, 86, 380, 382 y 389); la
  clave nunca sale de él. El tipo lo dice el prefijo (xpub → P2PKH «1…», ypub → P2SH-P2WPKH «3…», zpub →
  P2WPKH «bc1q…»), un descriptor manda sobre el prefijo y con una xpub sola eliges el tipo antes de
  empezar. Antes de la primera consulta, una tarjeta dice qué has pegado, lo que costará (al menos 40
  consultas, unos 4–6 min) y qué verá tu servidor; no se pide nada hasta pulsar «Empezar a buscar» (o
  «Cancelar»). La búsqueda recorre la cadena de recepción (0) y la de cambio (1) hasta encontrar 20
  direcciones seguidas sin usar (*gap limit* 20), con un tope de 200 direcciones por clave y 3 claves;
  se ve avanzar («Buscando… 8/48»), se para con «Parar» y sigue donde se quedó. Después, cada ~2,5 min
  (~10 min en segundo plano, y solo con los avisos del sistema; si no, nada hasta que vuelvas) pregunta
  por las direcciones con saldo o con algo pendiente, por las 5 siguientes de recepción y las 2 de
  cambio (por si llega algo a una nueva, y la ventana se corre sola) y, como mucho una cada 30 min, por
  una ya usada y vacía. Avisa en la app cuando llega o sale un pago, se confirma, se reemplaza (RBF) o
  desaparece, con lo que cambia el saldo de **toda** la cartera (un gasto con su cambio cuenta solo lo
  que sale); con la página sin mirar y **Avisos** encendidos, también con una notificación (como
  mucho 3 por ronda; tocarla abre esa tx). Lo que hubiera ya pendiente al buscar no se anuncia como
  nuevo. Cada cartera: un nombre que solo vive aquí (✎), la clave abreviada (nunca entera), el tipo, el
  saldo total (y lo que espera), cuántas direcciones se han usado, el último movimiento, «Ver las txs»
  (las de las 3 últimas direcciones usadas, solo al pulsarlo), el ritmo medido («~2 peticiones/min ·
  N en esta sesión»), «Seguirla» para pausarla y «Recordarla en este navegador» (sin
  marcar, se olvida al cerrar o recargar la página). Apagado, la caja de «Direcciones» no acepta claves
  (lo dice y explica cómo encenderlo), no se descarga ni una línea de este código y no se pide nada; al
  apagarlo (dos pasos si tienes carteras) se dejan de seguir y se borran de este navegador.
  **Lo que no hace**: no avisa con la app cerrada (no pasa por el servidor de avisos), no firma ni gasta,
  no es un monedero (ni hace txs ni guarda claves privadas), y no sigue multifirma, miniscript, `tr()`
  con árbol de scripts, testnet (tpub, upub, vpub) ni pasos endurecidos tras la clave. Una clave
  privada (xprv, yprv, zprv, también dentro de un descriptor) se borra de la caja al instante, como un
  WIF. Ver [Privacidad](#privacidad) y [Qué se pide](#qué-se-pide).
- **Compartir → Imagen…**: ver *Imagen para compartir*.
- **Copiar enlace de esta vista** y **Cómo leerlo**. La primera visita dice en una tarjeta qué es cada
  cuadrado. En En vivo ofrece **Aprender**; en el Explorador, «Ver cómo se llenó» cuando hay datos del bloque. En un teléfono apaisado, la repetición
  sigue en Informe. «Entendido» guarda en `lb.guide` que ya viste la ayuda.
- **Muestra local**. Al recibir un bloque en vivo, el informe indica cuántas de sus transacciones
  ya tenía colocadas la aplicación. La cifra excluye la coinbase y puede ser menor que lo observado
  por el servidor. También se muestra con movimiento reducido. Si queda espacio bajo el bloque
  aparecen la ocupación, el tamaño virtual y la tarifa mediana.

### Imagen para compartir

Abre **Herramientas → Imagen** o pulsa **Imagen** en el bloque o en la ficha de una
transacción. Elige entre el mempool, el bloque actual, una transacción y el resumen
de los bloques recientes. El mempool indica el tamaño de la muestra y el resumen
muestra el llenado de cada bloque en orden cronológico. Los datos simulados llevan
la marca **Demo**.

Puedes ampliar la vista previa y alternar entre temas claro y oscuro. La hora, los datos
y la escala de tarifas se fijan al elegir el contenido. Cambiar de medida conserva esos
datos. Las medidas base son 1200 × 630, 1080 × 1080, 1080 × 1350 y 1080 × 1920 para
historias. El archivo se genera al doble de resolución cuando la memoria y el peso lo
permiten. Si supera 1,5 MB se vuelve a generar a la medida base.

**Antes de compartir una transacción**, revisa los controles del importe y del txid.
Ambos comienzan ocultos cada vez que abres el editor. Al ocultar el txid también se
omite del nombre del archivo y de la descripción accesible. La comisión, el tamaño y
la posición en el mosaico aún pueden identificar la transacción.

El navegador dibuja el PNG localmente. Puedes descargarlo, copiarlo o usar el menú de
compartir del dispositivo si está disponible. Cambiar de tema o formato no envía datos.

### Mempool en el tiempo

Herramientas → **Mempool en el tiempo**: cuánto había en cola en las últimas 2 h o 24 h.
Si tu servidor guarda histórico (`/api/v1/statistics`, como mempool) se dibuja el suyo; si no, lo que
la página ha visto desde que la abriste, y lo dice. El gráfico y la miniatura comparten la
consulta. Recorre la serie con las flechas, Inicio, Fin, RePág y AvPág. Puedes comparar
cuatro plazos en **¿Cuánto pago?** y consultar el mapa por hora como tabla.

### Aviso de comisión

Herramientas → Acciones → **Aviso de comisión**: «avísame si la fee del próximo bloque baja a X sat/vB o
menos» y/o «si sube a Y o más» (entre 0,1 y 2.000). **Solo funciona con esta pestaña abierta**: lo
comprueba tu navegador con las fees que ya recibe (la misma cifra «Tarifa est.» de la cabecera),
sin servidores, sin push y sin una petición más. El permiso de notificaciones se pide al pulsar
«Activar», nunca antes; sin permiso (o en un iPhone sin la app instalada) el aviso sale solo dentro
de la página, y el panel lo dice. Con la página a la vista, o si la notificación no sale, suena el
aviso de hito (si el sonido está encendido). Hay un aviso por cruce: para
volver a avisar, la fee tiene que alejarse antes un 10 % del umbral. La primera cifra tras abrir la
página solo sitúa, no avisa. No lo hay en la demo ni con la pantalla bloqueada.

En el mismo panel, **Pico de entrada** (apagado por defecto, `lb.spike`): una nota dentro de la
página si lo que entra (vB/s, la cifra de la cabecera) dobla la media de los últimos 10 minutos.
Hace falta que la página lleve al menos 4 minutos abierta y, como mucho, avisa una vez cada 10.

### Modo pantalla

`?screen=1` (o Herramientas → Ver → **Modo pantalla**, tecla `k`) abre Inmersivo: el próximo bloque a
lo grande, sin pie y con los botones de la cabecera apagados a los 4 s sin actividad. La fila de bloques
recientes se queda si hay espacio, y el aviso bajo el total abre la presión del mempool.

Un enlace que pide el Explorador, un bloque o una tx (`?view=explorer&screen=1`, `?block=N&screen=1`)
lo abre a pantalla completa: el pie (leyenda y cadena) flota encima y solo sale al acercarte al borde
inferior, con el teclado o cuando cae un bloque, y las cifras se quedan. **Todo sigue funcionando**: tooltip, clic en una tx,
`←` `→`, informe, búsqueda, menú y alertas. En pantallas grandes todo crece a la vez (1080p ≈ ×1,25,
4K ≈ ×2,45) y en vertical el pie va en dos filas. `f` (o el botón ⛶) pasa a **pantalla completa**.

**Modo exhibición (TV)** se activa desde Herramientas → Ver, con `T` o con `?tv=1`.
Mantiene la escena en vivo, la vista discreta y los mandos bloqueados. Ignora enlaces de tx,
bloques y comparaciones. Alterna cifras públicas cada 30 segundos a partir de hasta seis
bloques consecutivos. En reposo, si se permite el movimiento, desplaza ligeramente los elementos
para reducir la permanencia en los mismos píxeles. `T` vuelve a la vista anterior y `F` alterna
la pantalla completa. No se guarda como preferencia.

Al salir con **×** o `K` se cierra también la pantalla completa solicitada por la app.
Si se activó desde el navegador con `F11`, usa la misma tecla o el menú del navegador para salir.

En el Explorador, a los 30 s sin tocar nada empieza un **paseo**. Cada 20 s señala algo real que ya está cargado (la
transacción más grande del bloque, la que más paga de las que esperan, el informe del bloque) y, al
caer un bloque, el rótulo grande dice altura, pool, txs y fee mediana. No pide nada a la red y
cualquier gesto lo corta.

Se sale con **✕ Salir**, `k` o `Esc` (si no hay nada abierto que cerrar). Entrar y salir no recarga
la página. El modo no se guarda: vive en la URL (`?kiosk=1` sigue valiendo como alias).

Con `&lock=1` (o «Bloquear la pantalla» en el menú) es **solo para mirar**, pensado para una tele: ni
clics ni teclas salvo salir (✕, `Esc`, `k` o mantener pulsado un segundo largo) y `f`; no se abre
nada, no se escribe nada en el navegador, no hay alertas, el nombre del servidor no sale en pantalla
y, si se queda sin conexión, reintenta sola cada minuto.

### Fondo transparente

`?overlay=1` deja **solo la escena** (mempool, cubo y el rótulo del bloque nuevo) sobre un fondo
**transparente**: sin cabecera, sin pie y sin botones. Sirve como fuente de navegador en OBS, para
proyectar en un meetup o como fondo de pantalla animado. Los dos rótulos que quedan (mempool y
bloque) van en blanco sobre una pastilla oscura, para leerse encima de cualquier cosa. No abre nada,
ninguna tecla hace nada y no guarda nada en el navegador; se combina con `?api=` y con `?demo=1`. Se
sale quitando el parámetro de la URL.

### Buscar y enlazar

El buscador (`/`) acepta un **txid**, una **altura** (`978630`), un **hash de bloque**, una
**dirección** o una **xpub / descriptor**. Solo consulta al enviar, y solo txids y bloques: una
dirección abre *Direcciones* con ella puesta y validada (falta pulsar «Añadir»; nada sale antes) y
una xpub, *Carteras* (si está apagado, lo dice en una línea con «Activarlo en Ajustes» y no se lee
ni se envía nada). Con la caja vacía y el foco en ella, **Pegar** trae lo copiado: lee el
portapapeles solo al tocarlo, una clave privada no llega a la caja y, si el navegador no deja, no
pasa nada. Con la caja vacía ofrece también las **recientes** (lo último que abriste desde él: txids
y alturas, máx. 8, `lb.recent`): se quedan en este navegador, no van en la copia de seguridad y
«Borrar» las quita de un toque. Enlaces con estado, siempre limpios:

| Enlace | Abre |
|---|---|
| `?tx=<txid>` | esa transacción |
| `?block=<altura o hash>` | ese bloque |
| `?vs=<altura>` | el comparador, con ese otro bloque (no lo pide: si no está en memoria, lo ofrece) |
| `?api=https://tu-mempool` | otro servidor (ver abajo; si no es el tuyo de ⚙, pide confirmación) |
| `?color=auto` · `abs` | escala de color adaptativa o absoluta |
| `?palette=cb` | paleta para daltonismo (azul → verde → amarillo) |
| `?screen=1` | modo pantalla (inmersivo e interactivo); `?kiosk=1` es un alias |
| `&lock=1` | con el modo pantalla: solo mirar (para una tele) |
| `?overlay=1` | solo la escena, con fondo transparente (OBS, proyector) |
| `?lang=es` · `en` · `pt` · `fr` | la interfaz en ese idioma, sin guardarlo (vale también con `?screen=1` y `?overlay=1`) |
| `?demo=1&every=10` | fuente **simulada** (marcada «DEMO»), un bloque cada 10 s |

Teclado: `/` buscar · `Ctrl+K` herramientas · `?` ayuda · `←` `→` bloques · `i` informe · `p` pausa ·
con el foco en el lienzo (Tab), flechas para recorrer txs y `Enter` para abrirla · `Esc` cerrar. La
lista entera: Herramientas → Ver → **Atajos de teclado** (o «Todos los atajos» en la guía).

Con el dedo, sobre la escena (`src/touch.js`):

| Gesto | Dónde | Qué hace |
|---|---|---|
| Tocar | una tx | abre su vista al momento (no hay doble toque: nada que esperar) |
| Arrastrar con un dedo | mempool o cubo (fuera de ellos, el más cercano) | sin lupa, entra a 2× donde está el dedo; con ella, mueve lo que se ve. Al soltar sigue por inercia y el borde cede y vuelve |
| Deslizar deprisa y en horizontal | empezando en el cubo, sin lupa en él | bloque anterior (hacia la izquierda) o siguiente (hacia la derecha), como `←` `→` |
| Pellizcar con dos dedos | en cualquier punto de la escena, también sobre sus rótulos (el panel más cercano) | acerca o aleja (1×–12×) alrededor del punto entre los dedos, y lo arrastra con ellos; soltar por debajo de 1,05× vuelve a 1× |
| Tocar «1×» | la esquina del panel ampliado | quita la lupa |
| Tocar «+» / «−» | en el mempool, bajo la línea del corte, a la derecha | acerca o aleja (×1,5); «−» solo con lupa |
| Tirar hacia abajo | la cabecera (también desde la lupa del buscador) | recarga (ver arriba) |
| Bajar con el dedo | una hoja del teléfono (la tx, Herramientas y sus paneles, el Informe, un diálogo), desde su cabecera o con su lista arriba del todo | la cierra, como en iOS (`src/sheet.js`) |

En una pantalla táctil el pellizco sobre el lienzo controla la lupa del mosaico. En las fichas,
las herramientas y el informe se conserva el zoom del navegador. En Herramientas también
puedes elegir el tamaño de lectura hasta el 200 % y cambiar la densidad. Si `touch.js`
no se puede cargar, el lienzo conserva los gestos del navegador. Los campos miden al menos
16 px en pantallas táctiles para que iOS no amplíe al escribir.

Las hojas del teléfono (`src/sheet.js`, 4 kB, llega con el primer toque): bajarlas desde la cabecera, el
tirador o con su lista arriba del todo las lleva con el dedo; se cierran si bajan más de un 30 % de su
alto (como mucho 160 px) o se lanzan hacia abajo, y si no vuelven con un muelle. Leer nunca cierra: con
la lista desplazada, hacia arriba o de lado, el gesto es de la lista; en un campo, una regla o un
selector, de ellos. Soltar tras arrastrar no pulsa el botón que haya debajo. Con «reducir movimiento»
siguen al dedo pero se cierran o vuelven sin animación. La × y tocar fuera siguen igual; en tableta y
escritorio son paneles y no se arrastran.

Deslizar o arrastrar sobre el cubo: es **deslizar** (cambia de bloque) si el dedo va casi en horizontal
(más del doble de ancho que de alto), recorre al menos 56 px y se levanta antes de 0,26 s desde que
echó a andar; mientras eso siga siendo posible el cubo no se amplía. Si el dedo se tuerce, va despacio
o sigue puesto pasado ese plazo, es **arrastrar** (entra en la lupa del cubo). En el mempool, y en el
cubo ya ampliado, un dedo siempre arrastra. Donde el cubo es demasiado pequeño para la lupa (menos de
~96 px, móviles bajos) solo existe deslizar, con la regla de siempre (hasta 0,7 s). En modo pantalla no
hay lupa con el dedo.

### Idioma

La interfaz está en **español, inglés, portugués (de Brasil, con «você») y francés (con «tu»)**. Por
defecto sigue al navegador por el principio de su idioma («es…» español, «pt…» portugués, «fr…»
francés; cualquier otro, inglés) y se cambia en ⚙ Ajustes → **Idioma**
(cada uno con su nombre: Español, English, Português, Français), al momento y sin recargar. Con el
idioma cambian también `<html lang>` y el formato de cifras y fechas, con `Intl`: «978.742» y «0,10»
en español y portugués, «978,742» y «0.10» en inglés, «978 742» y «0,10» en francés (con espacio
fino); las fechas, como en cada sitio («5 dic» · «5 Dec» · «5 de dez.» · «5 déc.»). Solo se guarda
(`lb.lang`) si eliges uno distinto del de tu navegador. `?lang=es`, `en`, `pt` o `fr` lo fijan para un
enlace sin guardar nada. Los nombres de pools y de servidores, los txid, las unidades (sat/vB, vB, ₿) y
los nombres de los archivos que se descargan no se traducen. Las notificaciones push que enseña
`sw.js` con la app cerrada llegan en los cuatro idiomas: en el que elegiste a mano (un service worker
no puede leer `localStorage`, así que `src/swlang.js` copia `lb.lang` en IndexedDB, base `lb`, solo si
este navegador ya tiene `sw.js`) o, si no elegiste, en el de tu sistema, con la misma regla que la app.
Esa copia no sale del navegador (el servidor de avisos no sabe el idioma: el texto lo pone `sw.js`) y
la borra «Borrar mis datos locales». Con `?lang=` no se guarda nada, así que los push siguen en el idioma
guardado o el del sistema.

El español es la fuente y vive en el propio código: las frases van en plantillas ``T`…` `` (o
``N`…` `` en tablas) y los textos de `index.html` se leen del propio HTML. Cada otro idioma es un
diccionario aparte (`src/i18n-en.js`, `src/i18n-pt.js`, `src/i18n-fr.js`; ~175–190 kB sin comprimir,
~55–60 kB con gzip) y **solo se descarga el del idioma activo**, cuando hace falta: en español no se
pide ni pesa nada. Las cadenas nunca llevan HTML (todo acaba en `textContent` o en un atributo).
`node --test tests/i18n.test.mjs` falla, en cada idioma, si a una frase le falta la traducción, si
sobra una, si no cuadran los huecos (`{0}`, `{1}`…) o los espacios de los bordes, si se pierde algo
que no se traduce (sat/vB, txid, BIP…), si una frase del modo *Aprender* se alarga de más o si, en
francés, falta el espacio que no parte la línea antes de `:` `;` `!` `?` y dentro de « ».

**Añadir un idioma** (por ejemplo, `de`):

1. `src/i18n-de.js`, con las mismas claves que `src/i18n-en.js` (la plantilla en español → la
   traducción, con los mismos `{0}`, `{1}`…) y su lista `SAME`: lo que se escribe igual que en español.
2. En `src/i18n.js`, el código en `LANGS` y su import en `DICTS`
   (`de: () => import('./i18n-de.js')`, con el nombre entero: así la página solo puede pedir esos archivos).
3. En `src/main.js`, su botón en el selector de Preferencias, con el nombre en su idioma (`Deutsch`) y
   `lang: 'de'`. Si sus cifras o fechas no salen bien del código tal cual, en `src/format.js` (`NUM`,
   `DATE`, `DEC`).
4. En `tests/i18n.test.mjs`, el diccionario en `DICTS`: el test ya mira que cada idioma de `LANGS`
   tenga su import y su botón, y que no quede ningún `src/i18n-*.js` fuera de la lista.
5. Mirar a 320 px lo que más se alarga (Preferencias, ¿Cuánto pago?, el informe del bloque) y, en
   escritorio, a qué ancho la cabecera pasa a dos filas (`EARLY` en `fitHeader`, `src/main.js`).

### Tema

Herramientas → Ver → **Tema**: Oscuro (por defecto) o Claro. En claro cambian la cabecera, el pie, los
paneles y los diálogos; **la escena sigue oscura a propósito**: los colores de fee y la paleta para
daltonismo están afinados sobre negro y ahí es donde se leen. La imagen para compartir tampoco
cambia. El naranja y el verde se oscurecen en claro para que el texto cumpla AA. Se recuerda en
este navegador y se aplica antes de pintar, sin parpadeo.

### Accesibilidad

- **Reducir movimiento** (`prefers-reduced-motion`): sin vuelos, temblor, destellos, chispas ni
  deslizamientos; los bloques y las txs cambian de sitio al momento, y el marcador de la tx abierta
  y los anillos de aviso se quedan quietos en vez de latir. No se pierde ningún dato ni aviso.
- **Más contraste** (`prefers-contrast: more`): textos secundarios y líneas más claros, paneles con
  borde nítido y foco más grueso.
- **Colores forzados** (alto contraste de Windows, `forced-colors`): la interfaz sigue los colores
  del sistema. La escena conserva su fondo oscuro y los colores de fee (leyenda, cuadrados, barras),
  porque ahí el color es el dato.
- **Lector de pantalla**: cada bloque nuevo se anuncia una vez, en una frase (altura, pool, txs y
  fee mediana). Las notas pasajeras no se repiten en voz.
- **Texto ampliado** (150–200 % en el navegador): la cabecera pasa a menos columnas y el menú a
  fichas más anchas, sin cifras montadas. Los rótulos de dentro de la escena pueden apretarse al 200 %.
- **Contraste alto** propio y **ahorro de energía**: en ⚙ Ajustes.
- Todo se maneja con teclado y los objetivos táctiles miden 44 px (salvo `›` en tabletas, 30 px).
- En el teléfono ningún rótulo baja de 11 px ni ninguna frase de 13 px.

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

**Qué es cada servidor** (`src/servers.js`, una sola regla para toda la app, conservadora a propósito):
el **por defecto** lo opera el autor; **público** es mempool.space (y sus subdominios) o una instancia
pública conocida (`mempool.emzy.de`, `mempool.bisq.services`): antes de preguntarle por una dirección,
una cartera o una tx seguida se avisa; el que **guardas en ⚙** es «el servidor que elegiste», y ni así se
le llama «tu nodo», porque la página no puede saberlo. El que llega **solo por un enlace** (`?api=` que
no es el guardado ni el por defecto; mempool.space incluido) pide confirmación: ver [Privacidad](#privacidad).

En ⚙ también puedes **probar la conexión** (latencia medida desde tu navegador, altura y si abre el
WebSocket), restaurar los valores por defecto y borrar tus datos locales. Y, plegados:

- **Conecta tu nodo**: tres pasos para usar tu propio mempool y el formato típico de su dirección en
  Umbrel, Start9, RaspiBlitz o autoalojado (formatos, no direcciones reales). Si «Probar conexión» falla, dice la
  causa **probable** (el navegador no da el motivo, así que se deduce): contenido mixto, falta la
  cabecera `Access-Control-Allow-Origin` (CORS), certificado o servidor que no contesta, pantalla de acceso, dirección equivocada o WebSocket
  que no pasa; con cómo arreglarlo y un fragmento de nginx o Caddy marcado como ejemplo. Para
  distinguir «no hay CORS» de «no hay nadie», al fallar la prueba se repite una vez sin leer la
  respuesta; siempre a la dirección que escribiste y solo al pulsar el botón.
- **Qué ve tu servidor**: lo que esta página ha pedido desde que la abriste, separado en principal,
  respaldo, «Mirar más allá» y «Probar conexión», con cuántas veces y si la consulta lleva un txid
  o una dirección (las de «Direcciones», en el principal; las derivadas de una cartera, aparte, como
  «Cartera (xpub, en pruebas)»: llevan una dirección, nunca la clave); y lo que nunca sale de tu navegador. El recuento vive solo en memoria y solo
  guarda la forma de la ruta (`/api/tx/:id`), nunca el txid ni la dirección.

### Cuándo se conmuta

El principal se da por caído al sumar 3 puntos en 2 minutos (un tropiezo suelto caduca solo):

| Señal | Puntos |
|---|---|
| La carga inicial (`/api/v1/blocks`) falla o no responde en 8 s | 3 (al respaldo ya: no hay nada que enseñar) |
| El WebSocket no abre (8 s), se cae, o abre y no dice nada en 10 s | 1 cada vez |
| 60 s sin un solo mensaje del WebSocket (ni pong) | 2 |
| Error de red, HTTP 5xx o 429 en el sondeo | 1 cada vez |
| Una petición ligera (cifras, altura) tarda más de 3,5 s en empezar a contestar, o el respaldo gana la carrera de una tx | 1 (como mucho uno cada 20 s) |

Si lo que más ha pesado es la lentitud, el aviso lo dice: «El servidor va lento: usando el respaldo».
Con el respaldo apagado no se conmuta: solo se avisa de que va lento.

**Estado en ⚙.** El diálogo de servidores enseña la conexión de ahora: estado, altura (y si va al
día frente al otro servidor), latencia de las peticiones ligeras e ida y vuelta del WebSocket. La
comparación de altura con el respaldo solo se hace si pulsas «Comparar» (una petición, y otra cada
30 s mientras el diálogo siga abierto); abrir ⚙ no contacta con nadie más, y con el respaldo apagado
ni siquiera se ofrece.
Son cifras sin nombres de servidor.

Con la pestaña oculta o el equipo sin red no se cuenta nada. Mientras se usa el respaldo, al
principal solo se le pregunta la altura (`/api/blocks/tip/height`) cada ~60 s con jitter, más
espaciado si falla o si ha habido idas y venidas (tope 10 min), respetando `Retry-After` y en pausa
con la pestaña oculta. Tras **2 respuestas buenas seguidas** (y al día), se vuelve al principal en un
momento tranquilo, nunca a mitad de la animación de un bloque.

Además, si el principal no tiene a mano el contenido de un bloque antiguo (su nodo tendría que
reconstruirlo), a los 12 s se pide al respaldo, si está activado. Durante los 5 minutos siguientes los
demás bloques antiguos (más de 20 por debajo del último) van directos al respaldo, que ve su hash;
después se le vuelve a preguntar al principal.

**Vista de transacción con cobertura.** Lo que alguien está esperando a ver no depende de un solo
servidor: si el principal tarda más de 3 s en dar una tx (o falla por red, 5xx o 429), la misma
petición sale también al respaldo, gana la primera respuesta válida y la otra se cancela. Si gana
el respaldo, durante un minuto las dos salen casi a la vez. Un 404 del principal es una respuesta:
no se pregunta a nadie más. Solo con el respaldo activado; sin él, nunca se consulta a un tercero.
El sondeo de las txs que sigues no usa la cobertura: va solo al principal. Una tx entera puede pesar
varios megas: los 9 s de plazo cuentan hasta que el servidor empieza a contestar y el cuerpo baja a su
ritmo (se corta si pasan 9 s sin llegar nada, si la media no llega a ~25 kB/s o si pasa de 24 MB).

Pruebas, con servidores de mentira y el reloj en la mano (ni una petición real):
`node --test tests/source.test.mjs` (paso al respaldo, que un tropiezo suelto no conmuta, sin red o con
la pestaña oculta no se culpa al servidor, reintentos espaciados y `Retry-After`, «Reintentar», vuelta
al principal, y el sondeo que se espacia cuando las txs llegan por el WebSocket), `node --test tests/source-slow.test.mjs` (una tx de 6–10 MB por 3G lento termina de
cargar, un cuerpo parado o que gotea se corta, lo de los bloques antiguos caduca, y la cobertura: cuándo
sale al respaldo, un 404 que no sale, y lo que no sale nunca) y
`node --test tests/watch-poll.test.mjs` (las txs seguidas: solo al principal, cada 30 s, en pausa
cuando toca, y con la pantalla bloqueada sin escribir nada).

### Nota para quien aloja el principal

Cada visitante abre un WebSocket y sondea `/api/mempool/recent`: cada ~15 s mientras el WebSocket ya
trae las txs nuevas (`transactions`, lo normal en mempool) y cada ~2 s si no las trae o se cae (en
pausa con la pestaña oculta, y con espera creciente si falla). Con muchos visitantes eso son muchas
peticiones idénticas contra tu nodo: si llega a notarse, cachea esa ruta 1–2 s delante de tu instancia
(una regla de caché o un Worker de Cloudflare, o `proxy_cache` en nginx). No hace falta tocar esta página.

### Qué se pide

| Dato | Origen |
|---|---|
| Bloques nuevos, stats, próximos bloques, precio | WebSocket `/api/v1/ws` (`blocks`, `stats`, `mempool-blocks`) |
| Contenido estimado del próximo bloque | WebSocket `track-mempool-block` (lista completa + deltas) |
| Bloques recientes / huecos | `GET /api/v1/blocks` y `/api/v1/blocks/:altura` |
| Contenido de un bloque | `GET /api/v1/block/:hash/summary` (último recurso: `/api/block/:hash/txids`) |
| Un bloque por altura o hash | `GET /api/block-height/:altura`, `/api/v1/block/:hash` |
| Comparar con los 144 anteriores | Solo al pulsar, `GET /api/v1/blocks/:altura` del servidor activo para alturas faltantes. Hasta 15 páginas sucesivas de 200 kB y 8 s cada una. Sin redirecciones, reintentos automáticos ni solicitudes en demo. Caché en memoria de hasta 288 metadatos de bloques. |
| Verificar este bloque | `GET /api/block/:hash/header` y `/api/block/:hash/txids`, solo al pulsar el botón, al servidor activo |
| Txs nuevas (muestra) | WebSocket (`transactions`, con `stats`) y `GET /api/mempool/recent` (cada ~15 s si llegan por el WebSocket; si no, cada ~2 s) |
| Sin WebSocket | `/api/blocks/tip/height`, `/api/v1/fees/recommended`, `/api/v1/fees/mempool-blocks`, `/api/mempool` |
| Vista de transacción | `GET /api/tx/:txid`, `/status`, `/outspends` y `/api/v1/cpfp/:txid`; `GET /api/address/:dirección` solo si pulsas «Mirar más allá» y confirmas |
| Mempool en el tiempo | `GET /api/v1/statistics/2h` o `/24h`, solo al abrir la gráfica (opcional: sin él se dibuja lo visto en la sesión) |
| Pulso de la red · ¿está barato? | `GET /api/v1/statistics/1w` (~0,6 MB), una vez por carga y solo al abrir la vista (opcional: sin él esa sección no aparece) |
| Pulso de la red · Quién mina | `GET /api/v1/mining/pools/24h` (~2 KB), una vez por carga y solo al abrir la vista, al servidor principal (opcional: sin él esa sección no aparece) |
| ¿Cuándo me conviene enviar? | `GET /api/v1/mining/blocks/fee-rates/1m` (~200 KB), solo al abrir la vista y al servidor que se esté usando (un reintento si falla por red o 5xx; se guarda en memoria 6 h: al volver a abrirla no se pide otra vez). Opcional: sin él la vista dice que tu servidor no lo da |
| Txs seguidas | `GET /api/tx/:txid/status` cada ~30 s mientras esperan (y `/api/tx/:txid`), solo al principal: sin cobertura y nunca al respaldo, ni aunque vaya lento o no responda (entonces esperan); en pausa con la pestaña oculta, salvo que hayas activado el aviso; al volver a la pestaña (o a la red), una ronda enseguida, como mucho una cada 5 s |
| Direcciones | Solo las que añades a «Direcciones», solo al principal y solo con la app abierta: `GET /api/address/:dirección` cada ~60 s por dirección (~3 min en segundo plano con los avisos del sistema; si no, en pausa) y, si algo cambió o hay algo esperando, `/api/address/:dirección/txs`. Con el respaldo activo, en pausa |
| Tu actividad | Nada: lee el registro local (`lb.log`). El aviso de tx fuera del mempool sale de la misma consulta de «Txs seguidas» |
| Carteras (xpub) · en pruebas | Apagado por defecto. Solo con una clave que pegas y confirmas, solo al principal y solo con la app abierta: `GET /api/address/:dirección` por cada dirección derivada (al menos 40 por cartera al empezar, también cada vez que abres la app con una recordada; luego ~2 por minuto con una cartera sin saldo, algo más por cada dirección con saldo o pendiente) y `/api/address/:dirección/txs` solo si algo cambió, si al buscar hay algo pendiente o al pulsar «Ver las txs» (de 3 direcciones como mucho). De una en una entre todas las carteras: 5 s como poco entre una y otra (y no menos de lo que tardó la anterior), nunca más de 12 por minuto, nunca la misma dirección dos veces en 2 min. Si el servidor falla (429, 5xx, red o 20 s sin contestar) espera 15 s y luego 30 s (o lo que pida `Retry-After`, hasta 15 min; entre rondas, el doble cada vez) y al tercer fallo seguido se para hasta que pulses «Reintentar». Con el respaldo activo, sin red, con la pantalla bloqueada, en pausa o en segundo plano sin los avisos del sistema: nada |
| Tirar hacia abajo para recargar | Nada al servidor mempool: una petición `HEAD` a **esta misma página** (mismo origen, sin caché) por gesto, para saber si el sitio contesta antes de recargar. Sin red ni se envía |
| Avisos con la app cerrada | Solo si los activas, tx a tx, y al **servidor de avisos** (no al de mempool): `GET /v1/key` y `POST /v1/op` (un sobre sellado de tamaño fijo) al activar, quitar, consultar, borrar o pedir un aviso de prueba |

Si tu instancia no soporta `track-mempool-block`, el mempool se dibuja con la muestra de `/recent` y
el corte de `mempool-blocks`. Reconexión con backoff, relleno de bloques perdidos, detección de
reorgs, timeouts y errores en español.

## Privacidad

- **Aula compartida** usa un canal WebSocket del propio sitio únicamente al crear una sala o
  aceptar una invitación. El servidor procesa el código de actividad, las opciones, los votos y,
  en predicciones, altura, tamaño y tarifa de dos ejemplos. No recibe anotaciones, nombres ni
  identificadores de transacciones por este canal. Cloudflare termina TLS y puede ver IP, tráfico
  y contenido. El Worker conserva los datos de sesión en los adjuntos temporales de los sockets
  y programa una alarma de cierre. No registra resultados en tablas. Las fuentes educativas
  externas se consultan únicamente si se abre el enlace.

- **Ajustes → Avisos** muestra un ejemplo sin solicitar permiso. Por defecto, los avisos son
  genéricos. Si eliges detalles, en la pantalla bloqueada podrían verse notas, nombres, importes
  o una parte del ID. Un push detallado muestra solo el ID abreviado y la altura. **Conexiones**
  muestra el servidor activo, el respaldo y el relé. El historial de la pestaña Siguiendo es independiente.
- Los horarios de red y de pagos se configuran por separado en hora local, con inicio incluido
  y fin excluido. La misma hora en ambos extremos silencia todo el día. Los push siguen pidiendo
  un aviso visible. En presentación o durante el silencio de pagos se solicita un aviso genérico,
  sin vibración ni sonido. La decisión final corresponde al sistema operativo. Las pestañas pueden
  coordinar la presentación mediante Web Locks cuando el navegador lo admite.
- `lb.notices` guarda en este dispositivo los horarios, el nivel de detalle y la opción de historial.
  La copia de seguridad incluye esas preferencias y los cinco controles de sonido `lb.signature`,
  `lb.ambience`, `lb.movements`, `lb.night` y `lb.paymentsOnly`. Los eventos quedan fuera de la copia.
- El historial de avisos es voluntario. En IndexedDB (`lb/kv/notices`) se conservan los ajustes
  necesarios para los push y hasta 30 registros de siete días. Se depuran al consultar o escribir
  y se borran al desactivar el historial. Cada entrada tiene minuto, categoría, canal y estado.
  No incluye identificadores, notas ni importes. El navegador no puede confirmar si viste el aviso.

- **Cero terceros.** Ni analítica, ni fuentes, ni CDN, ni imágenes externas: la página solo carga
  sus propios archivos y solo habla con el servidor mempool elegido (y con el respaldo, si está
  activado y hace falta).
- **El servidor ve lo que consultas**: los txid, alturas y hashes que abras o busques, y tu IP, como
  cualquier explorador. Se avisa una vez, en la primera búsqueda. No se buscan direcciones salvo en
  dos casos que pides tú: las que añades a «Direcciones» (abajo; y, si enciendes *Carteras (xpub)*, las
  que se derivan de tus claves) y, en la vista de una tx, «Mirar más
  allá», que pregunta al servidor
  principal (nunca al respaldo) cuántas veces se han usado las direcciones de las entradas y del cambio
  probable de esa tx, 6 como mucho. Antes pide confirmación nombrando el servidor; si no es uno que
  hayas configurado tú, avisa de que verá esas direcciones y lo primero que ofrece es cancelar. No
  se pide nada al abrir la tx y la respuesta no se guarda.
- **Sin cookies.** En `localStorage` solo se guardan tus ajustes: `lb.api` (tu servidor), `lb.backup`
  (interruptor de respaldo), `lb.color` (la escala de color que elijas: adaptativa o absoluta; si no eliges, adaptativa), `lb.palette` (paleta para daltonismo), `lb.theme` (tema claro), `lb.lang` (el idioma, solo si eliges uno distinto del de tu navegador), `lb.hitos` y `lb.comets` (hitos y cometas apagados), `lb.haptic` (vibración al minar activada), `lb.sound` (sonido encendido), `lb.landings` (toque al encajar activado), `lb.snd` (estilo del sonido, solo si no es el clásico), `lb.vol` (volumen del sonido, solo si no es Normal), `lb.ring` (en iPhone, que suene aunque esté en silencio), `lb.wake` (pantalla encendida mientras esperas una tx), `lb.watch` (los txid que sigues, máx.
  20, con tu nota, el grupo y su meta, desde cuándo los sigues, la última observación, los datos
  de confirmación disponibles y si ya se avisó de una salida del mempool), `lb.log` (el registro de «Tu actividad»: ver abajo), `lb.addr` (las direcciones de «Direcciones», máx. 20, con su
  nombre, cuándo la añadiste, si confirmaste consultarla en el mempool.space público, cuántos movimientos tenía
  y el último —para decir qué pasó mientras no mirabas—; fuera de la copia de seguridad general), `lb.xpubon`
  (*Carteras (xpub)* encendido; fuera de la copia), `lb.xpub` (solo las carteras en las que marcas
  «Recordarla en este navegador», máx. 3: la clave o el descriptor tal cual, su nombre, el tipo si lo
  elegiste, cuándo la añadiste, con qué servidor confirmaste consultarla, si está en pausa, cuántos
  movimientos tenía y el último; ni una dirección derivada; fuera de la copia de seguridad), `lb.tab` (la última pestaña de Herramientas), `lb.learn` (modo aprender encendido), `lb.notify` (Avisos encendidos: «Con la app abierta» o «También cerrada»), `lb.ntest` (ya se mostró la notificación de prueba), `lb.alert` (umbrales del aviso de comisión), `lb.spike` (aviso de pico de entrada encendido), `lb.eco` (ahorro de energía), `lb.detail` (`1` en Cinemática, `balanced` en Equilibrada), `lb.comfy` (lectura cómoda), `lb.text` (tamaño del texto), `lb.utc` (fechas en UTC), `lb.contrast` (contraste alto), `lb.cine` (cámara que se acerca al bloque sellado), `lb.recent` (tus últimas búsquedas: txids y alturas, máx. 8; fuera de la copia de seguridad), `lb.guide` y `lb.priv` (avisos ya vistos), `lb.push` (si activaste avisos con la app cerrada: el secreto
  que da el servidor de avisos para poder borrar, a cuál, qué txs, cuándo caduca cada una y una huella
  corta de la suscripción; fuera de la copia de seguridad), `lb.pauto` (solo con Avisos en «También cerrada»: cada tx que sigas se activa sola en ese dispositivo; se apaga al bajar de nivel
  o con «Borrar del relé»; fuera de la copia), `lb.pok` (una marca: ya activaste un aviso en este dispositivo, así que la 🔔 activa a la primera sin repetir qué sale; se borra con «Borrar del relé» o al cambiar de relé; fuera de la copia), `lb.relay` (tu propio servidor de avisos, si lo pusiste; fuera de la
  copia) y `lb.last` (las
  últimas cifras públicas que viste —altura, últimos bloques, fees, cola— para pintarlas al abrir
  mientras llega el dato real; caducan a las 6 h y no incluyen txs ni nada tuyo). Se validan al
  leerlos, nunca se envían (lo que se consulta de `lb.watch` y `lb.addr` es cada txid o dirección, sin
  nota ni nombre; de `lb.xpub`, cada dirección derivada, nunca la clave) y se borran con «Borrar mis datos locales» en ⚙ (que, si activaste avisos
  con la app cerrada, borra antes también lo del servidor de avisos). La base `lb` de IndexedDB
  también conserva una copia de `lb.lang` para que `sw.js` escriba los push en tu idioma (solo si elegiste
  idioma y este navegador tiene `sw.js`; no sale nunca y el mismo botón la borra). Ese botón, además, da
  de baja `sw.js` y vacía cualquier caché del sitio; y desde el clic la página ya no escribe nada
  (ni `lb.last` al cerrarse ni una tx o dirección que se consultaba en ese momento), así que tras
  recargar no queda ni una clave `lb.*` (`tests/store.test.mjs`). Si el navegador no deja guardar
  (almacenamiento lleno, cookies bloqueadas), la página sigue con lo que tiene en memoria y lo dice:
  una nota la primera vez que afecta a una lista tuya (txs seguidas, direcciones, carteras, alerta) y
  una línea en Ajustes → Datos, «No se pudo guardar en este navegador», mientras siga así. Al recargar,
  eso se pierde.
- **Seguir una tx** solo añade consultas de su estado al servidor principal que elegiste (nunca al
  respaldo, ni aunque el principal vaya lento); la lista no sale de tu navegador. Las notificaciones están apagadas hasta que las actives, y el permiso se pide en
  ese momento, nunca al cargar. Las crea tu propio navegador (con `sw.js`, que se registra al
  activarlas o al probarlas): así ningún tercero —ni el autor, ni Apple, Google o Mozilla— sabe qué
  txs sigues. La excepción es opcional: «Aviso con la app cerrada» (abajo).
- **«Direcciones»** vive en tu navegador (`lb.addr`). Lo único que sale es cada dirección, y solo al
  servidor principal que elegiste, cada minuto mientras la app está abierta: quien lo opera ve tu IP
  junto a ella y puede deducir que te interesa (que es tuya o que esperas un pago); con tu propio nodo
  no lo ve nadie más. El panel lo dice según el servidor, y con el mempool.space público lo advierte
  antes de la primera consulta (cada dirección se confirma una vez allí; añadida con otro servidor,
  queda en pausa hasta que lo confirmes). El nombre nunca sale. Nada se consulta antes de añadirla ni
  después de quitarla, y sin direcciones no sale ni una petición. **Nunca al respaldo**: si el
  principal cae, se pone en pausa y lo dice. **Nunca al servidor de avisos** (`relay/` no sabe nada de
  direcciones), así que con la app cerrada no hay avisos de direcciones. No va en ningún enlace (no hay
  `?addr=`), ni en «Copiar diagnóstico», ni en la copia de seguridad general: esa copia lleva ajustes y
  a veces se pasa a otro equipo o a otra persona sin pensar en lo que lleva; «Guardar la lista» hace un
  archivo aparte, que dice lo que lleva. En modo pantalla (que puede estar a la vista de otros) no se
  anuncia nada, ni nombres ni importes; con la pantalla bloqueada se pone en pausa y en la demo no
  existe. Pruebas: `node --test tests/addr.test.mjs` (vectores de BIP 173 y 350, base58check, lo que
  no es una dirección, mutaciones de un carácter, ida y vuelta con el codificador de `psbt.js` y fuzzing)
  y `node --test tests/addrwatch.test.mjs` (lista, respuestas reales recortadas de los dos tipos de
  servidor, pagos nuevos, confirmados, reemplazados y desaparecidos, respuestas raras o truncadas, ritmo
  y frases).
- **«Tu actividad»** guarda en tu navegador (`lb.log`) un registro de lo que *Siguiendo* y *Direcciones* ya
  detectan, y nada más: tx seguida confirmada (txid, hora de su bloque, altura, fee pagada y cuánto
  esperó), tx seguida que salió del mempool (txid y hora), y pago a una de tus direcciones que llega,
  se confirma, se reemplaza o desaparece (txid, hora, importe, altura si se confirmó y la dirección
  **abreviada**, «bc1qw508…8f3t4», nunca entera ni con su nombre). Como mucho **200 apuntes y de los
  últimos 90 días**; lo más viejo se borra solo. El txid se guarda igual que en `lb.watch`. **Solo en
  este navegador**: no se envía a ningún servidor (ni al de mempool, ni al de avisos, ni al autor), no
  va en la copia de seguridad general, ni en enlaces, ni en «Copiar diagnóstico». Se borra con
  «Borrar el registro» en «Tu actividad» y con «Borrar mis datos locales» en ⚙ Ajustes → Datos; con «Guardar el registro»
  en No se vacía y no se apunta nada más. **Con la app cerrada no se apunta nada ni avisa de nada**:
  al volver a abrirla se apunta lo que ya se sabe (las confirmaciones, con la hora de su bloque, y los
  pagos que llegaron a tus direcciones), y una tx que salió del mempool mientras tanto se avisa al
  volver, no antes. En modo pantalla el aviso no dice el txid; con la pantalla bloqueada no se apunta
  nada ni está la vista, y en la demo no existe. Pruebas: `node --test tests/journal.test.mjs` (acotado, mediana, ventanas por día en tu zona
  o en UTC y con cambio de hora, espera, frases).
- **«Carteras (xpub)»** (en pruebas, apagado por defecto). Apagado, la caja de «Direcciones» no acepta
  claves y su código (`xpub.js`, `walletscan.js`, `wallets.js`) ni se descarga: solo se pide, a la
  propia página, al encenderlo y pegar una clave. Encendido, **la clave nunca sale del navegador**: las
  direcciones se derivan aquí y lo único que sale es cada dirección derivada, de una en una, **solo al
  servidor principal**. **Nunca al respaldo** (si el principal cae, se pone en pausa y lo dice) y
  **nunca al servidor de avisos** (`relay/`, `push.js` y `sw.js` no saben nada de carteras; un test lo
  vigila). Quien opera el principal ve tu IP junto a **todas** las direcciones de la cartera, y que se
  consultan juntas: puede unirlas como de una misma persona, con su saldo y su historial, que es mucho
  más de lo que revela una dirección suelta. Con tu propio nodo no lo ve nadie más. Por eso, antes de
  la primera consulta de cada cartera, una tarjeta lo explica según el servidor (el tuyo, el que viene
  por defecto —que no es tuyo— o el mempool.space público) y no se pide nada sin tu clic; con el
  público hay además que marcar «Entiendo que mempool.space verá desde mi IP todas las direcciones de
  esta cartera, y puede unirlas». El consentimiento es por cartera y por servidor: si cambias de
  servidor, la cartera queda en pausa hasta que lo confirmes allí. La clave solo se guarda (`lb.xpub`)
  si marcas «Recordarla en este navegador»; si no, vive en memoria y se olvida al cerrar o recargar. No va en ningún enlace, ni en la copia
  de seguridad general, ni en «Copiar diagnóstico», ni en «Qué ve tu servidor» (que cuenta esas
  consultas como «Cartera (xpub, en pruebas)», sin la dirección); en pantalla solo se enseña
  abreviada. El nombre nunca sale. En modo pantalla no se anuncia nada (ni nombres ni importes); con la
  pantalla bloqueada o con el respaldo activo, en pausa; en la demo no existe. La borran «Borrar mis
  datos locales» y apagar el interruptor. Pruebas (cada archivo por separado):
  `node --test tests/xpub.test.mjs` (vectores oficiales de BIP 32, 49, 84, 86, 380, 382 y 389,
  RIPEMD-160 contra el de Node, claves privadas, testnet, sumas de control y lo que no se admite),
  `node --test tests/walletscan.test.mjs` (con un servidor simulado: gap limit, topes, de una en una,
  12/min como mucho, sin repetir, fallos y esperas, parar y seguir, pagos que llegan, se confirman, se
  reemplazan o desaparecen, gasto con cambio, lo que se guarda y que solo se piden rutas
  `/api/address/…`) y `node --test tests/wallets-wiring.test.mjs` (que apagado no se importa nada, que
  las consultas van solo al principal y que ni la copia, ni el diagnóstico, ni `push.js`, `pushcard.js`
  o `sw.js` tocan la clave). Medido con el servidor simulado: la búsqueda va a ~12 consultas/min (~9/min
  con un servidor de Electrum que tarda 3,5 s) y después ~2/min por cartera sin saldo.
- **El asesor de fee** no envía nada: calcula con las fees que ya tiene la página.
- **«Quién mina»** (Pulso de la red) pide al servidor principal una cifra pública y general (bloques
  por pool en 24 h), solo al abrir esa vista: no lleva nada tuyo.
- **«¿Cuándo me conviene enviar?»** pide al servidor que estés usando las medianas de fee de los
  bloques del último mes, solo al abrir esa vista: no lleva nada tuyo ni se guarda en el navegador.
- **«Privacidad» en la vista de una tx** se calcula en tu navegador con la tx ya cargada: no pide nada
  más ni consulta el historial de ninguna dirección. La nota va también arriba, en un chip junto a
  las cifras («Privacidad · Buena / Media / Débil», con icono lleno, medio o vacío además del color):
  sale del mismo cálculo y un toque baja al panel. Son indicios estadísticos (direcciones
  reutilizadas, entradas unidas, cambio probable, coinjoin, huella del wallet), no pruebas. Heurísticas
  de Möser y Narayanan (2022), Schnoering y Vazirgiannis (2023), BIP 125 (nSequence), BIP 69 (orden
  de entradas y salidas, solo si el azar lo explicaría menos de 1 vez de cada 720) y BIP 341 (una
  entrada Taproot gastada por script publica sus condiciones). Reconoce también la forma de un
  **Stonewall** (o Stonewall x2: por la forma no se distinguen) por su reparto exacto de la comisión,
  y entonces juntar entradas pesa menos; sospecha un **PayJoin tipo Stowaway** solo con una regla
  estrecha (nunca pasa de «posible»: la mayoría de los payjoins no se ven, a propósito); señala una
  **entrada que sale igual** en una salida, y reconoce una **firma poscuántica experimental (PQSB,
  Espresso Systems)** por la huella de su script, sin decir que proteja: el propio proyecto dice
  que no está auditado. No se miran la posición del cambio, las firmas de R baja o el redondeo de la
  comisión: con una sola tx no se pueden comprobar o no distinguen a nadie. Debajo de la nota dice
  **por qué** sale (lo que más resta y cuánto), qué juega **a favor** y **qué la cambiaría**. Si los
  datos de las entradas que da el servidor no cuadran (importes frente a la comisión, o la misma
  dirección firmando con claves distintas) no afirma reutilización y lo dice; con la tx sin
  confirmar y sin firmas que lo prueben, «varias entradas de la misma dirección» se dice con cautela
  y pesa menos.
  Calibrado con las 6.637 txs de los bloques 978.704 a 978.706 (diciembre de 2026): el 50 % sale
  «Débil» (el 49 % reutiliza alguna dirección), el 26 % «Sin indicios», el 17 % «Buena» y el 7 %
  «Media». Versión, locktime 0 y nSequence final no cuentan como huella: los llevan entre el 20 % y
  el 90 % de las txs. Dice también qué parece la tx (pago con cambio, consolidación, coinjoin, cierre
  de canal, multifirma, inscripción…), con su confianza, y cada hallazgo enseña su evidencia: cuánto
  fiarse, cuándo falla y de dónde sale. «Análisis completo» (se descarga al abrirlo) desglosa la nota,
  la sitúa frente a esa muestra («referencia, no verdad»), señala en el diagrama quién parece dueño
  de qué (forma y color), calcula la entropía de Boltzmann bajo demanda, dice qué cambiaría si la tx
  se hubiera hecho de otra forma, sugiere herramientas (texto sin enlaces, con la fecha en que se
  comprobaron) y genera un informe que se copia o se descarga: todo en el navegador, sin red.
  Detalle y fuentes: `docs/analisis-de-cadena.md` y `docs/herramientas-privacidad.md` (no se publican).
- **«Revisar mi tx antes de enviarla»** (Herramientas → Transacciones): pegas una PSBT (v0 o v2, en
  base64 o hex, o el archivo `.psbt`) o una tx en hex, firmada o no, y se analiza igual que una tx
  publicada, con la fee, las firmas, el RBF y el locktime. Leerla no pide nada: lo que hace falta se
  descarga al abrir la herramienta, y al salir se olvida. Una tx en hex no trae los importes de lo
  que gasta; para completarlos, y solo si lo confirmas tras leer a qué servidor y qué revela (qué
  monedas vas a gastar), se piden las txs anteriores al principal —nunca al respaldo— y cada una se
  comprueba contra su txid. Lo pedido sale en «Qué ve tu servidor».
  Pruebas (casos sintéticos e invariantes, sin dependencias): `node tests/privacy.test.mjs`, `node --test tests/txtype.test.mjs tests/boltzmann.test.mjs tests/privacy-more.test.mjs tests/psbt.test.mjs tests/privacy-formas.test.mjs` (txs reales recortadas, los ejemplos publicados de Boltzmann, los vectores de BIP 174, 370, 173 y 350, fuzzing del lector de PSBT, y Stonewall, Stowaway, PQSB y datos dudosos con txs reales y los esquemas de KYCP.org), `node tests/hitos.test.mjs`, `node --test tests/sound.test.mjs` (que cada sonido se oiga en un altavoz pequeño y no moleste: energía entre 500 Hz y 4 kHz, sobre todo entre 1 y 4 kHz, nada por debajo de 400 Hz ni por encima de 5 kHz, envolventes sin chasquidos que acaban en silencio, la sonoridad de cada aviso con un altavoz de móvil de modelo (BS.1770) y el pico, el orden de sonoridad entre avisos, el reparto cuando coinciden, el volumen y `lb.vol`, y que no queden nodos de audio conectados), `node tests/notify.test.mjs` (qué se promete en cada plataforma) y `node --test tests/calc.test.mjs`.
- **Un enlace no elige por ti a quién se le pregunta por lo tuyo.** Si `?api=` trae un servidor que no
  es el que guardaste en ⚙ ni el por defecto (también si es mempool.space), el mempool se dibuja con él (como
  siempre), pero una franja dice «Este enlace usa *servidor*» y, hasta que pulses «Usar este servidor»,
  no se le pregunta nada de tus txs seguidas, tus direcciones ni tus carteras (y no se escribe `lb.last`).
  La confirmación vale solo para esa visita: vive en memoria, no se guarda y no va en ningún enlace;
  «Ignorar» recarga sin `?api=`, con tu servidor. ⚙ tampoco ofrece guardar ese servidor sin confirmarlo.
  Así, abrir un enlace con un servidor ajeno no le entrega a quien lo opera tu lista de direcciones ni
  de txs (`tests/servers.test.mjs`).
- **Compartir no filtra tu nodo**: el enlace que copia «Compartir» nunca lleva `?api=` de un servidor
  propio o local (solo el de mempool.space, que es público).
- **La imagen para compartir tampoco**: se genera en tu navegador, no se envía a nadie y su único
  sello es `live-blocks.polarzero.dev`; nunca lleva el servidor al que estás conectado. En la de
  una tx puedes ocultar el importe. Lo que hagas después con ella (descargar, copiar, compartir) es
  cosa tuya.
- **Nada interno del nodo**: «Probar conexión» muestra altura, latencia y WebSocket; no se consultan
  versión, peers ni rutas de administración.
- **Abrir ⚙ no pide nada**: ni «Qué ve tu servidor» ni «Conecta tu nodo» hacen consultas; solo
  «Probar conexión» (a la dirección que escribes) y «Comparar» (al respaldo), con tu clic.
- Las peticiones van sin credenciales ni `Referer`.

### Avisos con la app cerrada: qué ve cada parte

Para que un aviso llegue con la app cerrada tiene que mandarlo alguien desde fuera: el servidor de
avisos ([relay/](relay/README.md)), por el servicio push de tu navegador. Es opcional y tx a tx; sin
activarlo no hay ni una petición más. La tabla compara un diseño corriente (JSON por https a un
servidor detrás de Cloudflare, que guarda lo que recibe) con lo que hace Live·Blocks.

| Quién | Diseño corriente | Live·Blocks | Lo que no se puede evitar |
|---|---|---|---|
| **Tu navegador** | la lista de txs con aviso y un secreto para borrarlas | lo mismo (`lb.push`; `lb.relay` si pones tu servidor). Nada sale sin tu clic, ni siquiera la petición de la clave | — (es tuyo; «Borrar mis datos locales» lo borra aquí y en el servidor) |
| **Cloudflare** (delante del servidor; termina el TLS) | tu IP, hora, `User-Agent`, la operación (por la ruta) y, en claro, el txid, tu suscripción push y el secreto | tu IP, hora, `User-Agent`, que pides `/v1/key` o `/v1/op` y paquetes de tamaño fijo (1.638 y 540 bytes). Ni txid, ni suscripción, ni secreto, ni qué operación: van sellados para una clave que solo tiene el servidor. No puede hacerse pasar por él: la app lleva su clave fijada | que usas el servicio, desde qué IP y cuándo; y, por la secuencia, cuándo activas (una activación es `/v1/key` y luego `/v1/op`) |
| **El servidor de avisos, en marcha** (y quien lo opere) | txid, suscripción e IP, y quizá registros de acceso | el txid al activarlo (para ver si existe y si ya está confirmada, y calcular su etiqueta) y al confirmarse (para cifrarte el aviso), y tu suscripción. Tu IP la ve al llegar; para los límites de ritmo guarda solo un hash de tu red (/24 o /64) con una sal al azar, en memoria, que cambia cada hora. Ningún registro | para avisarte tiene que saber qué tx y a dónde enviar |
| **El servidor de avisos, en disco** | los txids en claro, la suscripción y horas exactas | una etiqueta (HMAC-SHA256 del txid con una clave secreta), tu suscripción solo mientras quede algo por avisar y la hora de alta redondeada. Se borra al avisarte, a las 72 h o cuando lo quitas. «Qué guarda de mí» lo enseña | con el disco entero (también la clave de etiquetas) se puede comprobar si un txid concreto estaba; la suscripción va en claro (sin ella no se puede enviar) |
| **Apple, Google, Mozilla o Microsoft** (el servicio push de tu navegador) | que a tu aparato le llega un aviso, cuándo y de qué tamaño (el contenido ya va cifrado por norma) | lo mismo, con todos los avisos del mismo tamaño (262 bytes) y sin `Topic`. El texto lo escribe tu navegador al recibirlo | que tu aparato recibe avisos de este servidor y cuándo (≈ cuando se confirmó tu tx: se puede cruzar con los bloques) |
| **El nodo** (`mempool.polarzero.dev`) | consultas tx a tx mientras esperan | una consulta por tx al activarla (¿existe?, ¿ya confirmada?; dos si aún no la ve), desde la IP del servidor, no la tuya; después, bloques enteros, iguales para todos. Si no la conoce, el servidor de avisos no guarda nada | ese txid, una o dos veces |

Lo que no sale nunca: tu nota, las demás txs que sigues, el servidor de mempool que usas, tu IP
(fuera de Cloudflare y la memoria del servidor) ni nada de antes de pulsar «Activar el aviso». No hay
cuentas ni cookies. **El aviso de prueba** («Aviso de prueba», solo con un aviso ya
activo) es otro sobre sellado del mismo tamaño: el servidor manda a tu suscripción un push de 262
bytes sin txid (`{ v: 1, ping: 1 }`, cifrado para ti, que dura 2 min si no llega) y te dice qué
contestó el servicio push, sin identificadores. No guarda nada nuevo: ni en disco ni en el estado, solo
un contador en memoria por suscripción para su límite (una cada minuto y 5 por hora), que se olvida
a la hora o al borrarse la suscripción.

**Tu propio servidor de avisos** es opcional. En Ajustes → Avisos introduce la dirección HTTPS
y la huella que imprime `node server.mjs keys` en tu servidor. La app comprueba la clave antes
de guardar el cambio. El relé solo se configura a mano y recibe los mismos datos que el oficial.
Volver a comprobar el mismo destino conserva los avisos. Cambiar de destino desactiva el envío
automático, descarta el consentimiento anterior y solicita borrar los avisos de ese servidor.
Si el servidor no confirma el borrado, la app lo indica. Los avisos del relé oficial caducan
en un máximo de 72 horas. Para un relé propio, comprueba también su política de retención.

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

La página usa `script-src 'self'` y envía `Cache-Control: public, max-age=0, must-revalidate, no-transform`
en el HTML. Así pide a Cloudflare que omita la inserción automática de Web Analytics y
mantiene la revalidación al volver a abrir la aplicación.

**El servidor de avisos** (opcional) entra por ese mismo `connect-src https:`: la CSP no ha cambiado.
La app le habla con `fetch` sin credenciales, sin `Referer`, sin caché y sin seguir redirecciones, y
todo lo que manda va en un sobre sellado (ECDH P-256, HKDF-SHA256 y AES-256-GCM, `src/seal.js`) para
una clave fijada en `src/push.js`; si el servidor presenta otra, no se usa. `sw.js` valida cada push
(txid de 64 hex, altura entera) y enseña siempre una notificación, genérica si no se entiende. El
servidor limita orígenes, tamaños y ritmo, y solo envía a los servicios push conocidos, por https y a
IP públicas (sin SSRF). Detalle y modelo de amenazas: [relay/README.md](relay/README.md).

En el código: ni un `innerHTML` (todo dato del servidor entra como texto), txids y hashes validados
con `/^[0-9a-f]{64}$/`, respuestas con tamaño máximo y listas acotadas (un servidor elegido con
`?api=` no puede agotar la memoria), mensajes del WebSocket validados, `?api=` y lo guardado en
`localStorage` validados al leer, y enlaces externos con `rel="noopener noreferrer"`.

## Ejecutar y desplegar

Para la web y las prácticas individuales basta un servidor estático. Para votar en grupo
usa `npx wrangler dev` en local o Workers Builds con la configuración de `wrangler.jsonc`.
El Worker se reserva para `/aula/v1/*` y usa un Durable Object de tipo SQLite por sala.
El resto de los archivos se sirven como recursos estáticos. Para desarrollo sin salas puedes usar

```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

**Cloudflare Pages**: conecta el repositorio, deja el *build command* vacío y pon `/` como
*output directory*. Cada push a la rama conectada redespliega. `_headers` aplica las cabeceras de
arriba; otros servidores lo ignoran (copia las cabeceras a tu nginx o similar). `.assetsignore` deja
`tests/`, `.github/`, `docs/`, `relay/`, `worker/` y `CONTRIBUTING.md` fuera de lo que se publica (con Cloudflare Workers Builds; en otros servidores, no copies esas carpetas). `wrangler.jsonc` describe el sitio para Workers Builds y deja que cada PR tenga su vista previa (`wrangler preview`).

**Avisos con la app cerrada** (opcional): el servidor de avisos es un proceso Node aparte, con su guía
de despliegue en [relay/README.md](relay/README.md). La web solo los ofrece si `RELAY_KEYS`
(`src/push.js`) lleva la clave de sellado de ese servidor; vacía, el interruptor no aparece.

Antes de desplegar tu propia copia:

- El **servidor por defecto es la instancia del autor**. Cámbialo por el tuyo en `DEFAULT_API`
  (`src/servers.js`) o usa `https://mempool.space`.
- `og:url`, `og:image`, `twitter:image` y `canonical` de `index.html`, `es/index.html` y `en/index.html` apuntan al sitio oficial. Revisa también el sello público en `src/brand.js`.
- El **servidor de avisos** es el del autor: en `src/push.js`, pon en `RELAY` y `RELAY_KEYS` los de tu
  relé, o deja `RELAY_KEYS = []` (sin avisos con la app cerrada).

### Qué se descarga al abrir

La pantalla principal carga 22 módulos de JavaScript, unos 192 kB comprimidos con gzip.
`index.html` los adelanta con `modulepreload`. El resto se pide cuando se necesita.

- **Al primer toque o tecla** llegan las herramientas, «Siguiendo», «Direcciones», «Tu actividad»,
  sonido, avisos y modo aprender. Las preferencias o los pagos guardados pueden adelantar esa carga.
- **En dispositivos táctiles** se adelantan los gestos del lienzo. El manejo de las hojas llega al
  primer toque o al cabo de 1,5 s en el teléfono. El gesto para recargar se pide al primer toque.
- **Al tocar el lienzo o abrir una transacción** se cargan la ficha y el análisis de privacidad.
- **Al abrir cada función** llegan la grabación, la imagen para compartir, el explorador, la guía de
  tarifas, la repetición, los informes, el diálogo del servidor y la demo, entre otros paneles.

Si falla la red con la escena ya abierta, el menú básico permite consultar la guía, pausar y
reintentar. Para volver a abrir la app desde cero hace falta conexión. En español no se pide
ningún diccionario. El de inglés, portugués o francés se adelanta con `src/theme.js`.

`node --test tests/startup.test.mjs` falla si un módulo diferido vuelve al arranque, si la lista de
`modulepreload` deja de coincidir con lo que `src/main.js` importa de entrada o si el arranque pasa de
195 kB comprimidos.

### Probar los recorridos de interfaz

Con Playwright y Chromium disponibles, sirve la copia local en el puerto 3000 con
`python3 -m http.server 3000 --bind 127.0.0.1`. En otra terminal, desde este directorio, ejecuta

```sh
NODE_PATH=$(npm root -g) node tests/visual/portada.mjs
NODE_PATH=$(npm root -g) node tests/visual/en-vivo.mjs /tmp/live-blocks-vivo
NODE_PATH=$(npm root -g) node tests/visual/piezas.mjs /tmp/live-blocks-piezas
NODE_PATH=$(npm root -g) node tests/visual/inmersivo.mjs /tmp/live-blocks-inmersivo
NODE_PATH=$(npm root -g) node tests/visual/escena.mjs /tmp/live-blocks-escena
NODE_PATH=$(npm root -g) node tests/visual/recorridos.mjs /tmp/live-blocks-recorridos
NODE_PATH=$(npm root -g) node tests/visual/herramientas.mjs /tmp/live-blocks-herramientas
NODE_PATH=$(npm root -g) node tests/visual/imagen.mjs /tmp/live-blocks-imagen
NODE_PATH=$(npm root -g) node tests/visual/seguimiento.mjs /tmp/live-blocks-seguimiento
NODE_PATH=$(npm root -g) node tests/visual/ambiente.mjs /tmp/live-blocks-ambiente
NODE_PATH=$(npm root -g) node tests/visual/presion.mjs /tmp/live-blocks-presion
NODE_PATH=$(npm root -g) node tests/visual/servidor.mjs
NODE_PATH=$(npm root -g) node tests/visual/capturas.mjs /tmp/live-blocks-capturas '/?demo=1&lang=es'
```

Si ya tienes Chromium instalado, puedes indicar su ejecutable con `CHROMIUM_PATH`.
Los recorridos usan la demo local y emulación táctil. `servidor.mjs` usa respuestas locales de
Esplora y WebSocket para probar la plantilla, una actualización perdida, una reorganización y un error de consulta sin conectarse
a un nodo externo. Requiere Playwright 1.48 o posterior. Para verificar el comportamiento de
los gestos nativos se necesita además una prueba en dispositivos físicos.

## Estructura

- `index.html`, `style.css` – página y estilos
- `src/assembly.js` – disposición estable del candidato, cola, minado, lupa y repetición de la vista En vivo
- `docs/` – capturas, vídeo del README y notas de investigación del panel «Privacidad» (`analisis-de-cadena.md`, `herramientas-privacidad.md`). No se publican con el sitio (`.assetsignore`)
- `_headers` – cabeceras de seguridad y caché para Cloudflare Pages
- `brand/`, `es/`, `en/` y `src/brand.js` – firmas, tarjetas sociales, presentaciones y sello de las exportaciones
- `favicon.svg`, `favicon-1…3.svg` según la congestión, variantes PNG y `apple-touch-icon.png` – iconos del sitio
- `manifest.webmanifest`, `manifest-en.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable.png` – para instalarla como app
  («Añadir a pantalla de inicio»), con dos atajos a enlaces que ya existen (`?screen=1` y `?demo=1`).
  Sin red no se abre: no cachea la página ni la API.
- `sw.js` – service worker mínimo, solo para notificaciones (en móvil una página no puede crearlas
  ella sola, y en ordenador también se usa). No cachea ni intercepta peticiones (sin `fetch`): muestra
  la notificación que la página le pide y, si activaste avisos con la app cerrada, la de cada push
  (validado; si no se entiende, una genérica) y la del aviso de prueba («Prueba de aviso», que se cierra
  sola y le dice a la página abierta que llegó). Al tocar un aviso, busca una ventana compatible.
  Al abrir una ventana nueva el destino va en el fragmento `#notice=`, que se retira al iniciar
  y queda fuera de la petición HTTP inicial. Abrir una transacción puede consultar el txid al nodo.
  Se registra únicamente al activar o probar los avisos, con tu clic. Los textos de los
  push van en el propio archivo en es/en/pt/fr (el idioma, de IndexedDB o del sistema: ver «Idioma»).
  Sin conexión hay un solo mensaje, la franja bajo la cabecera: «Sin conexión» (o «Sin red», si es el
  equipo el que no tiene) y «Reintentar», que insiste sin recargar. Con datos en pantalla se quedan y,
  pasado un minuto, la franja dice desde cuándo («· hace N min»); vuelve sola. Sin datos (el servidor
  no contesta al abrir) el mosaico fantasma deja de decir «Conectando…» y «Detalles» despliega lo
  técnico: a quién se llamó, qué contestó, «Cambiar servidor» y «Ver la demo»
- `src/main.js` – cabecera, etiquetas, cadena, buscador y teclado
- `src/server-view.js` – ajustes y diagnóstico del servidor al abrir el diálogo
- `src/tiles.js` – texturas de relieve, separación y luz compartidas por las vistas
- `src/api.js` – cliente REST/WebSocket: validación, límites, reconexión, respaldo automático y
  peticiones con cobertura
- `src/tx.js` – vista de transacción
- `src/privacy.js` – panel «Privacidad»: hallazgos, nota y «qué cambiaría si…»; puro, con tests
- `src/txtype.js`, `src/script.js` – qué parece una tx (coinjoin, Stonewall, posible PayJoin, Lightning, multifirma, Runes, PQSB…) y lo que dicen sus scripts; puros, con tests (y la calibración en `tests/fixtures/calibracion-formas.json`, de `tests/tools/calibrate.mjs`)
- `src/privacy-more.js` – «Análisis completo» (se carga al abrirlo); `src/boltzmann.js` – entropía de Boltzmann, pura, con tests;
  `src/privacy-tools.js` – herramientas sugeridas y su fecha de comprobación; `src/privacy-sample.js` – la muestra del percentil
- `src/review.js` – «Revisar mi tx antes de enviarla» (se carga al abrirla); `src/psbt.js` – lector de PSBT (BIP 174 y 370) y de txs en hex, con direcciones (base58check, bech32 y bech32m); puro, con límites y tests
- `src/inspection.js` – plantilla previa, filtros, comparación y decisiones de lectura en directo
- `src/explore.js` – lista de transacciones, comparación A/B y guía de tarifas
- `src/report.js` y `src/block-stats.js` – informe de bloque, distribución de tarifas y filtros locales
- `src/settings.js` – índice y secciones de Ajustes
- `src/tools.js`, `src/tool-catalog.js` – menú Herramientas (fichas, pestañas, filtro) y paleta `Ctrl+K`
- `src/advisor.js` – asesor de fee «¿Cuánto pago?»
- `src/alerts.js` – «Aviso de comisión»: avisos de fee locales (umbral, histéresis y notificación)
- `src/platform.js` – detección de iOS, instalación y estado del permiso de notificaciones
- `src/notify.js` – permiso de notificaciones, notificación de prueba, `show()` (primero vía `sw.js`,
  si no directa, con un resultado comprobado) y qué puede llegar en cada plataforma, con tests
- `src/swlang.js` – copia `lb.lang` en IndexedDB (base `lb`) para que `sw.js` escriba los push en tu
  idioma; solo con `sw.js` registrado, sin red, la borra «Borrar mis datos locales»; con tests
- `src/avisos.js` – el control «Avisos» (Apagados · Con la app abierta · También cerrada) y las
  secciones Sonido y Avisos de Ajustes: probar, iPhone en silencio, «Pantalla encendida» (Wake Lock),
  «Qué sale y quién lo ve», lo que guarda de mí, borrar y «Tu propio servidor de avisos»
- `src/push.js` – «Aviso con la app cerrada»: suscripción push y operaciones selladas con el
  servidor de avisos (clave fijada, `lb.push`, `lb.relay`), pasos con tiempo máximo, caducidad, aviso
  de prueba y una frase con qué hacer para cada fallo, con tests
- `src/pushcard.js` – su tarjeta en la vista de la tx (consentimiento junto al botón, activar,
  probar, quitar; pasos para instalarla en iPhone) y las piezas que comparten «Siguiendo» y
  Ajustes
- `src/seal.js` – el sobre sellado con WebCrypto; da los mismos bytes que el del relé (test con vector)
- `src/watch.js` – txs seguidas: lista local, banda de espera y aviso al confirmarse
- `src/follow.js` – panel «Siguiendo»: una tarjeta por tx seguida, nota, el control «Avisos», la 🔔 de
  cada tx y CSV
- `src/plain.js` – la frase que se lee al tocar un cuadrado (cuánto paga frente a todos los que esperan, no solo los que se ven, y qué le espera), con tests
- `src/follow-calc.js` – cálculos puros de ese panel (urgencia, ETA, atasco, nota, CSV, copia), con tests
- `src/addrs.js` – panel «Direcciones»: lista local (`lb.addr`), consultas mientras la app está abierta,
  tarjeta del servidor público y avisos; y el interruptor de *Carteras (xpub)* (`lb.xpubon`), que es lo
  único que importa `wallets.js`, y solo encendido
- `src/addr.js` – leer y comprobar una dirección (base58check, bech32, bech32m) y decir qué es lo que no
  lo es (txid, Lightning, xpub, clave privada…); puro, con tests
- `src/addrwatch.js` – lo puro de «Direcciones»: la lista, sanear lo que contesta el servidor, qué ha
  cambiado (pago nuevo, confirmado, reemplazado, desaparecido), el ritmo de las consultas y las frases; con tests
- `src/recap.js` – vista «Tu actividad» y aviso local de tx fuera del mempool; guarda el registro (`lb.log`)
- `src/journal.js` – lo puro de «Tu actividad»: el registro acotado (200 / 90 días), las cuentas por hoy / 7 /
  30 días en tu zona o en UTC (media, mediana, máxima, fee) y las frases; con tests
- `src/xpub.js` – *Carteras (xpub)*, en pruebas: leer xpub/ypub/zpub y descriptores sencillos y derivar sus
  direcciones (secp256k1 con BigInt, BIP 32 público, RIPEMD-160, BIP 86); puro, con los vectores oficiales.
  Como los dos siguientes, solo se descarga con el interruptor encendido
- `src/walletscan.js` – lo puro de las carteras: el presupuesto de consultas (`W`: de una en una, 5 s,
  12/min, 2 min sin repetir, esperas), la búsqueda con *gap limit* que se para y se sigue, qué se
  sondea en cada ronda, los avisos con el saldo de toda la cartera, lo que se guarda (`lb.xpub`) y las frases; con tests
- `src/wallets.js` – su parte en el panel «Direcciones»: la tarjeta de antes de empezar, la de cada
  cartera, el ritmo medido, las pausas y los avisos
- `src/icons.js` – iconos propios de las fichas (SVG creado con el DOM)
- `src/play.js` y `play.css` – portada de Aprender y clase en pantalla: pasos, notas, reloj y teclado
- `src/play-lessons.js` – las clases de 30 a 60 minutos: textos en español e inglés, tiempos y notas
- `src/play-games.js` y `src/play-model.js` – los juegos y sus reglas; las reglas son puras, con tests
- `src/play-art.js` – ilustraciones de las clases en canvas
- `src/classroom.js` y `classroom.css` – talleres y pizarras, sesiones de clase y controles
- `src/class-plan.js` y `src/class-studio.js` – guion, duración, navegación y avance por modo
- `src/class-foundations.js` y `src/class-foundation-art.js` – los ejemplos iniciales y las escenas guiadas de los talleres
- `src/class-objects.js` y `src/class-legend.js` – ilustraciones comunes y sus definiciones. `node tests/visual/laminas.mjs` regenera las dos láminas A4 con Playwright y Chromium.
- `src/class-cases.js` y `src/class-teams.js` – casos guiados y retos de equipo en español e inglés
- `src/class-scenario.js` – relojes UTC, mínimos de los nodos y estados de los intentos de Lightning
- `src/class-evaluation.js` y `src/class-review.js` – casos abiertos por taller y corrección paso a paso
- [Generación de guías y fichas](docs/print/README.md) – exportación opcional para imprimir en español e inglés
- `src/class-rounds.js`, `src/class-experiments.js` y `src/class-tiles.js` – fichas, reglas y comprobación de respuestas de los talleres
- `src/class-board.js` y `src/class-model.js` – pizarra, muestra del nodo y ejercicios simulados
- `src/class-journey.js` – escenas del viaje de un pago y sus descripciones accesibles
- `src/class-qr.js` y `src/class-text.js` – QR local y textos de aula en cuatro idiomas
- `src/learn.js` – modo aprender: los «?», su globo y el glosario
- `src/learn-text.js` – sus frases (término, frase corta, «más»), con test de longitud y peso
- `src/flags.js` – marcas de cada tx (RBF, CPFP, OP_RETURN), rasgos resaltables y la cuenta del pico de entrada; puro, con tests
- `src/theme.js` – aplica el tema guardado antes de pintar y adelanta el diccionario del idioma (script clásico, sin red propia)
- `src/store.js` – lo único que escribe en `localStorage` (claves `lb.*`): bloqueada no escribe, «Borrar mis datos» lo congela, y si no se puede guardar lo tiene en memoria y lo cuenta
- `src/node.js` – ⚙: «Qué ve tu servidor» y el diagnóstico de «Probar conexión»
- `src/report.js` – informe del bloque (pool, recompensa, lleno, mediana, las 3 txs más grandes) y «Verificar este bloque»
- `src/moment.js` y `src/moment-player.js` – registro temporal y reproducción del cierre observado
- `src/replay-view.js` – controles de repetición que se cargan al abrir el reproductor
- `src/replay.js` – el plan de «Ver cómo se llenó» (orden por hora de llegada o por fee); puro, con tests
- `src/verify.js` – las cuentas de la verificación (encabezado, objetivo de `bits`, raíz de Merkle, SHA-256 de reserva); puro, con tests sobre bloques reales
- `src/sound.js` – avisos sonoros opcionales (Web Audio, sin archivos): las partituras de cada aviso
  en cada estilo (Clásico, Marimba, Calma, Mínimo),
  la síntesis (parciales con su caída y su sostén, mazo de ruido, sala generada), volumen, limitador y
  techo de −1 dBTP, el reparto cuando coinciden, desbloqueo con el gesto, reanudación al volver, estado honesto
  («listo», «bloqueado») y prueba con la señal medida; con tests. Cómo se midió (OfflineAudioContext
  en Chromium: pico verdadero, sonoridad BS.1770 también con un altavoz de móvil de modelo, bandas,
  clics y cola) está en la cabecera del archivo. `tests/sound.test.mjs` vigila el clásico y la salida;
  `tests/sound-styles.test.mjs`, cada aviso de cada estilo, sintetizado muestra a muestra con
  `tests/helpers/audio-render.mjs` (un Web Audio de bolsillo; comparado con Chromium, la diferencia queda 70 dB o más por debajo del pico, salvo un golpe de ruido en dos avisos)
- `src/video.js` – vídeo local de la escena y tarjeta del próximo bloque en vídeo o PNG
- `src/pulse.js` – «Pulso de la red»: ¿está barato?, ritmo, ajuste de dificultad, halving y mínimo del mempool
- `src/besthour-view.js` – «¿Cuándo me conviene enviar?»: la petición, el mapa de calor (con teclado), su tabla, el resumen, las próximas 24 h y la fee de ahora
- `src/besthour.js` – sus cuentas: leer `fee-rates`, día y hora en cualquier zona (cambios de hora incluidos), mediana de datos agrupados, patrón, mejor ventana y color; puro, con tests (y datos reales de un mes en `tests/fixtures/`)
- `src/calc.js` – cálculos puros de esas piezas (percentil, ritmo, épocas, hija CPFP, color por pool), con tests
- `src/pip.js` – ventana flotante (Document Picture-in-Picture) con altura, fee y reloj
- `src/pull.js` – tirar hacia abajo para recargar en pantallas táctiles: la cuenta del gesto (pura), la pastilla que sigue al dedo y qué hace «recargar» (solo si el sitio contesta; si no, reintenta); con tests (`tests/pull.test.mjs`)
- `src/touch.js` – gestos táctiles del lienzo: arrastrar para explorar (con inercia y borde que cede), pellizcar y deslizar entre bloques (el toque no se toca: es el `click` de siempre); la cuenta del gesto es pura (sin DOM ni reloj) y sus reglas van escritas arriba del archivo; con tests (`tests/touch.test.mjs`)
- `src/sheet.js` – bajar con el dedo las hojas del teléfono para cerrarlas (como en iOS): qué es de la hoja y qué de su lista, cuándo se cierra y el muelle al volver; la cuenta es pura y sus reglas van escritas arriba del archivo; con tests (`tests/sheet.test.mjs`)
- `src/hitos.js` – hitos de un bloque (altura redonda, ajuste, halving, récord entre los recientes)
- `src/compare.js` – comparador de dos bloques (cifras, mosaicos y diferencias en palabras)
- `src/card.js` – imagen para compartir (PNG en canvas): mempool, bloque o tx en cuatro medidas
- `src/scene.js` – lienzo: maquetado del mempool por lotes y animaciones
- `src/grid.js` – rejilla de huecos del mempool (franja del próximo bloque y cola)
- `src/pack.js` – empaquetado de cuadrados (1 celda = 25 vB)
- `src/color.js` – escala de color por fee
- `src/format.js` – números, fechas y URL limpia, en el formato del idioma
- `src/i18n.js` – idioma de la interfaz: ``T`…` ``, `tr()` y el cambio sin recargar
- `src/i18n-en.js` – diccionario inglés (solo se descarga en inglés)
- `src/i18n-pt.js` – diccionario portugués de Brasil (solo se descarga en portugués)
- `src/i18n-fr.js` – diccionario francés (solo se descarga en francés)
- `src/demo.js` – fuente simulada para `?demo`
- `relay/` – el servidor de avisos (Node 18+, sin dependencias), su unidad systemd, el bloque de Caddy
  y la guía de despliegue ([relay/README.md](relay/README.md)). No se publica con el sitio

## Créditos y fuentes

El panel «Privacidad» y la detección de tipos de tx se apoyan en trabajo ajeno. Aquí queda dicho, aunque la licencia no lo exija:

- **[am-i.exposed](https://am-i.exposed/)** (MIT): se miró solo como guía de qué formas y heurísticas existen y cómo se explican. No se copió su código, ni sus textos, ni su puntuación: los pesos, los umbrales (80 y 50) y las reglas de este proyecto son propios, y están calibrados y documentados en [docs/analisis-de-cadena.md](docs/analisis-de-cadena.md). Una nota que suma y resta puntos es un enfoque corriente en este tipo de herramientas.
- **LaurentMT / OXT** (entropía de Boltzmann y análisis de importes) y **Samourai/Ashigaru** (Stonewall, Stonewall x2, Stowaway), de cuyas descripciones públicas salen esas formas.
- **Espresso Systems** ([PQSB](https://github.com/EspressoSystems/PQSB)), para reconocer sus firmas poscuánticas experimentales.
- **mempool.space** (API y datos) y el resto de fuentes de [docs/analisis-de-cadena.md](docs/analisis-de-cadena.md#10-fuentes).

Si crees que falta alguien, o que algo se parece demasiado a tu trabajo, abre un issue y se corrige.

## Licencia

[MIT](LICENSE). Úsalo, cámbialo y compártelo; solo conserva el aviso de copyright.
