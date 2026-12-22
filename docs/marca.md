# Revisión de Live·Blocks

**Rama de diseño, 13 de diciembre de 2026.** La base es `7dabe07` (0.17.0). Esta propuesta separa la identidad de cualquier cambio de dominio. El sitio oficial sigue en `https://live-blocks.polarzero.dev`. El dominio futuro, su alta en Cloudflare y la publicación requieren aprobación independiente. Sigue pendiente revisar la posible confusión con Liveblocks.io.

## Qué probar en la copia de revisión

| Ruta relativa | Resultado esperado |
|---|---|
| `/es/` y `/en/` | Presentación bilingüe con dos entradas y una tarjeta social estática por idioma. El selector conserva la presentación y usa enlaces locales. |
| `/` | Abre el directo. La firma de la cabecera lleva a la presentación en otra pestaña, sin la búsqueda, el nodo, la transacción ni el fragmento de la página de origen. En modo bloqueado es inerte. |
| `/?demo=1&lang=es` | Datos simulados, indicador DEMO y cuatro vistas. Revisar móvil, teclado, tema claro, movimiento reducido y ahorro. |
| `/?demo=1&view=explorer&lang=en` | Explorador en inglés. Comprobar la lupa, el informe y el texto de la cabecera tras un evento. |
| `/?demo=1&learn=play&lang=es` | Las cuatro clases. Es lo que abre «Probar una clase» en las portadas, allí con la red real y no con la demo. |
| `/?demo=1&learn=center&lang=es` | Aula con doce talleres. La primera visita empieza en «¿Qué es Bitcoin?». Cambiar entre explicar y practicar sin salir del taller. |
| `/?demo=1&learn=work-mempool&lang=es#practice-30-build` | Práctica del paso 8. Probar A y C o B y D, avanzar, comprobar las tres plazas y comparar la respuesta anterior. |
| `/?demo=1&learn=work-mempool&lang=es#practice-60-6-team` | Enlace anterior al reto en equipo de los dos nodos. Ahora es el paso 16. Se consume el fragmento al entrar. Marcar 7, 8 y 9, comparar y localizar las dos diferencias. |
| `/?demo=1&learn=work-lightning&lang=en#practice-60-example` | Primer ejemplo en inglés, paso 2. El nombre de la escena es estable. |
| `/?demo=1&learn=work-lightning&lang=en#practice-60-2` | Enlace anterior a la práctica de liquidez en inglés. Ahora es el paso 5. Revisar el QR y la vuelta al taller. |

La raíz mantiene metadatos sociales en español. Para compartir en inglés con lectores que no ejecutan JavaScript se usa `/en/`. En la vista previa, inspeccionar las imágenes **locales** en `/brand/og-es.png` y `/brand/og-en.png`. Las URL absolutas de los metadatos señalan al host oficial. Un servicio social externo no puede consultar una vista privada. Validar su caché al publicar.

La firma y el símbolo proceden del kit. La pieza superior derecha se acerca al conjunto al minarse un bloque, si las preferencias de movimiento lo permiten. El punto medio es fijo. La escala de comisiones, el indicador de conexión y los colores de congestión del favicon conservan su función. Las exportaciones usan el sello del sitio, aun con un nodo privado. Las ilustraciones sociales no incorporan sesiones ni transacciones reales.

## Inventario para el cambio canónico

| Referencia | Decisión pendiente de aprobación |
|---|---|
| `index.html`, `es/index.html`, `en/index.html` | Cambiar juntos `canonical`, `og:url`, `og:image` y `twitter:image`. Mantener la ruta de idioma y comprobar PNG de 1200 × 630, sus textos alternativos y los enlaces relativos. |
| `src/brand.js` → `src/card.js`, `src/video.js` | Cambiar el único `SITE` de las marcas de agua. Evitar tomarlo de la barra de direcciones. |
| `README.md`, portafolio, publicaciones y perfiles | Revisar las 31 menciones al host en el README, ejemplos y capturas. Regenerar ficha y ZIP externos. Los vídeos históricos se identifican como tales. |
| `fichas-es.pdf`, `fichas-en.pdf` | Los enlaces al pie de las doce hojas abren la práctica inicial del taller, sin soluciones. Actualizar también esos destinos. |
| `aula.pdf`, `talleres-es.pdf`, `talleres-en.pdf` | Hay 28, 49 y 49 apariciones literales del host, respectivamente. Regenerar enlaces y QR nuevos, comprobarlos al imprimir y mantener operativos los ya distribuidos. |
| `src/class-model.js`, `src/class-plan.js`, `src/class-session.js`, `src/format.js` | Las URL dependen del origen. Comprobar en cada host ejercicio, consulta y fragmento. La invitación de la sala es privada. No registrar códigos ni enlazar salas reales desde un informe. |
| Manifiestos, iconos, `sw.js`, `src/swlang.js`, `src/store.js` | Se mantienen rutas relativas e identidad `/`. Permisos, almacenamiento, instalación y suscripción pertenecen al origen. Conservar la app instalada anterior. No copiar datos entre dominios. |
| `relay/server.mjs`, `relay/live-blocks-relay.service`, `relay/README.md` y pruebas | El origen de CORS se trata aparte. Distinguir la configuración efectiva de los valores por defecto, ejemplos, casos de prueba y contacto VAPID. |
| `tests/brand.test.mjs`, `tests/visual/portada.mjs`, pruebas de Aula, arranque, push y relé | Actualizar las expectativas canónicas. Mantener casos con el host anterior mientras siga admitido. |

Preservar los servicios `mempool.polarzero.dev`, `mempool.space`, `push.polarzero.dev` y `pay.polarzero.dev`, sus rutas y sus claves. Los identificadores técnicos de las copias, el protocolo de sellado y los nombres de archivo siguen usando guion. Ningún reemplazo global de dominios.

## Plan de activación futura

1. Tras aprobación y compra por el titular, comprobar la zona activa, el certificado, la revisión en servicio, el Worker y la configuración efectiva del relé. Guardar la última versión sana y la lista de orígenes anterior. Coordinar una ventana sin clases activas para cualquier operación que pueda interrumpir conexiones.
2. Publicar primero la identidad en el host vigente solo si se aprobó. Comprobar ambas portadas, el directo, la aplicación instalada y los avisos. La dirección oficial se mantiene.
3. Añadir el dominio raíz aprobado como dominio personalizado del **mismo Worker**. Conservar estáticos, `/aula/v1/*`, el enlace `AULA`, la clase `Aula` y sus datos. Mantener el host anterior. Evitar redirecciones y un segundo namespace. Mantener el host de ensayo sin indexar hasta aprobar el corte.
4. El diagnóstico inicial aportado con el kit dio **204** para el origen vigente y **403** para el futuro en el preflight de `/v1/op`. Solo con autorización, configurar en el relé dos orígenes exactos en `ALLOW_ORIGIN`, separados por una coma. Primero `https://live-blocks.polarzero.dev` y después el origen HTTPS del dominio raíz verificado. La lista concreta queda en el informe privado de revisión hasta confirmar la titularidad. Sin comodines, subdominios implícitos, barras finales ni cambios de VAPID, sellado o nodo.
5. Verificar por separado el preflight para POST en cada origen. Ambos deben responder 204 con su propio `Access-Control-Allow-Origin`. Un tercer origen debe recibir 403. Validar en dispositivos de prueba propios la instalación, la notificación local, el push y su apertura con la app cerrada. Pedir un nuevo permiso solo tras un gesto explícito. Anunciar el cambio solo después de comprobar ambos orígenes.
6. Repetir la matriz de rutas en ambos hosts, iPhone físico y escritorio. Comprobar datos en vivo, respaldo, un bloque y una transacción pública, consulta y fragmento, idiomas, PDF, QR, alta y reentrada de alumno, votos y cierre. Verificar que una sala activa del host anterior sigue operativa.
7. Con la validación completa y autorización de corte, actualizar las referencias de la tabla, revisar la indexación del nuevo host y publicar los materiales nuevos. Mantener el anterior disponible para enlaces, PWA, notificaciones y salas. Cualquier retirada o redirección futura se decidirá por separado.

## Marcha atrás

1. **En esta revisión** basta cerrar el borrador o detener la vista previa. No hay cambios operativos que deshacer.
2. **Tras una activación futura**, detener el anuncio y devolver los enlaces, las tarjetas y la dirección canónica al host anterior. Si falla la versión, restaurar el último artefacto sano del mismo Worker o revertir los commits de interfaz. Mantener el enlace AULA, las sesiones y las claves.
3. Si se añadió un alias, retirarlo solo cuando no queden salas o instalaciones que lo necesiten. Restaurar la lista de orígenes guardada cuando ya no dependa de ella ningún cliente nuevo. Validar de nuevo los preflights y la denegación del origen retirado.
4. Confirmar que la URL anterior abre los QR impresos, los talleres y las PWA existentes. Repetir la prueba de aviso y clic, el voto de Aula y el directo. No borrar registros, almacenamiento, suscripciones ni permisos de usuarios.

## Repetir la revisión

La CI usa `node --test --test-concurrency=1 tests/*.mjs` y el control de inserción de HTML de `.github/workflows/ci.yml`. Los recorridos están en `tests/visual/` y se ejecutan con Playwright contra una copia local en el puerto 3000. Ver [CONTRIBUTING.md](../CONTRIBUTING.md). Para las conexiones de Aula hace falta además el Worker en modo local. No se necesita una cuenta de producción.

En esta rama se revisaron en Chromium la portada, ambos idiomas, el directo, el Explorador, el modo inmersivo, los informes, las exportaciones, la privacidad, los avisos con permisos simulados y el acceso a Aula. En Chromium y WebKit se decodificó el QR de práctica desde la imagen de pantalla y se resolvió el reto en español e inglés en un origen largo de prueba. En una sala aislada se decodificó la invitación, se probó salir y regresar y se cerró una encuesta con 60 votos de dos alumnos en navegador y 58 clientes simulados.

La validación PWA incluyó manifiestos e iconos, registro local del service worker, comprobación de instalabilidad en perfiles limpios de Chromium y acceso directo a Aula. Quedan para la activación el dispositivo físico, la entrega push de extremo a extremo, los dominios en paralelo y la lectura de las tarjetas ya públicas por cada red social.
