// Informe del bloque que se mira: quién lo minó, cuánto se llevó, cómo de lleno va, la fee mediana
// y sus tres transacciones más grandes. Todo sale de lo que la página ya tiene del bloque (sus
// metadatos y su maqueta): no hace ninguna petición. Los textos del servidor entran por textContent.
import { nf, fix, fmtRate, fmtBTC, fmtSize, fmtVsize, subsidy } from './format.js';
import { feeCss } from './color.js';
import { opReturnShare } from './flags.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);
const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const short = id => id.slice(0, 6) + '…' + id.slice(-6);

// box: el <aside>. onTx(txid): abrir una tx. onPool(nombre): resaltar los bloques de ese pool.
// pools(nombre): [cuántos de los recientes son suyos, cuántos recientes hay]. compare: el comparador
// (compare.js), que pinta en este mismo panel cuando se le elige un segundo bloque.
// verify(meta, onStep): pide el encabezado y los txids y devuelve las cuatro comprobaciones de
// verify.js (o null si aquí no se puede: modo demo). Solo se llama al pulsar «Verificar este bloque».
// replay(meta): arranca «Ver cómo se llenó» (la repetición del bloque en el cubo; la lleva main.js).
export function createReport({ box, onTx, onPool, pools, onClose, compare, hitos, verify, replay }) {
  const body = el('div', 'rep-b'), title = el('h2', '', 'Informe'), x = el('button', 'x', '×');
  x.type = 'button'; x.setAttribute('aria-label', 'Cerrar el informe'); title.id = 'rep-t';
  box.setAttribute('aria-labelledby', 'rep-t');
  box.tabIndex = -1;                                   // al abrirse recibe el foco: el teclado y el lector siguen dentro
  box.replaceChildren(x, title, body);
  x.onclick = () => api.close();
  const row = (label, ...kids) => el('div', 'r', null, el('dt', '', label), el('dd', '', null, ...kids));

  // ---- «Verificar este bloque»: un nodo por bloque, que sobrevive a los repintados del informe ----
  const checks = new Map();                            // id → { node } (los últimos 6)
  const MARK = { true: ['✓', 'ok', 'Correcto: '], false: ['✗', 'bad', 'No cuadra: '], null: ['–', 'na', 'Sin comprobar: '] };
  const WHY = { 'sin encabezado': 'el servidor no dio el encabezado', 'encabezado no válido': 'el encabezado que dio el servidor no mide 80 bytes',
    'sin lista de txs': 'el servidor no dio la lista de txs', 'lista de txs no válida': 'la lista de txs no es válida', 'bits no válidos': 'el objetivo del encabezado no es válido',
    'anterior no cargado': 'el bloque anterior no está cargado aquí', 'encabezado ajeno': 'ese encabezado no es el de este bloque' };
  function verifyNode(meta) {
    let c = checks.get(meta.id);
    if (c) return c.node;
    const go = el('button', 'vf-go', 'Verificar este bloque'), hint = el('p', 'vf-h', 'Pide el encabezado y la lista de txs, y hace las cuentas en tu navegador.');
    const list = el('ul', 'vf-l'), say = el('p', 'vf-s'), node = el('section', 'vf', null, el('h3', '', 'No confíes, verifica'), go, hint, list, say);
    go.type = 'button'; list.hidden = say.hidden = true; say.setAttribute('role', 'status');
    const line = (ok, text) => { const [m, cls, sr] = MARK[String(ok)]; const i = el('i', '', m); i.setAttribute('aria-hidden', 'true'); return el('li', cls, null, i, el('span', 'sr', sr), el('span', '', text)); };
    const prevN = meta.height > 0 ? '#' + nf.format(meta.height - 1) : '';
    go.onclick = async () => {
      go.disabled = true; go.textContent = 'Verificando…'; hint.hidden = true; list.hidden = false;
      const wait = el('li', 'na', 'Pidiendo el encabezado y las txs…');
      list.replaceChildren(wait);
      let r = null;
      try { r = await verify(meta, (d, t) => { wait.textContent = `Calculando la raíz de Merkle… ${Math.round(d / t * 100)} %`; }); } catch { /* r queda en null */ }
      if (!r) { list.replaceChildren(line(null, 'No se pudo: el servidor no respondió.')); go.disabled = false; go.textContent = 'Reintentar'; return; }
      const why = k => (r[k].why ? ` (${WHY[r[k].why] || 'no se pudo'})` : '');
      list.replaceChildren(
        line(r.hash.ok, r.hash.ok ? 'El hash del encabezado es el id del bloque' : r.hash.ok === false ? 'El hash del encabezado no es el id del bloque' : 'Hash del encabezado' + why('hash')),
        line(r.pow.ok, r.pow.ok ? 'Prueba de trabajo: el hash no supera el objetivo' : r.pow.ok === false ? 'Prueba de trabajo: el hash supera el objetivo' + why('pow') : 'Prueba de trabajo' + why('pow')),
        line(r.merkle.ok, r.merkle.ok ? `Raíz de Merkle: sale de ${r.merkle.n === 1 ? 'su única tx' : 'sus ' + nf.format(r.merkle.n) + ' txs'}` : r.merkle.ok === false ? 'Raíz de Merkle: no sale de la lista de txs' + why('merkle') : 'Raíz de Merkle' + why('merkle')),
        line(r.prev.ok, r.prev.genesis ? (r.prev.ok ? 'Es el primero: no apunta a ningún bloque anterior' : 'Dice tener un bloque anterior, y es el primero')
          : r.prev.ok ? `Apunta al bloque anterior, ${prevN}` : r.prev.ok === false ? `No apunta al ${prevN} que tienes cargado` : 'Enlace con el anterior' + why('prev')));
      const all = [r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], bad = all.includes(false), part = all.includes(null);
      say.className = 'vf-s' + (bad ? ' bad' : '');
      say.replaceChildren(el('b', '', bad ? 'Algo no cuadra con lo que da este servidor.' : part ? 'Lo que sale con ✓ lo has comprobado tú, no tu servidor.' : 'Lo has comprobado tú, no tu servidor.'),
        ' No valida las firmas ni los scripts: eso lo hace tu nodo.');
      say.hidden = false;
      if (part && !bad) { go.disabled = false; go.textContent = 'Reintentar'; }
      else { const had = document.activeElement === go; go.hidden = true; if (had) { say.tabIndex = -1; say.focus({ preventScroll: true }); } }   // el foco no se pierde con el botón
    };
    checks.set(meta.id, { node });
    if (checks.size > 6) checks.delete(checks.keys().next().value);
    return node;
  }

  function render(meta, hl) {
    if (!meta) return;
    if (compare?.h === meta.height) compare.set(meta.height > 0 ? meta.height - 1 : 1);   // el que se mira ha cambiado: nunca consigo mismo
    box.classList.toggle('vs', compare?.h != null);
    if (compare?.h != null) { compare.render(title, body, meta, () => { compare.set(null); render(meta, hl); body.querySelector('.vs-go')?.focus(); }); return; }
    title.replaceChildren('Bloque ', el('b', 'num', '#' + nf.format(meta.height)));
    const pool = clean(meta.extras?.pool?.name, 32), n = num(meta.txs ?? meta.tx_count), w = num(meta.weight);
    const fees = num(meta.extras?.totalFees) ?? num(meta.fees), sub = subsidy(meta.height), med = num(meta.extras?.medianFee);
    const range = Array.isArray(meta.extras?.feeRange) ? meta.extras.feeRange.map(num).filter(v => v != null) : [];
    const rows = [];
    if (pool) {
      const b = el('button', 'pool', pool), [mine, all] = pools(pool);
      b.type = 'button'; b.setAttribute('aria-pressed', String(hl === pool));
      b.title = hl === pool ? 'Quitar el resaltado' : 'Resaltar sus bloques recientes';
      b.onclick = () => onPool(pool);
      rows.push(row('Pool', b, all > 1 ? el('small', '', `${mine} de los últimos ${all}`) : ''));
    }
    rows.push(row('Recompensa', fmtBTC(sub + (fees || 0)), fees != null ? el('small', '', `subsidio ${fix(sub / 1e8, 3)} + fees ${fix(fees / 1e8, fees >= 1e7 ? 3 : 4)}`) : ''));
    if (w != null) {
      const pct = Math.min(100, w / 4e4), bar = el('i', 'bar', null, el('i'));
      bar.firstChild.style.setProperty('width', pct + '%');
      rows.push(row('Lleno', `${fix(pct, pct >= 99.95 ? 0 : 1)} %`, bar, el('small', '', [fmtVsize(w / 4), n ? nf.format(n) + ' txs' : ''].filter(Boolean).join(' · '))));
    }
    if (med != null) rows.push(row('Fee mediana', `~${fmtRate(med)} sat/vB`, range.length > 1 ? el('small', '', `de ${fmtRate(range[0])} a ${fmtRate(range[range.length - 1])}`) : ''));
    const opr = opReturnShare(meta.thumb?.ordered);      // de las marcas que ya llegaron con el bloque: sin pedir nada
    if (opr) rows.push(row('OP_RETURN', `${nf.format(opr.n)} txs`, el('small', '', `${fix(opr.pct, opr.pct >= 10 || !opr.n ? 0 : 1)} % de las txs, sin la coinbase`)));
    const hs = hitos?.(meta) || [];
    if (hs.length) rows.push(el('div', 'r hito', null, el('dt', '', hs.length > 1 ? '◆ Hitos' : '◆ Hito'), el('dd', '', null, ...hs.map(h => el('span', '', h)))));
    // las tres más grandes (por vbytes), sin la coinbase: salen de la maqueta, cuando ya está
    const txs = meta.thumb?.ordered, list = el('ol', 'big');
    if (txs?.length > 1) {
      const top = txs.slice(1).filter(t => num(t.vsize) && !t.unknown).sort((a, b) => b.vsize - a.vsize).slice(0, 3);
      for (const t of top) {
        const sq = el('i', 'sq'), b = el('button', '', null, sq, el('code', '', short(t.txid)), el('span', 'num', fmtSize(t.vsize)), el('span', 'num', `${fmtRate(t.rate)} sat/vB`));
        sq.style.setProperty('background', feeCss(t.rate));
        b.type = 'button'; b.title = 'Abrir la transacción'; b.onclick = () => onTx(t.txid);
        list.append(el('li', '', null, b));
      }
      if (!top.length) list.append(el('li', 'none', 'Este servidor no da el tamaño de las txs.'));
    } else list.append(el('li', 'none', 'Cargando el bloque…'));
    const vs = compare && el('button', 'vs-go', 'Comparar con otro bloque…');
    if (vs) { vs.type = 'button'; vs.onclick = () => { compare.set(meta.height > 0 ? meta.height - 1 : 1); render(meta, hl); box.scrollTop = 0; body.querySelector('[data-k="p"]:not(:disabled),[data-k="b"]')?.focus({ preventScroll: true }); }; }
    const again = replay && txs?.length > 1 && el('button', 'vs-go', 'Ver cómo se llenó ▸');
    if (again) { again.type = 'button'; again.title = 'Repite en el cubo la llegada de sus txs, unas 30 veces más deprisa'; again.onclick = () => replay(meta); }
    body.replaceChildren(el('dl', '', null, ...rows), el('h3', '', 'Las 3 más grandes'), list, again || '', verify ? verifyNode(meta) : '', vs || '');
  }

  const api = {
    get isOpen() { return !box.hidden; },
    render,
    open(meta, hl) { box.hidden = false; render(meta, hl); },
    close() { if (box.hidden) return; const had = box.contains(document.activeElement); box.hidden = true; compare?.set(null); box.classList.remove('vs'); onClose?.(had); },
  };
  return api;
}
