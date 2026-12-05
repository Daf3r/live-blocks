// ⚙ → Servidores: «Qué ve tu servidor» (lo que esta sesión ha pedido y a quién) y el diagnóstico
// de «Probar conexión» para quien conecta su propio nodo. Nada de aquí pide nada a la red ni
// guarda nada: el recuento vive en memoria (api.js) y solo conoce la forma de las rutas.
import { requestLog } from './api.js';
import { nf } from './format.js';
import { T, N, tr, getLang } from './i18n.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };

// De ruta a algo que se entienda. [patrón, qué es, qué dato tuyo lleva]
const KINDS = [
  [/^ws /, N`Conexión en vivo: bloques, cola y fees`, ''],
  [/^wallet /, N`Cartera (xpub, en pruebas)`, N`lleva una dirección derivada de tu clave (nunca la clave)`],
  [/\/address\//, N`Una dirección`, N`lleva la dirección`],
  [/\/(tx|cpfp)\//, N`Las txs que abres o sigues`, N`lleva el txid`],
  [/\/blocks\/tip\//, N`Altura de la cadena`, ''],
  [/\/block/, N`Bloques`, ''],
  [/\/statistics\//, N`Historial de la cola`, ''],
  [/\/(mempool|fees)/, N`Cola y fees`, ''],
];
const WHO = [
  ['main', N`Principal`, N`Ve tu IP y estas consultas.`],
  ['backup', N`Respaldo · mempool.space`, N`Solo si lo activas o lo pides.`],
  ['beyond', N`«Mirar más allá»`, N`Solo al principal, y solo si lo pulsas.`],
  ['review', N`«Revisar mi tx»`, N`Solo al principal, y solo si lo confirmas.`],
  ['test', N`«Probar conexión»`, N`A la dirección que escribiste, al pulsarlo.`],
];
const KEEP = [
  N`Tu lista de «Seguir»: solo se pregunta por el estado de cada tx.`,
  N`Tus alertas de fee y lo que calculas en «¿Cuánto pago?» y «¿Y si sube la fee?».`,
  N`Tus ajustes: servidor, paleta, modo pantalla.`,
  N`Las imágenes que generas para compartir.`,
  N`Lo que pegas en «Revisar mi tx» (si pides completar las entradas, solo salen los txids de lo que gastas).`,
  N`La clave o el descriptor de «Carteras (xpub)»: solo salen, de una en una, las direcciones que se derivan de ella.`,
];

// Pinta «Qué ve tu servidor» dentro de `box`. Devuelve una función que lo pone al día (solo
// rehace el contenido si algo cambió).
export function createSees(box, { demo = false } = {}) {
  let sig = '';
  return function refresh() {
    const log = requestLog(), key = getLang() + log.map(r => r.who + r.path + r.n).join('|');
    if (key === sig && box.firstChild) return;
    sig = key;
    const out = [el('p', 'see-p', T`Lo que esta página ha pedido desde que la abriste, y a quién:`)];
    for (const [who, name0, hint0] of WHO) {
      const name = tr(name0), hint = tr(hint0);
      const rows = log.filter(r => r.who === who);
      if (!rows.length && who !== 'main') continue;
      const groups = new Map();
      for (const r of rows) {
        const k = (KINDS.find(x => x[0].test(r.path)) || [null, N`Otras consultas`, '']).map(x => (typeof x === 'string' ? tr(x) : x));
        const g = groups.get(k[1]) || { n: 0, tag: k[2], paths: [] };
        g.n += r.n; g.paths.push(r.path.replace(/^ws /, 'WebSocket ').replace(/^wallet /, '')); groups.set(k[1], g);
      }
      const total = rows.reduce((a, r) => a + r.n, 0);
      out.push(el('h3', 'see-h', null, el('b', '', name), el('span', 'num', rows.length ? `${nf.format(total)} ${total === 1 ? T`petición` : T`peticiones`}` : T`nada todavía`), el('small', '', demo && who === 'main' ? T`La demo no consulta a nadie.` : hint)));
      const ul = el('ul', 'see-l');
      for (const [label, g] of [...groups].sort((a, b) => b[1].n - a[1].n)) {
        ul.append(el('li', '', null, el('span', 'see-w', label, g.tag && el('i', '', g.tag)), el('b', 'num', '×' + nf.format(g.n)), el('code', '', g.paths.sort().join('  '))));
      }
      if (rows.length) out.push(ul);
    }
    out.push(el('h3', 'see-h', null, el('b', '', T`Nunca sale de tu navegador`)), el('ul', 'see-k', null, ...KEEP.map(k => el('li', '', tr(k)))),
      el('p', 'see-n', T`El recuento vive solo en memoria, sin txids ni direcciones, y se borra al recargar.`));
    box.replaceChildren(...out);
  };
}

// La causa más probable de un «Probar conexión» que no sale bien, y cómo arreglarla. Se deduce
// (el navegador no da el motivo), así que se dice como probable. Los fragmentos son ejemplos.
const NGINX_WS = N`# Ejemplo (nginx), dentro de «location /api/v1/ws»\nproxy_http_version 1.1;\nproxy_set_header Upgrade $http_upgrade;\nproxy_set_header Connection "upgrade";`;
const CADDY = N`# Ejemplo (Caddy): https con certificado automático\nmempool.ejemplo.com {\n    reverse_proxy 127.0.0.1:8080\n}`;
const cors = o => T`# Ejemplo (nginx), dentro de «location /api/»\nadd_header Access-Control-Allow-Origin "${o}" always;\n\n# Ejemplo (Caddy)\nheader /api/* Access-Control-Allow-Origin "${o}"`;
const CAUSES = {
  mixed: [N`contenido mixto`, N`Esta página va por https y tu servidor por http: el navegador lo corta.`, N`Pon https delante de tu mempool, o abre live-blocks en el mismo equipo que el nodo y usa http://localhost.`, () => tr(CADDY)],
  cors: [N`falta la cabecera Access-Control-Allow-Origin (CORS)`, N`Tu servidor contesta, pero sin esa cabecera el navegador no deja que esta página lea la respuesta. Suele quitarla un proxy o una pantalla de acceso delante del mempool.`, N`Haz que /api responda con la cabecera Access-Control-Allow-Origin para este sitio.`, cors],
  down: [N`no hay respuesta`, N`Lo más común: dirección mal escrita, nodo apagado o fuera de tu red, o un certificado https que el navegador no acepta (autofirmado).`, N`Ábrela en otra pestaña: si el navegador avisa del certificado, es eso. Si es de tu red local, entra por tu VPN o desde casa.`],
  onion: [N`dirección .onion`, N`Una dirección .onion solo se alcanza desde Tor Browser.`, N`Abre live-blocks en Tor Browser, o usa la dirección https de tu mempool.`],
  timeout: [N`no contesta a tiempo`, N`Lo más común: un cortafuegos, el puerto cerrado o el nodo aún arrancando.`, N`Comprueba que el puerto está abierto y que la web de tu mempool carga en otra pestaña.`],
  auth: [N`pide contraseña`, N`Hay una pantalla de acceso delante del mempool. Esta página nunca envía credenciales.`, N`Deja /api sin contraseña dentro de tu red o VPN.`],
  notfound: [N`ahí no hay API de mempool`, N`Responde, pero no encuentra /api. Suele ser la dirección de otra cosa: el nodo, electrs u otro panel.`, N`Usa la dirección de la web de tu mempool, sin /api al final.`],
  gateway: [N`el mempool de detrás no contesta`, N`El proxy responde, pero el servicio de detrás no: arrancando, sincronizando o caído.`, N`Espera a que termine de arrancar y mira sus registros.`],
  http: [N`respuesta inesperada`, N`El servidor rechaza la consulta.`, N`Mira los registros de tu proxy o de tu mempool.`],
  notapi: [N`no es una API de mempool`, N`Contesta, pero con otra cosa.`, N`Usa la dirección de la web de tu mempool, sin /api al final.`],
  ws: [N`el WebSocket no pasa`, N`La API va bien, pero la conexión en vivo no abre. Suele ser el proxy, que no la reenvía. Funciona igual, sondeando cada pocos segundos.`, N`Deja pasar el WebSocket en tu proxy (Caddy lo hace solo).`, () => tr(NGINX_WS)],
};
// r: lo que devuelve probeServer · url: la que se probó · origin: el de esta página.
export function diagnose(r, url, origin) {
  let why = r?.why;
  if (!why) return null;
  if ((why === 'down' || why === 'timeout') && /\.onion(:\d+)?$/i.test(url.replace(/^\w+:\/\//, '').split('/')[0])) why = 'onion';
  const c = CAUSES[why];
  if (!c) return null;
  const how = el('details', 'more', null, el('summary', '', T`Cómo arreglarlo`), el('p', '', tr(c[2])), c[3] && el('pre', '', c[3](origin)));
  return el('div', '', null, el('p', '', null, el('b', '', T`Probable: ` + tr(c[0]) + '. '), tr(c[1])), how);
}
