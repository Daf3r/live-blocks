# Relé de avisos push (`relay/`)

Un proceso Node pequeño que avisa a tu navegador —también a un iPhone con la app cerrada— cuando se
confirma una tx que le pediste vigilar. Es lo único de live-blocks que no es la página estática: no se
publica con el sitio (`.assetsignore`) y la web solo le habla por `fetch`, y solo cuando activas el
aviso en una tx. Sin dependencias (solo módulos de Node), **Node 18.19.1 o más reciente**.

- `server.mjs` – el relé: HTTP en 127.0.0.1, sobres sellados, vigilancia por bloques, envío y estado.
- `push.mjs` – cifrado de Web Push (RFC 8291, `aes128gcm`) y JWT de VAPID (RFC 8292) con `node:crypto`.
- `seal.mjs` – el sobre sellado entre la app y el relé (la otra mitad, con WebCrypto: `src/seal.js`).
- `live-blocks-relay.service` – unidad de systemd (límites de memoria y CPU, aislamiento).
- `Caddyfile` – el bloque de Caddy para `push.polarzero.dev`.

Qué ve cada parte (tu navegador, Cloudflare, el relé, Apple/Google/Mozilla y el nodo), antes y después
de estas medidas, y lo que no se puede evitar: [README principal → Avisos con la app cerrada: qué ve
cada parte](../README.md#avisos-con-la-app-cerrada-qué-ve-cada-parte).

**Huella de la clave de sellado oficial** (push.polarzero.dev): `6b5d 0b91 c882 c4ca b283 6248 3a64 9d3e`
(SHA-256 de la clave pública, primeros 16 bytes; la imprime `node server.mjs keys` y `GET /v1/key` sirve
la clave). Va, como clave, en `RELAY_KEYS` de `src/push.js`. Mientras `RELAY_KEYS` esté vacía, la web no
ofrece el aviso con la app cerrada.

## Cómo funciona

1. Al seguir una tx («☆ Seguir»), su vista enseña la tarjeta «🔔 Avisarme aunque cierre la app» (o,
   en *Siguiendo*, el interruptor de esa tx). Junto al botón dice qué sale y a quién; nada sale hasta
   pulsar «Activar el aviso», y el permiso de notificaciones se pide en ese mismo clic.
2. La app pide `GET /v1/key` y comprueba que la clave de sellado que presenta el relé es la que lleva
   fijada (`RELAY_KEYS`). Si no lo es, no se usa («podría haber alguien en medio»).
3. Se suscribe al servicio push del navegador (Apple, Google, Mozilla o Microsoft) con la clave VAPID
   del relé y manda, **sellado**, `{ op: 'sub', tx, endpoint, claves, vapid }` a `POST /v1/op`.
4. El relé pregunta una vez al nodo por esa tx. Si ya está confirmada, lo dice y no guarda nada. **Si
   el nodo no la conoce, tampoco**: responde `{ s: 404, error: 'unknown_tx' }` (antes espera 1,5 s y
   pregunta una vez más, por si acabas de enviarla y aún no le ha llegado). Si existe y espera, guarda
   una **etiqueta** (HMAC del txid con una clave secreta), la suscripción y la caducidad (72 h), y
   responde, sellado, con un secreto para poder borrarlo luego (no hay cuentas).
5. Mira la punta de la cadena cada ~20 s. Por cada bloque nuevo baja su lista de txids una vez, calcula
   la etiqueta de cada uno y la cruza con las que vigila. Coste por bloque: 3 peticiones al nodo, haya
   1 o 2.000 suscripciones. Si estuvo parado, se pone al día con los 20 últimos bloques y baja los
   anteriores de uno en uno, cada 30 s (ver «Carga»).
6. Al confirmarse, cifra para tu navegador `{ v: 1, tx, h }` relleno a tamaño fijo (262 bytes en el
   cable) y lo envía por el servicio push (TTL 12 h, urgencia alta, sin `Topic`). Lo borra al
   entregarlo; si el servicio dice 404/410, borra la suscripción entera.
7. `sw.js` lo recibe y enseña «Transacción confirmada · txid corto · bloque #N». Si el mensaje no se
   entiende, enseña uno genérico (iOS exige una notificación por cada push).
8. **Aviso de prueba** (opcional, con un aviso ya activo): «Enviarme un aviso de prueba» manda,
   sellado, `{ op: 'ping', s }`. El relé envía en ese momento a tu suscripción `{ v: 1, ping: 1 }`
   (sin txid), cifrado y del mismo tamaño que un aviso de verdad (262 bytes, TTL 120 s, urgencia alta,
   sin `Topic`), y responde, sellado, lo que dijo el servicio push: `{ s: 200, sent: true, svc, code }`
   o `{ s: 502, error: 'push', why, svc, code, reason? }` con `why` = `gone` (404/410: la suscripción
   ya no existe, y se borra como con un aviso), `auth` (401/403: firma VAPID o reloj), `rate` (429),
   `down` (5xx o sin respuesta) o `bad`; `reason` es el motivo que da el servicio (p. ej.
   `BadJwtToken`, solo letras, cifras y `._-`, 40 como mucho). Nunca un endpoint ni un txid. `sw.js`
   enseña «Prueba de aviso» y se lo dice a la página abierta, que pone «✓ Ha llegado». No guarda
   nada nuevo: ni en `state.json` ni en el estado; su límite (1 por minuto y 5 por hora por
   suscripción, 600 por hora en total) es un contador en memoria que se borra a la hora o con la
   suscripción. Pasado el límite: `{ s: 429, error: 'rate', wait }` (segundos).

## Despliegue paso a paso (VPS con Caddy, detrás de Cloudflare)

Datos de este despliegue: VPS `140.82.26.218` (1 GB), Caddy en el propio VPS, Cloudflare con la nube
naranja, nodo en `https://mempool.polarzero.dev` (otra máquina). Todo se copia tal cual; donde pone
`TU_USUARIO`, tu usuario de SSH.

### 0. Comprobar Node

```bash
node -v        # v18.19.1 o más reciente (en Ubuntu 24.04: sudo apt install nodejs)
which node     # /usr/bin/node (si es otra ruta, cámbiala en ExecStart de la unidad)
```

### 1. DNS (Cloudflare)

DNS → *Add record*: tipo `A`, nombre `push`, IPv4 `140.82.26.218`, *Proxy status*: **Proxied** (nube
naranja), TTL *Auto*. (Si tus otros sitios tienen también `AAAA`, añade el suyo igual.)

### 2. Usuario y carpetas

```bash
sudo useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin lbrelay
sudo install -d -o root -g root -m 0755 /opt/live-blocks-relay
sudo install -d -o lbrelay -g lbrelay -m 0700 /var/lib/live-blocks-relay
```

El código es de `root` (el relé no puede cambiarlo); el estado y las claves, de `lbrelay`, 0700/0600.

### 3. Copiar el relé

Desde tu ordenador, en la carpeta del repositorio:

```bash
scp relay/server.mjs relay/push.mjs relay/seal.mjs relay/live-blocks-relay.service TU_USUARIO@140.82.26.218:/tmp/
```

En el VPS:

```bash
sudo install -o root -g root -m 0644 /tmp/server.mjs /tmp/push.mjs /tmp/seal.mjs /opt/live-blocks-relay/
sudo install -o root -g root -m 0644 /tmp/live-blocks-relay.service /etc/systemd/system/
rm /tmp/server.mjs /tmp/push.mjs /tmp/seal.mjs /tmp/live-blocks-relay.service
```

### 4. Claves (en el VPS, nunca en el repositorio)

```bash
cd / && sudo -u lbrelay env STATE_DIRECTORY=/var/lib/live-blocks-relay /usr/bin/node /opt/live-blocks-relay/server.mjs keys
sudo ls -l /var/lib/live-blocks-relay      # vapid.json, seal.json, tag.key: -rw------- lbrelay
```

Crea en el directorio de estado, con permisos 0600, las tres que falten (si ya están, no toca nada):

| Archivo | Qué es | Si se pierde |
|---|---|---|
| `vapid.json` | firma ante el servicio push (RFC 8292) | cada navegador tiene que volver a activar sus avisos |
| `seal.json` | abre los sobres de la app | hay que fijar la nueva en `src/push.js` y publicar la web |
| `tag.key` | la clave de las etiquetas (HMAC de los txids) | lo pendiente se pierde (la app deja volver a activarlo) |

Imprime las públicas, la **huella** de la de sellado y la línea `export const RELAY_KEYS = ['…'];`.
Guárdala para el paso 9. Nunca imprime una privada.

### 5. El servicio

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now live-blocks-relay
systemctl status live-blocks-relay --no-pager
journalctl -u live-blocks-relay -n 20 --no-pager
curl -sS http://127.0.0.1:8787/v1/health                    # {"ok":true}
curl -sS https://mempool.polarzero.dev/api/blocks/tip/height  # el nodo, visto desde el VPS
```

En el diario, una sola línea al arrancar: `relé de avisos en 127.0.0.1:8787 · 0 suscripciones, 0 txs ·
nodo mempool.polarzero.dev · origen https://live-blocks.polarzero.dev · sellado xxxx xxxx`. Después,
solo si el nodo falla (sin identificadores) o no se puede guardar el estado. Ninguna línea por petición.

**Si un aviso no llega** (diagnóstico, apagado por defecto): añade `Environment=LOG_PUSH=1` a la unidad,
`sudo systemctl daemon-reload && sudo systemctl restart live-blocks-relay` y mira
`journalctl -u live-blocks-relay -f`. Saldrá una línea por alta (`alta: apple · 1 tx …`), una por bloque con
coincidencias, una por envío con el código del servicio push y su motivo (`aviso → apple: HTTP 403
(BadJwtToken) · descartado`) y una por aviso de prueba (`prueba → apple: HTTP 201 · enviada`, o
`prueba → apple: HTTP 403 (BadJwtToken) · auth`). La forma más rápida de diagnosticar: activa un aviso
en el iPhone, pulsa «Enviarme un aviso de prueba» y mira esa línea. Solo estado y conteos: nunca un txid, un endpoint, una clave ni una IP.
Quítalo cuando termines (sin él el relé vuelve a no registrar nada).

La unidad (`live-blocks-relay.service`): `node --max-old-space-size=48 --max-semi-space-size=2`,
`MALLOC_ARENA_MAX=2`, `MemoryHigh=64M`, `MemoryMax=100M` (sin swap), `Nice=10`, `CPUQuota=30%`,
usuario sin privilegios, `StateDirectory`, `NoNewPrivileges`, `ProtectSystem=strict`, `PrivateTmp`,
filtro de llamadas al sistema y `Restart=on-failure`. **Sin `MemoryDenyWriteExecute`**: V8 compila
JIT y lo necesita (con él, Node falla).

### 6. Caddy

Añade el bloque de `relay/Caddyfile` a `/etc/caddy/Caddyfile` y:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Sin registro de accesos (`log { output discard }`), sin caché (`Cache-Control: no-store`), sin
compresión y solo `/v1/health`, `/v1/key` y `/v1/op` llegan al relé. El certificado, como en tus
otros sitios detrás de Cloudflare. (Alternativa: un *Origin Certificate* de Cloudflare con
`tls /etc/caddy/cf-origin.pem /etc/caddy/cf-origin.key` dentro del bloque; solo vale detrás de Cloudflare.)

**Registro de errores de Caddy**: si el relé está caído, Caddy anota el error del proxy (por defecto
en el diario de `caddy`) con la petición, y eso incluye cabeceras como `Cf-Connecting-Ip`. No lleva
nada de dentro del sobre. Si no quieres ni eso, la opción global `log default { exclude
http.log.error }` lo quita, pero para todos tus sitios.

### 7. Cloudflare

- **SSL/TLS**: *Full (strict)*, como el resto.
- **Sin caché**: *Caching → Cache Rules → Create rule*: «Hostname equals `push.polarzero.dev`» →
  *Cache eligibility*: **Bypass cache**. (El relé y Caddy ya mandan `no-store`; esto lo asegura.)
- **CORS a través de Cloudflare**: no hay que tocar nada. Pasa `Origin` y el preflight `OPTIONS` al
  relé, y con *Bypass* no mezcla respuestas de orígenes distintos (además van con `Vary: Origin`).
- **Desafíos**: si en la zona tienes *Bot Fight Mode*, *I'm Under Attack* o una regla que desafíe,
  un `fetch` no puede resolver un desafío y el aviso fallará («no responde»). Pruébalo (paso 8 y la
  prueba en el iPhone) y, si pasa, exceptúa este host.
- **Cloudflare ve el tráfico**: termina el TLS, así que ve tu IP, la hora, el `User-Agent`, que se pide
  `/v1/key` o `/v1/op` y un paquete de 1.638 bytes (respuesta de 540). No ve el txid, ni la suscripción,
  ni el secreto, ni qué operación es: van sellados con una clave que solo tiene el relé. Y no puede
  hacerse pasar por el relé: la app lleva su clave fijada.
- **La IP**: el relé usa `CF-Connecting-IP` solo para los límites de ritmo, y solo si la petición
  llega desde 127.0.0.1 (Caddy). La reduce a su red (**/24 en IPv4, /64 en IPv6**; una IPv4 escrita
  dentro de IPv6, `::ffff:1.2.3.4`, cuenta como esa IPv4) y guarda un hash de esa red con una sal al
  azar, en memoria, que cambia cada hora (los contadores se vacían al minuto y a la hora). Quien
  conecte al VPS sin pasar por Cloudflare podría inventarse esa cabecera y saltarse el límite *por
  red*; los globales siguen, y el nodo no recibe nunca más de 40 consultas por minuto. Para cerrarlo
  del todo: «Solo Cloudflare en el 443», aquí debajo.

#### Opcional: solo Cloudflare en el 443

**No está aplicado por defecto y el relé funciona sin ello.** Sirve para que nadie hable con el relé
saltándose Cloudflare (y, de paso, para que `CF-Connecting-IP` no se pueda inventar). Dos formas;
basta una. Los rangos son los de <https://www.cloudflare.com/ips/> (comprobados el 9 de diciembre de
2026; cambian muy de tarde en tarde: si Cloudflare añade uno y no lo tienes, algunas peticiones se
cortarán).

**A. En Caddy, solo para este sitio** (no toca tus otros sitios). Sustituye el bloque
`push.polarzero.dev { … }` de `/etc/caddy/Caddyfile` por este (es el de `relay/Caddyfile` con el
relé dentro de `handle @cloudflare`; lo que no venga de Cloudflare se corta sin respuesta):

```caddyfile
push.polarzero.dev {
	log {
		output discard
	}

	@cloudflare remote_ip 173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32
	@api path /v1/health /v1/key /v1/op
	handle @cloudflare {
		handle @api {
			reverse_proxy 127.0.0.1:8787 {
				header_up -Cookie
				header_up -Authorization
				header_up -Referer
				header_down -Server
			}
		}
		handle {
			respond 404
		}
	}
	handle {
		abort
	}

	header {
		Cache-Control "no-store"
		Referrer-Policy "no-referrer"
		X-Content-Type-Options "nosniff"
		-Server
		-Via
	}
}
```

```bash
sudo cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak
sudo nano /etc/caddy/Caddyfile                      # pega el bloque
sudo caddy validate --config /etc/caddy/Caddyfile   # «Valid configuration»; si no, NO recargues
sudo systemctl reload caddy
```

(Este bloque no se ha podido pasar por `caddy validate` al escribirlo: por eso el paso de validar
antes de recargar no es opcional. Vuelta atrás: `sudo cp -p /etc/caddy/Caddyfile.bak
/etc/caddy/Caddyfile && sudo systemctl reload caddy`.)

**B. Con el cortafuegos, para todo el VPS** (`ufw`). Solo si **todos** los sitios del VPS van detrás
de Cloudflare (nube naranja): los que no, dejarían de abrirse. Y solo si `ufw` ya está activo con tu
SSH permitido (`sudo ufw status`); si no lo está, permite primero el SSH (`sudo ufw allow OpenSSH`, o
tu puerto) y actívalo después (`sudo ufw enable`), o te quedas fuera.

```bash
sudo ufw status numbered                            # ¿cómo se llama hoy la regla abierta del 443?
for r in $(curl -fsS https://www.cloudflare.com/ips-v4) $(curl -fsS https://www.cloudflare.com/ips-v6); do
  sudo ufw allow proto tcp from "$r" to any port 443 comment 'cloudflare'
done
sudo ufw delete allow 443/tcp                       # o «sudo ufw delete allow 443», según la veas arriba
sudo ufw status numbered                            # 22 reglas «cloudflare» para el 443 y ninguna abierta
```

El 80 se queda como esté. Vuelta atrás: `sudo ufw allow 443/tcp`.

**Cómo comprobarlo** (desde tu ordenador, no desde el VPS), antes y después:

```bash
# directo al VPS, saltándose Cloudflare (añade -k si usas un Origin Certificate)
curl -sS -m 10 --resolve push.polarzero.dev:443:140.82.26.218 https://push.polarzero.dev/v1/health
# antes: {"ok":true}   ·   después: un error de curl (A: 52, 56 o 92, conexión cortada; B: 28, sin respuesta)
# por Cloudflare, como todo el mundo: tiene que seguir igual
curl -sS https://push.polarzero.dev/v1/health        # {"ok":true}
```

Si el segundo falla después del cambio, deshazlo (falta algún rango, o el sitio no pasa por
Cloudflare). Prueba también un aviso de prueba desde el iPhone.

### 8. Comprobaciones (desde tu ordenador)

```bash
curl -sS https://push.polarzero.dev/v1/health
# {"ok":true}
curl -sS https://push.polarzero.dev/v1/key
# {"v":1,"seal":["B…"],"vapid":"B…"}   ← la de "seal", la del paso 4
curl -sS -D - -o /dev/null https://push.polarzero.dev/v1/key | grep -iE '^(HTTP|cache-control|cf-cache-status)'
# HTTP/2 200 · cache-control: no-store · cf-cache-status: DYNAMIC o BYPASS (nunca HIT)
curl -sS -D - -o /dev/null -X OPTIONS https://push.polarzero.dev/v1/op \
  -H 'Origin: https://live-blocks.polarzero.dev' -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type' | grep -iE '^(HTTP|access-control)'
# HTTP/2 204 · access-control-allow-origin: https://live-blocks.polarzero.dev · …-methods: GET, POST
curl -sS -o /dev/null -w '%{http_code}\n' -X OPTIONS https://push.polarzero.dev/v1/op \
  -H 'Origin: https://otra.example' -H 'Access-Control-Request-Method: POST'
# 403
curl -sS -X POST https://push.polarzero.dev/v1/op -H 'Origin: https://live-blocks.polarzero.dev' \
  -H 'Content-Type: application/octet-stream' --data-binary x
# {"error":"seal"}   (solo abre sobres sellados con su clave)
curl -sS -o /dev/null -w '%{http_code}\n' https://push.polarzero.dev/
# 404
```

Y en el VPS, que Caddy no ha escrito nada de esas peticiones:

```bash
sudo journalctl -u caddy --since '10 min ago' --no-pager | grep -c 'push.polarzero.dev'   # 0
```

### 9. Publicar la clave en la web

En `src/push.js`, cambia `export const RELAY_KEYS = [];` por la línea del paso 4. Pon la huella arriba,
en este README. Commit y push: Workers Builds publica y, desde ese momento, aparece el interruptor
«Avisarme aunque cierre la app». (Antes de este paso el relé ya puede estar en marcha: sin la clave
fijada, la web no le habla.)

### 10. Vigilar la memoria

```bash
systemctl status live-blocks-relay --no-pager | grep -E 'Active|Memory|CPU'
systemctl show live-blocks-relay -p MemoryCurrent -p MemoryPeak -p MemoryHigh -p MemoryMax
systemd-cgtop -m -1 | grep -E 'Control|live-blocks'
ps -o rss=,etime=,args= -C node
```

Medido (Node 22, banderas de producción; Node 18 no se ha podido medir aquí): ≈ 50 MB de RSS en
reposo; ≈ 59 MB con 500 suscripciones; ≈ 73 MB con los límites por defecto llenos (2.000
suscripciones × 3 txs = 6.000) y ≈ 75 MB justo después de un bloque que confirma 200 y guardar.
Lleno se pasa de `MemoryHigh=64M`: el kernel recupera memoria y lo frena un poco, sin matarlo. El techo
duro es `MemoryMax=100M` (sin swap); si lo tocara, systemd lo reinicia (`Restart=on-failure`) y el
estado sigue en disco. Si quieres más margen, baja `MAX_SUBS`/`MAX_TXIDS` en la unidad.

### 11. Copia de seguridad (opcional)

```bash
sudo tar -C /var/lib/live-blocks-relay -czf ~/lb-relay-claves-$(date +%F).tgz vapid.json seal.json
sudo chown "$USER" ~/lb-relay-claves-*.tgz && chmod 600 ~/lb-relay-claves-*.tgz
```

Llévatela del VPS a un sitio cifrado y bórrala de ahí. Solo `vapid.json` y `seal.json`: **no**
`tag.key` ni `state.json`. Juntos permitirían comprobar en la copia qué txids se vigilaban; separados,
nada. Perderlos solo cuesta lo pendiente (72 h como mucho). Para restaurar:
`sudo tar -C /var/lib/live-blocks-relay -xzf lb-relay-claves-….tgz && sudo chown lbrelay:lbrelay /var/lib/live-blocks-relay/*.json && sudo chmod 600 /var/lib/live-blocks-relay/*.json && sudo systemctl restart live-blocks-relay`.

### 12. Rotar la clave de sellado

```bash
cd / && sudo -u lbrelay env STATE_DIRECTORY=/var/lib/live-blocks-relay /usr/bin/node /opt/live-blocks-relay/server.mjs seal-rotate
sudo systemctl restart live-blocks-relay
```

1. `seal-rotate` añade una nueva delante; la vieja sigue valiendo. Imprime la línea `RELAY_KEYS`
   con las dos (la nueva primero).
2. Ponla en `src/push.js` y publica: la app nueva sella con la nueva; la que alguien tenga abierta,
   con la vieja, y las dos se abren.
3. Unos días después (cuando las copias abiertas se hayan actualizado), quita la vieja:
   `… server.mjs seal-drop <huella vieja>`, reinicia, deja solo la nueva en `RELAY_KEYS` y publica.

Si la privada se hubiera filtrado, haz el paso 3 enseguida (quien tenga la app vieja verá «no presenta
la clave que esta app tiene fijada» hasta recargar). Cambiar la clave de sellado no afecta a las
suscripciones guardadas.

### 13. Actualizar el relé

El estado y las claves viven en `/var/lib/live-blocks-relay` y no se tocan al actualizar. Si cambian
varios archivos, cópialos como en el paso 3 y `sudo systemctl restart live-blocks-relay`. Casi
siempre cambia solo `server.mjs`; entonces, con copia de lo anterior y vuelta atrás a mano:

```bash
# 1) en tu ordenador, en la carpeta del repositorio (con la rama al día)
node --check relay/server.mjs && scp relay/server.mjs TU_USUARIO@140.82.26.218:/tmp/server.mjs

# 2) en el VPS: comprobar, guardar copia, instalar y reiniciar
node --check /tmp/server.mjs                                   # el Node del VPS (18) lo entiende: no imprime nada
sudo cp -p /opt/live-blocks-relay/server.mjs /opt/live-blocks-relay/server.mjs.bak
sudo install -o root -g root -m 0644 /tmp/server.mjs /opt/live-blocks-relay/server.mjs && rm /tmp/server.mjs
sudo systemctl restart live-blocks-relay

# 3) en el VPS: ¿ha arrancado?
systemctl is-active live-blocks-relay                          # active
journalctl -u live-blocks-relay -n 5 --no-pager
# la última línea: «relé de avisos en 127.0.0.1:8787 · N suscripciones, M txs · nodo mempool.polarzero.dev ·
# origen https://live-blocks.polarzero.dev · sellado 6b5d 0b91». Ningún «No arranca: …». N y M, los de antes.
curl -sS http://127.0.0.1:8787/v1/health                       # {"ok":true}

# 4) desde tu ordenador: por Cloudflare y con la clave de siempre
curl -sS https://push.polarzero.dev/v1/key
# {"v":1,"seal":["BBcuNkD5-RE50o4j…"],"vapid":"B…"}  ← "seal" empieza igual que RELAY_KEYS en src/push.js
```

Y la prueba de verdad: en el iPhone, abre una tx que sigas y esté sin confirmar, activa el aviso (o
quítalo y vuelve a activarlo) y pulsa «Aviso de prueba»: tiene que llegar.

**Vuelta atrás** (si no arranca, o algo de lo anterior no sale):

```bash
sudo cp -p /opt/live-blocks-relay/server.mjs.bak /opt/live-blocks-relay/server.mjs
sudo systemctl restart live-blocks-relay
systemctl is-active live-blocks-relay && curl -sS http://127.0.0.1:8787/v1/health
```

`state.json` no cambia de formato (sigue siendo `v: 2`), así que las suscripciones guardadas valen
con la versión nueva y con la anterior, en los dos sentidos.

#### La actualización de diciembre de 2026 (solo `server.mjs`)

Qué cambia al desplegarla:

- **Una tx que el nodo no conoce no se guarda**: `{ s: 404, error: 'unknown_tx' }`. Antes se vigilaba
  72 h cualquier txid, también uno inventado, y cada uno costaba una consulta al nodo.
- **Tope de consultas tx a tx al nodo**: 40 por minuto y 600 por hora en total, y 60 por hora por
  red. Pasado el tope, `{ s: 429, error: 'rate' }` y no se guarda nada. Para bajarlo:
  `Environment=NODE_LOOKUPS_PER_MIN=20` en la unidad (y `daemon-reload` + `restart`).
- **Ritmo por red**: /24 en IPv4 y /64 en IPv6, en vez de por IP suelta. Altas nuevas: 250 por hora
  en total (antes 1.000).
- **Alta con el nodo caído**: sigue entrando, pero provisional: caduca a las 6 h (la app lo enseña
  en «Caduca el …»), caben 100 a la vez (después, `{ s: 502, error: 'node' }`) y, cuando el nodo
  vuelve, pasa a 72 h si la tx existe o se borra si, tras dos consultas, no la conoce.
- **Tras estar parado**: 20 bloques de golpe como mucho; los anteriores, uno cada 30 s.

La unidad de systemd, Caddy y las claves no cambian. Con `LOG_PUSH=1` verás además `op sub → 404
unknown_tx`, `alta (sin comprobar: el nodo no responde): …` y `bloque N (puesta al día): …`; siguen
sin llevar txids, endpoints ni IP.

Compatibilidad (se pueden publicar por separado y en cualquier orden):

| | Relé de ahora (anterior) | Relé nuevo |
|---|---|---|
| **Web de ahora** | como hasta hoy | todo igual. Solo si el nodo no conoce la tx, esa web dice «El servidor de avisos ya no tenía nada tuyo…» (la frase no acierta, pero no rompe nada: al reintentar, entra) |
| **Web nueva** | como hasta hoy (ese relé nunca manda `unknown_tx`) | «El servidor de avisos aún no ve esta tx. Reintenta en unos segundos.» |

Un límite que conviene saber: el relé pregunta a **su** nodo (`MEMPOOL_URL`). Una tx que tu app ve en
otro servidor pero que ese nodo no tiene en su mempool (no le ha llegado, o la descartó) no se puede
vigilar hasta que la tenga.

### 14. Desinstalar del todo

```bash
sudo systemctl disable --now live-blocks-relay
sudo rm /etc/systemd/system/live-blocks-relay.service && sudo systemctl daemon-reload
sudo rm -rf /var/lib/live-blocks-relay /opt/live-blocks-relay
sudo userdel lbrelay
# Caddy: quita el bloque push.polarzero.dev de /etc/caddy/Caddyfile y
sudo systemctl reload caddy
```

En Cloudflare, borra el registro `push` y la *Cache Rule*. En la web, vuelve a `export const
RELAY_KEYS = [];` y publica: el interruptor desaparece. Borra también las copias de seguridad.

## Ajustes (variables de entorno, en la unidad)

| Variable | Por defecto | Qué |
|---|---|---|
| `HOST`, `PORT` | `127.0.0.1`, `8787` | dónde escucha (solo local: Caddy delante) |
| `MEMPOOL_URL` | `https://mempool.polarzero.dev` | el nodo (API de mempool). Si falla, reintenta con espera creciente |
| `ALLOW_ORIGIN` | `https://live-blocks.polarzero.dev` | orígenes que pueden hablarle (CORS), separados por comas |
| `VAPID_SUBJECT` | `https://live-blocks.polarzero.dev` | contacto que va en el JWT de VAPID (`mailto:` o `https:`) |
| `MAX_SUBS`, `MAX_TXIDS` | `2000`, `6000` | límites duros; lleno, responde «lleno» (503) |
| `TTL_HOURS` | `72` | caducidad de cada tx vigilada (1–72) |
| `NODE_LOOKUPS_PER_MIN` | `40` | consultas tx a tx al nodo por minuto, en total (1–600). Solo las provoca un alta; bájalo si el nodo va justo |
| `IP_HEADER` | `cf-connecting-ip` | cabecera con la IP del visitante, solo para los límites, solo desde 127.0.0.1 |
| `STATE_DIRECTORY` | (lo pone systemd) | claves y estado |

Límites de ritmo (en memoria): 30 peticiones por minuto y 10 altas por hora por red (/24 en IPv4,
/64 en IPv6); 1.200 peticiones por minuto y 250 altas por hora en total; consultas tx a tx al nodo,
40 por minuto y 600 por hora en total y 60 por hora por red; 20 txs por suscripción; 100 altas sin
comprobar a la vez (nodo caído); avisos de prueba, 1 por minuto y 5 por hora por suscripción y 600
por hora en total.

**Llenar el relé a propósito** (`MAX_SUBS`, `MAX_TXIDS`) ya no sale barato: un txid inventado no
entra; con el nodo caído solo caben 100 provisionales; y con txids de verdad, entre el tope de
consultas (600 por hora) y el de altas (250 por hora), hacen falta horas seguidas, mientras esas txs
se van confirmando y borrando solas. Quien tenga muchas redes distintas puede, eso sí, gastar el
tope de consultas de una hora y dejar a los demás sin poder activar avisos nuevos durante ese rato
(los ya activos no se enteran): se ha preferido eso a que el nodo reciba más peticiones.

## Protocolo

- `GET /v1/health` → `{"ok":true}`.
- `GET /v1/key` → `{"v":1,"seal":["<pública de sellado>", …],"vapid":"<pública VAPID>"}`.
- `POST /v1/op` (`Content-Type: application/octet-stream`, `Origin` permitido): un sobre de 1.638
  bytes → un sobre de 540 (HTTP 200 siempre que se abra; el estado real va dentro, `s`). Errores sin
  sobre: 400 `seal`/`kid`, 403 `origin`, 409 `replay`, 413, 415, 429 y 503 `busy`.

El sobre (versión 1, `seal.mjs`): `0x01 | kid (8) | epk (65) | iv (12) | AES-256-GCM` de 1.536 bytes de
texto + 16 de etiqueta. ECDH P-256 con una clave efímera por petición, HKDF-SHA256 con sal `epk | pub
del relé` e info «live-blocks seal v1 req» / «… res», AAD = versión, kid y epk. El texto: 2 bytes de
longitud, el JSON y ceros. La respuesta, con la otra clave derivada, solo la abre quien hizo esa
petición. Dentro, `t` (segundos) y `n` (16 bytes al azar): fuera de ±120 s, o repetida, no vale.

Operaciones (todas dentro del sobre): `sub` (alta: `tx`, `e`, `p`, `a`, `vk` y, si ya tienes, `s`),
`del` (quita una tx: `s`, `tx`), `wipe` (borra todo lo tuyo: `s`), `me` (qué guarda de ti: número de
txs, caducidades, hora de alta redondeada, servicio push y una huella corta del endpoint) y `ping`
(un aviso de prueba ahora: `s`; ver «Cómo funciona», 8). El secreto `s` lo da el relé en el primer
alta; él solo guarda su hash. La respuesta de `sub` lleva también `x`, la caducidad de esa tx (ms, en
la hora del relé), para que la app diga «Caduca el …».

Respuestas de `sub` que no son un alta: `{ s: 200, confirmed: true, h }` (ya confirmada: nada que
guardar), `{ s: 404, error: 'unknown_tx' }` (el nodo no conoce esa tx: nada guardado), `{ s: 429,
error: 'rate' }` (altas por hora o consultas al nodo agotadas), `{ s: 503, error: 'full' }` (lleno),
`{ s: 502, error: 'node' }` (el nodo no responde y ya hay 100 altas sin comprobar), `{ s: 400,
error: 'too_many' | 'bad_txid' | 'bad_endpoint' | 'bad_keys' | 'vapid' }`. El 404 con `error: 'gone'`
es otra cosa: tu secreto ya no corresponde a nada guardado.

## Qué guarda

`state.json` (0600, escritura atómica): `{ v: 2, kc, best, ru, bf?, subs: [{ id, e, p, a, c, t: [{ g, x, … }] }] }`.

- `id`: hash del secreto. `e`, `p`, `a`: endpoint y claves de la suscripción (sin ellos no se puede
  enviar). `c`: hora de alta, redondeada a la hora.
- `t`: por tx, `g` = HMAC-SHA256(`tag.key`, txid) y `x` = caducidad. Mientras un aviso espera a salir
  (segundos, o horas si el servicio push falla), además la altura y el hash de su bloque y el aviso
  ya cifrado para tu navegador.
- `kc`: una comprobación de `tag.key` (si no casa, lo guardado no vale y se descarta). `best`, `ru`:
  los últimos bloques vistos (para notar reorganizaciones). `bf` (solo mientras se pone al día tras
  estar parado): el hash del siguiente bloque a mirar, la altura en la que acaba y cuántos quedan.

Ni txids, ni IP, ni `User-Agent`, ni cookies, ni registros. Una tx se borra al avisar, a las 72 h o
cuando la quitas; la suscripción, en cuanto se queda sin txs. Un alta que no se pudo comprobar porque
el nodo estaba caído guarda su txid **solo en memoria**, hasta comprobarla (si el relé se reinicia
antes, ese txid se pierde y el alta caduca a sus 6 h, salvo que antes se confirme: los bloques se
siguen cruzando por etiqueta). Una tx que el nodo no conoce no deja nada: ni etiqueta, ni suscripción.

**Lo que no se puede evitar**: el proceso en marcha ve el txid al darte de alta (para comprobarlo y
calcular su etiqueta) y al confirmarse (para cifrarte el aviso); quien controle el VPS mientras
funciona puede verlo. Con una copia de `state.json` sola no se sacan txids; con `state.json` y
`tag.key` juntos, sí se puede comprobar si un txid concreto estaba (probando los de los bloques). El
endpoint va en claro en disco: el servicio push sabe de qué aparato es.

## Carga

El relé no pregunta tx a tx: por cada bloque, 3 peticiones al nodo (punta, cabecera y lista de
txids), da igual cuántas suscripciones haya. Las etiquetas no cambian eso: es un HMAC por txid del
bloque (≈ 4.000, unas decenas de ms). `tests/relay-load.test.mjs`, con 5.000 suscripciones selladas
como las de la app y un bloque de 4.000 txs que confirma 200: 3 peticiones al nodo (las mismas que
con 500), ≈ 55 ms para el bloque y ≈ 100 ms para enviar los 200 avisos (8 a la vez; solo se
reintentan 429 y 5xx).

Lo único que un visitante puede provocarle al nodo es la consulta del alta (`/api/tx/<txid>/status`;
dos si el nodo aún no la ve). Lleva un tope que no depende de quién pregunte: 40 por minuto y 600 por
hora en total (`NODE_LOOKUPS_PER_MIN`), de 2 en 2 como mucho. Una tx que ya vigila otra persona no
gasta ninguna.

Tras estar parado, el relé no baja de golpe todo lo que se perdió: recorre los 20 últimos bloques
(cabecera y lista de txids de cada uno) y los anteriores, hasta 450 (≈ 72 h, lo que dura un aviso),
de uno en uno cada 30 s, solo mientras quede algo que vigilar: como mucho 4 peticiones por minuto
durante unas horas, y las confirmaciones de ese hueco llegan con ese retraso. Preguntar tx a tx
sería más barato, pero el relé no puede: no guarda txids, solo etiquetas.

## Tests

`node --test tests/relay-*.test.mjs tests/push-client.test.mjs tests/sw.test.mjs` (con servicios
falsos locales; nada sale a Internet):
vectores de RFC 8291/8292, vector propio del sobre (las dos mitades dan los mismos bytes), ida y
vuelta, manipulación, clave equivocada, repeticiones y reloj, entradas hostiles (SSRF, tamaños,
orígenes), ciclo completo, reorganizaciones, caídas del nodo y del servicio push, reinicios, límites,
txids que el nodo no conoce (404 y nada guardado), ritmo por red (/24, /64, IPv4 dentro de IPv6), tope
de consultas al nodo, altas provisionales con el nodo caído, puesta al día despacio tras estar parado,
carga, la app contra el relé (iPhone simulado: nada sale antes del clic, el permiso en el mismo
gesto, clave fijada, relé caído, caducidad, aviso de prueba y sus fallos), el aviso de prueba en el
relé (sin txid, del mismo tamaño, sin tocar `state.json`, límites, cada respuesta del servicio push
traducida sin identificadores) y el `push` del service worker (también el de prueba).
