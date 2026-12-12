// «Revisar mi tx antes de enviarla» (Herramientas → Transacciones). Pegas una PSBT (v0 o v2, en base64
// o hex) o una tx en hex, firmada o no, o abres el archivo, y se analiza con lo mismo que la vista de tx
// (privacy.js y privacy-more.js), aquí, en el navegador. Leerla no pide nada a nadie: lo que hace falta
// se descarga al abrir esta vista, antes de pegar. Si faltan datos de las entradas (una tx en hex no los
// lleva), se pueden pedir las txs anteriores al servidor principal, nunca al respaldo, y solo después de
// decir a cuál y qué le enseña; cada una se comprueba contra su txid. No se guarda nada: al salir, se olvida.
// SEGURIDAD: solo textContent y atributos de texto; nada de innerHTML.
import { T } from './i18n.js';
import { nf, fmtBTC, fmtRate, numStr } from './format.js';
import { decodeText, parse, parseTx, complete, LIMITS } from './psbt.js';
import { analyze, clueText, weighText } from './privacy.js';
import { confText } from './txtype.js';
import * as more from './privacy-more.js';
import './boltzmann.js';                 // «Entropía» lo importa al abrirse: así ya está aquí y no pide nada

const MAX_ASK = 25;                      // txs anteriores que se piden como mucho
const SHOW = 30;                         // filas por lado en la lista de entradas y salidas
const MAGIC = [0x70, 0x73, 0x62, 0x74, 0xff];

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
  return el;
}
const short = (a, n = 8, m = 6) => (a.length > n + m + 2 ? a.slice(0, n) + '…' + a.slice(-m) : a);
const fmtAmt = v => (v < 1e5 ? nf.format(v) + ' sats' : fmtBTC(v));
const hexb = s => Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const lang = () => document.documentElement.lang || 'es';

// los códigos de psbt.js, en palabras
const ERR = {
  empty: () => T`Pega una PSBT (base64 o hex) o una tx en hex.`,
  big: () => T`Demasiado grande: como mucho ${nf.format(LIMITS.bytes / 1e6)} MB.`,
  format: () => T`No parece una PSBT ni una tx: revisa que esté entera, en base64 o en hex.`,
  short: () => T`Está cortada: le falta el final.`,
  amount: () => T`Lleva un importe imposible (más de 21 millones de BTC).`,
  dup: () => T`Repite un campo: así no es una PSBT válida (BIP 174).`,
  key: () => T`Un campo tiene una longitud que no toca: no es una PSBT válida (BIP 174 y 370).`,
  value: () => T`Un campo tiene una longitud que no toca: no es una PSBT válida (BIP 174 y 370).`,
  version: () => T`Le faltan o le sobran campos para su versión de PSBT (BIP 174 y 370), o es una versión que no se conoce.`,
  scriptsig: () => T`La tx sin firmar de la PSBT trae firmas: así no es válida (BIP 174).`,
  mismatch: () => T`La tx anterior que trae una entrada no es la que gasta: no es válida.`,
};
const errText = code => (ERR[code] || (() => T`No se ha podido leer.`))();

// reviewView({ server, fetchPrev }): el nodo de la subvista. server() → { name, own, backup } o null
// (demo); fetchPrev(txid) → la tx en hex o null (api.js, fetchPrevTx).
export function reviewView({ server = () => null, fetchPrev = null } = {}) {
  const ta = h('textarea', { class: 'rv-in', id: 'rv-in', rows: '4', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
    placeholder: T`cHNidP8B… o 0200000001…` });
  const file = h('input', { type: 'file', accept: '.psbt,.txt,.hex,.b64,text/plain,application/octet-stream', hidden: true, tabindex: '-1' });
  const out = h('div', { class: 'rv-out' }), live = h('p', { class: 'sr', role: 'status' });
  let res = null, st = {}, ask = { phase: 'idle' }, token = 0;

  const invalidate = () => {
    token++; res = null; st = {}; ask = { phase: 'idle' };
    live.textContent = ''; out.replaceChildren();
    ta.removeAttribute('aria-invalid'); ta.removeAttribute('aria-describedby');
  };
  const dispose = () => { invalidate(); ta.value = ''; file.value = ''; };
  const fail = code => {
    ta.setAttribute('aria-invalid', 'true'); ta.setAttribute('aria-describedby', 'rv-err');
    out.replaceChildren(h('p', { class: 'rv-err', id: 'rv-err', role: 'alert', text: errText(code) }));
  };
  // al pegar, el foco se queda en el texto (se anuncia el resultado); con el botón, va al resultado
  const run = (focus = true) => {
    invalidate();
    const d = decodeText(ta.value);
    if (d.error) return fail(d.error);
    try { res = parse(d.bytes); } catch (e) { return fail(e?.code); }
    draw(focus);
    live.textContent = out.querySelector('.rv-h')?.textContent + ': ' + out.querySelector('.rv-sum dd')?.textContent + '.';
  };
  const clear = () => { dispose(); ta.focus(); };
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    dispose();
    const current = token;
    if (f.size > LIMITS.bytes * 2 + 64) return fail('big');
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      if (current !== token) return;
      // un .psbt binario se enseña en base64, para que se vea qué se está mirando
      ta.value = MAGIC.every((x, i) => b[i] === x) ? b64(b) : new TextDecoder().decode(b).trim();
      run();
    } catch { if (current === token) fail('format'); }
  });
  // El resultado, incluido el permiso de completar las entradas, pertenece al texto analizado.
  ta.addEventListener('input', ev => {
    if (ev.inputType === 'insertFromPaste' && ta.value.trim()) run(false);
    else invalidate();
  });
  ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); run(); } });

  // --- el resultado
  function draw(moveFocus) {
    const tx = res.tx, n = tx.vin.length, miss = res.missing.length;
    const r = analyze(tx), sumOut = tx.vout.reduce((a, o) => a + o.value, 0);
    const head = h('h3', { class: 'rv-h', tabindex: '-1', text: res.kind === 'tx' ? T`Tx en hex` : res.kind === 'psbt0' ? T`PSBT versión 0 (BIP 174)` : T`PSBT versión 2 (BIP 370)` });
    const sig = res.signed === 0 ? T`sin firmar`
      : res.kind !== 'tx' && res.final === n ? T`firmada y cerrada`
        : res.signed === n ? (res.kind === 'tx' ? T`firmada` : T`con firmas en todas las entradas`)
          : T`con firmas en ${res.signed} de ${n} entradas`;
    const vb = tx.weight ? tx.weight / 4 : 0;
    const row = (k, v, cls) => h('div', {}, h('dt', { text: k }), h('dd', { class: cls, text: v }));
    const sum = h('dl', { class: 'rv-sum' },
      row(T`Firmas`, sig),
      row(T`Entradas y salidas`, `${nf.format(n)} · ${nf.format(tx.vout.length)}`),
      row(T`Total de salidas`, fmtAmt(sumOut), 'num'),
      row(T`Fee`, tx.fee == null ? T`sin saber (faltan entradas)` : fmtAmt(tx.fee) + (vb && tx.fee >= 0 ? ` · ${fmtRate(tx.fee / vb)} sat/vB` : ''), 'num'),
      row(T`RBF`, tx.vin.some(i => i.sequence < 0xfffffffe) ? T`sí` : T`no`),
      row(T`Locktime`, !res.locktimeKnown ? T`no se puede calcular` : !tx.locktime ? T`ninguno` : tx.locktime < 5e8 ? T`bloque ${nf.format(tx.locktime)}` : new Date(tx.locktime * 1000).toLocaleString(lang())),
      res.kind === 'tx' && row(T`Txid`, short(tx.txid, 10, 8), 'num'));
    const warn = [];
    if (tx.fee != null && tx.fee < 0) warn.push(T`Las salidas suman más que las entradas: así no es válida.`);
    else if (tx.fee >= 1e4 && tx.fee > sumOut / 10) warn.push(T`La fee es el ${numStr(Math.round(tx.fee / Math.max(1, sumOut) * 100))} % de lo que sale: revísala.`);
    if (res.kind !== 'tx' && res.final === n && n) warn.push(T`Ya está lista para enviarse: compártela solo con quien deba enviarla.`);

    const io = ioList(tx);
    const kids = [head, sum, warn.length ? h('ul', { class: 'rv-warn' }, warn.map(w => h('li', { text: w }))) : null];
    if (miss) kids.push(missing(miss, n));
    kids.push(io);
    if (r) kids.push(privacyOf(r, io, miss));
    else kids.push(h('p', { class: 'pv-note', text: T`No se puede analizar: hace falta al menos una entrada y una salida.` }));
    out.replaceChildren(...kids.filter(Boolean));
    if (moveFocus) head.focus({ preventScroll: false });
  }

  // entradas y salidas, con su número, dirección e importe (las casillas que señalan los hallazgos)
  function ioList(tx) {
    const side = (title, list, key, isIn) => h('section', {}, h('h4', { text: title }), h('ul', {},
      list.slice(0, SHOW).map((o, k) => {
        const gone = isIn && res.missing.includes(k), raw = res.raw[k];
        const what = gone ? `${short(raw.txid, 8, 4)}:${raw.vout}` : o.address ? short(o.address, 10, 6) : o.type === 'op_return' ? 'OP_RETURN' : o.type === 'anchor' ? T`ancla (P2A)` : o.type || 'script';
        const full = gone ? `${raw.txid}:${raw.vout}` : o.address;
        const address = full && full !== what
          ? h('button', { type: 'button', class: 'rv-a', text: what, 'aria-expanded': 'false', title: full })
          : h('span', { class: 'rv-a', text: what });
        if (address.tagName === 'BUTTON') address.onclick = () => {
          const show = address.getAttribute('aria-expanded') !== 'true';
          address.setAttribute('aria-expanded', String(show));
          address.textContent = show ? full : what;
        };
        return h('li', { class: 'io-t rv-r', 'data-io': `${key}:${k}` },
          h('span', { class: 'rv-k', text: String(k + 1) }), address,
          h('b', { class: 'num', text: gone ? '?' : fmtAmt(o.value) }));
      }),
      list.length > SHOW ? h('li', { class: 'rv-more', text: T`y ${nf.format(list.length - SHOW)} más` }) : null));
    return h('div', { class: 'in-c rv-io' }, side(T`Entradas`, tx.vin, 'in', true), side(T`Salidas`, tx.vout, 'out', false));
  }

  // faltan datos de entradas: qué supone y, si hay servidor, pedirlos (con permiso)
  function missing(miss, n) {
    const ids = [...new Set(res.missing.map(k => res.raw[k].txid))], k = ids.length, sv = server?.();
    const box = h('div', { class: 'rv-miss' }, h('p', { text: miss === n
      ? T`Una tx en hex no lleva el importe ni la dirección de lo que gasta: sin eso no hay nota, y de las entradas solo se ve su número.`
      : T`A ${miss === 1 ? T`una entrada` : T`${miss} entradas`} le faltan el importe y la dirección (la PSBT no los trae): sin eso no hay nota.` }));
    const btn = (text, cls, fn) => h('button', { type: 'button', class: cls, text, onclick: fn });
    const go = phase => {
      ask = { phase };
      const next = missing(miss, n);
      box.replaceWith(next); next.querySelector('.pv-bb, [tabindex]')?.focus();
    };
    if (!sv || !fetchPrev) { box.append(h('p', { class: 'pv-small', text: T`Sin servidor (demo): no se pueden completar.` })); return box; }
    const txs = k === 1 ? T`la tx anterior de la que sale lo que gastas` : T`las ${k} txs anteriores de las que sale lo que gastas`;
    if (ask.phase === 'idle') box.append(h('div', { class: 'pv-b' }, btn(T`Completar las entradas…`, 'pv-bb', () => go('ask')), h('span', { text: T`pidiendo ${txs}` })));
    else if (ask.phase === 'ask') {
      const close = () => go('idle');
      box.onkeydown = ev => { if (ev.key === 'Escape') { ev.preventDefault(); close(); } };
      const body = sv.backup ? [h('p', { text: T`Ahora mismo responde el respaldo, y a ese no se le pide nada de esto.` }), h('div', { class: 'pv-ba' }, btn(T`Cerrar`, 'pv-bb', close))]
        : k > MAX_ASK ? [h('p', { text: T`Son ${k} txs anteriores: demasiadas para pedirlas una a una.` }), h('div', { class: 'pv-ba' }, btn(T`Cerrar`, 'pv-bb', close))]
          : [h('p', { text: sv.own
            ? T`Se le pedirán a ${sv.name}, el servidor que tú elegiste, ${txs}. Con eso sabrá qué monedas vas a gastar antes de que envíes la tx. Cada una se comprueba aquí contra su txid y no se guarda nada.`
            : T`${sv.name} no es tu servidor: si le pides ${txs}, sabrá qué monedas vas a gastar antes de que envíes la tx, y podrá relacionarlas con ella cuando la envíes. Cada una se comprueba aquí contra su txid y no se guarda nada.` }),
          h('div', { class: 'pv-ba' }, sv.own ? [btn(T`Pedir`, 'pv-bb main', () => fetchAll(ids, sv)), btn(T`Cancelar`, 'pv-bb', close)]
            : [btn(T`Cancelar`, 'pv-bb main', close), btn(T`Pedir igualmente`, 'pv-bb', () => fetchAll(ids, sv))])];
      box.append(h('div', { class: 'pv-b ask', role: 'group', 'aria-label': T`Completar las entradas` }, body));
    } else if (ask.phase === 'loading') box.append(h('div', { class: 'pv-b', role: 'status', tabindex: '-1' }, h('span', { text: T`Pidiendo a ${sv.name}… ${ask.done || 0} de ${k}` })));
    else if (ask.phase === 'error') box.append(h('div', { class: 'pv-b' }, h('span', { text: ask.bad ? T`${ask.bad} de ${k} no cuadran con su txid: no se usan.` : T`${sv.name} no ha devuelto ${ask.left} de ${k}.` }), btn(T`Reintentar`, 'pv-bb', () => fetchAll(ids, sv))));
    return box;
  }
  async function fetchAll(ids, sv) {
    const t = ++token, prevs = new Map();
    let done = 0, next = 0, bad = 0;
    ask = { phase: 'loading', done: 0 };
    out.querySelector('.rv-miss')?.replaceWith(missing(res.missing.length, res.tx.vin.length));
    out.querySelector('.rv-miss [role=status]')?.focus({ preventScroll: true });
    const worker = async () => {
      while (next < ids.length && t === token) {
        const id = ids[next++], hex = await fetchPrev(id);
        if (t !== token) return;
        try { const p = hex && parseTx(hexb(hex)); if (p && p.txid === id) prevs.set(id, { vout: p.vout }); else if (hex) bad++; } catch { bad++; }   // el hash manda, no el servidor
        done++;
        const s = out.querySelector('.rv-miss [role=status] span');
        if (s) s.textContent = T`Pidiendo a ${sv.name}… ${done} de ${ids.length}`;
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, worker));
    if (t !== token) return;
    if (prevs.size) { res = complete(res, prevs); st = {}; }
    ask = res.missing.length ? { phase: 'error', bad, left: ids.length - prevs.size - bad } : { phase: 'done' };
    draw(false);
    const say = res.missing.length ? null : h('p', { class: 'rv-ok', role: 'status', tabindex: '-1', text: T`Entradas completadas con ${sv.name}: ${prevs.size === 1 ? T`una tx anterior` : T`${prevs.size} txs anteriores`}, comprobadas contra su txid.` });
    if (say) { out.querySelector('.rv-sum')?.after(say); say.focus({ preventScroll: true }); }
    else out.querySelector('.rv-miss .pv-bb')?.focus({ preventScroll: true });
  }

  // el panel de privacidad, como en la vista de tx (sin «Mirar más allá»: esta tx aún no existe)
  function privacyOf(r, io, miss) {
    const mark = f => {
      const set = new Set(f ? [...f.ins.map(k => 'in:' + k), ...f.outs.map(k => 'out:' + k)] : []);
      io.classList.toggle('pv-on', set.size > 0);
      for (const t of io.querySelectorAll('.io-t[data-io]')) t.classList.toggle('pv-hit', set.has(t.dataset.io));
    };
    let pick = null;
    const btns = [];
    const item = (f, k) => {
      const ev = f.conf && h('details', { class: 'pv-ev' }, h('summary', { text: T`Ver evidencia` }),
        h('span', { text: confText(f.conf).replace(/^./, x => x.toUpperCase()) + '.' }),
        f.clues?.length ? h('span', {}, h('b', { text: T`Pistas: ` }), f.clues.map(clueText).join(', ') + (f.against?.length ? T` (en contra: ${f.against.map(clueText).join(', ')})` : '') + '.') : null,
        f.fp && h('span', {}, h('b', { text: T`Cuándo falla: ` }), f.fp),
        f.src && h('span', {}, h('b', { text: T`Fuente: ` }), f.src + '.'));
      const why = h('div', { class: 'pv-why', id: 'rv-why-' + k, hidden: true }, h('p', {}, h('b', { text: T`Qué significa: ` }), f.why),
        f.tip && h('p', {}, h('b', { text: T`Qué puedes hacer: ` }), f.tip), ev);
      const refs = f.ins.length + f.outs.length > 0;
      const b = h('button', { type: 'button', class: 'pv-f', 'aria-expanded': 'false', 'aria-controls': why.id, title: refs ? T`Por qué, y señalarlo en la lista` : T`Por qué` }, f.text);
      btns.push([f, b, why]);
      if (refs) {
        b.addEventListener('mouseenter', () => mark(f)); b.addEventListener('mouseleave', () => mark(pick));
        b.addEventListener('focus', () => mark(f)); b.addEventListener('blur', () => mark(pick));
      }
      b.addEventListener('click', () => {
        pick = pick === f ? null : f;
        for (const [g, x, w] of btns) { x.setAttribute('aria-expanded', String(pick === g)); w.hidden = pick !== g; }
        mark(pick && refs ? pick : null);
      });
      return h('li', { class: 'pv-' + f.sev }, b, why);
    };
    const kids = [];
    if (miss) kids.push(h('p', { class: 'pv-g' }, h('b', { text: T`Sin nota` }), h('span', { text: r.findings.length ? T`lo que ya se ve en las salidas` : T`nada llamativo en las salidas` })));
    else kids.push(h('p', { class: 'pv-g' }, h('i', { class: 'pv-i', 'aria-hidden': 'true' }), h('b', { text: r.label }),
      h('span', { text: r.findings.length ? T`lo que dejaría ver esta tx` : T`nada llamativo en esta tx` })),
    r.type && h('p', { class: 'pv-type' }, h('span', { text: T`Parece: ` }), h('b', { text: r.type.label }), h('span', { text: ` · ${confText(r.type.conf)}` })),
    !miss && r.weighs.length > 0 && r.fixed == null ? h('p', { class: 'pv-sum' }, h('b', { text: T`Por qué «${r.label}»: ` }), weighText(r)) : null,
    !miss && r.pros.length > 0 ? h('p', { class: 'pv-pro' }, h('b', { text: T`A favor: ` }), r.pros.join(' ')) : null);
    if (r.findings.length) kids.push(h('ul', { class: 'pv-l' }, r.findings.map(item)));
    if (r.tips.length) kids.push(h('details', { class: 'tx-more pv-how' }, h('summary', { text: T`Cómo mejorarlo` }), h('ul', {}, r.tips.map(t => h('li', { text: t })))));
    if (!miss) {
      // «Análisis completo»: lo mismo que en la vista de tx, con el mapa de enlaces sobre esta lista
      const mb = h('div', { class: 'pv-mb' }), det = h('details', { class: 'tx-more pv-more' }, h('summary', { text: T`Análisis completo` }), mb);
      det.addEventListener('toggle', () => {
        if (!res || !det.isConnected) return;
        if (det.open) more.fill(mb, { c: st, tx: res.tx, r, spends: null, uses: null, io, list: true });
        else more.paint(io, null);
      });
      kids.push(det);
    }
    kids.push(h('p', { class: 'pv-note', text: T`Indicios estadísticos, no pruebas. Solo mira esta tx: no sabe si alguna dirección ya se usó antes.` }));
    return h('section', { class: 'pv-c rv-pv pv-' + (miss ? 'media' : r.grade) }, h('h4', { class: 'rv-h4', text: T`Privacidad` }), kids);
  }

  const view = h('div', { class: 'rv' },
    h('p', { class: 'rv-lead', text: T`Pega una PSBT (base64 o hex) o una tx en hex, firmada o no, y mira qué dejaría ver antes de enviarla.` }),
    h('label', { class: 'rv-label', for: 'rv-in', text: T`PSBT o tx en hex` }, h('kbd', { text: 'Ctrl / ⌘ + Enter' })), ta, file,
    h('div', { class: 'rv-acts' },
      h('button', { type: 'button', class: 'fw-a rv-go', text: T`Revisar`, onclick: () => run() }),
      h('button', { type: 'button', class: 'fw-a', text: T`Abrir archivo…`, onclick: () => file.click() }),
      h('button', { type: 'button', class: 'fw-a', text: T`Borrar`, onclick: clear })),
    h('p', { class: 'rv-safe', text: T`Se lee en este navegador: no se envía a ningún sitio ni se guarda. Una PSBT no lleva claves privadas, pero sí tus direcciones e importes.` }),
    live, out);
  view.dispose = dispose;
  return view;
}
