// Informe del bloque que se mira: quién lo minó, cuánto se llevó, cómo de lleno va, la fee mediana
// y sus tres transacciones más grandes. Todo sale de lo que la página ya tiene del bloque (sus
// metadatos y su maqueta): no hace ninguna petición. Los textos del servidor entran por textContent.
import { difference } from './inspection.js';
import { nf, fmtHM, fix, fmtRate, fmtBTC, fmtSize, fmtVsize, subsidy } from './format.js';
import { feeCss } from './color.js';
import { opReturnShare } from './flags.js';
import { T, N, tr } from './i18n.js';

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
export function createReport({ box, onTx, onPool, pools, onClose, compare, hitos, verify, replay, source, sourceLabel, candidate, inQueue, highlight, follow }) {
  const body = el('div', 'rep-b'), title = el('h2', '', T`Informe`), x = el('button', 'x', '×');
  x.type = 'button'; x.setAttribute('aria-label', T`Cerrar el informe`); title.id = 'rep-t';
  box.setAttribute('aria-labelledby', 'rep-t');
  box.tabIndex = -1;                                   // al abrirse recibe el foco: el teclado y el lector siguen dentro
  box.replaceChildren(x, title, body);
  x.onclick = () => api.close();
  const row = (label, ...kids) => el('div', 'r', null, el('dt', '', label), el('dd', '', null, ...kids));

  // ---- «Verificar este bloque»: un nodo por bloque, que sobrevive a los repintados del informe ----
  const checks = new Map();                            // id → { node } (los últimos 6)
  const MARK = { true: ['✓', 'ok', N`Correcto: `], false: ['✗', 'bad', N`No cuadra: `], null: ['–', 'na', N`Sin comprobar: `] };
  const WHY = { 'sin encabezado': N`el servidor no dio el encabezado`, 'encabezado no válido': N`el encabezado que dio el servidor no mide 80 bytes`,
    'sin lista de txs': N`el servidor no dio la lista de txs`, 'lista de txs no válida': N`la lista de txs no es válida`, 'bits no válidos': N`el objetivo del encabezado no es válido`,
    'anterior no cargado': N`el bloque anterior no está cargado aquí`, 'encabezado ajeno': N`ese encabezado no es el de este bloque` };
  function verifyNode(meta) {
    let c = checks.get(meta.id);
    if (c) return c.node;
    const go = el('button', 'vf-go', T`Verificar este bloque`), hint = el('p', 'vf-h', T`Pide el encabezado y la lista de txs, y hace las cuentas en tu navegador.`);
    const list = el('ul', 'vf-l'), say = el('p', 'vf-s'), node = el('section', 'vf', null, el('h3', '', T`No confíes, verifica`), go, hint, list, say);
    go.type = 'button'; list.hidden = say.hidden = true; say.setAttribute('role', 'status');
    const line = (ok, text) => { const [m, cls, sr0] = MARK[String(ok)], sr = tr(sr0); const i = el('i', '', m); i.setAttribute('aria-hidden', 'true'); return el('li', cls, null, i, el('span', 'sr', sr), el('span', '', text)); };
    const prevN = meta.height > 0 ? '#' + nf.format(meta.height - 1) : '';
    go.onclick = async () => {
      go.disabled = true; go.textContent = T`Verificando…`; hint.hidden = true; list.hidden = false;
      const wait = el('li', 'na', T`Pidiendo el encabezado y las txs…`);
      list.replaceChildren(wait);
      let r = null;
      try { r = await verify(meta, (d, t) => { wait.textContent = T`Calculando la raíz de Merkle… ${Math.round(d / t * 100)} %`; }); } catch { /* r queda en null */ }
      if (!r) { list.replaceChildren(line(null, T`No se pudo: el servidor no respondió.`)); go.disabled = false; go.textContent = T`Reintentar`; return; }
      const why = k => (r[k].why ? ` (${tr(WHY[r[k].why]) || T`no se pudo`})` : '');
      list.replaceChildren(
        line(r.hash.ok, r.hash.ok ? T`El hash del encabezado es el id del bloque` : r.hash.ok === false ? T`El hash del encabezado no es el id del bloque` : T`Hash del encabezado` + why('hash')),
        line(r.pow.ok, r.pow.ok ? T`Prueba de trabajo: el hash no supera el objetivo` : r.pow.ok === false ? T`Prueba de trabajo: el hash supera el objetivo` + why('pow') : T`Prueba de trabajo` + why('pow')),
        line(r.merkle.ok, r.merkle.ok ? T`Raíz de Merkle: sale de ${r.merkle.n === 1 ? T`su única tx` : T`sus ` + nf.format(r.merkle.n) + T` txs`}` : r.merkle.ok === false ? T`Raíz de Merkle: no sale de la lista de txs` + why('merkle') : T`Raíz de Merkle` + why('merkle')),
        line(r.prev.ok, r.prev.genesis ? (r.prev.ok ? T`Es el primero: no apunta a ningún bloque anterior` : T`Dice tener un bloque anterior, y es el primero`)
          : r.prev.ok ? T`Apunta al bloque anterior, ${prevN}` : r.prev.ok === false ? T`No apunta al ${prevN} que tienes cargado` : T`Enlace con el anterior` + why('prev')));
      const all = [r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], bad = all.includes(false), part = all.includes(null);
      say.className = 'vf-s' + (bad ? ' bad' : '');
      say.replaceChildren(el('b', '', bad ? T`Algo no cuadra con lo que da este servidor.` : part ? T`Lo que sale con ✓ lo has comprobado tú, no tu servidor.` : T`Lo has comprobado tú, no tu servidor.`),
        T` No valida las firmas ni los scripts: eso lo hace tu nodo.`);
      say.prepend(el('strong','',T`${all.filter(Boolean).length} de 4 comprobaciones correctas`), el('br'));
      say.hidden = false;
      if (part && !bad) { go.disabled = false; go.textContent = T`Reintentar`; }
      else { const had = document.activeElement === go; go.hidden = true; if (had) { say.tabIndex = -1; say.focus({ preventScroll: true }); } }   // el foco no se pierde con el botón
    };
    checks.set(meta.id, { node });
    if (checks.size > 6) checks.delete(checks.keys().next().value);
    return node;
  }

  let restoreForecast;
  // El conjunto de la plantilla es independiente de la muestra visual y de su cobertura.
  function comparison(meta, txs) {
    const snap = meta.candidate;
    restoreForecast = null;
    const diff = snap && txs && difference(snap, txs.map(t => t.txid), source());
    if (!diff) return el('p', 'vf-h', T`Sin plantilla previa para comparar.`);
    const box = el('details', 'forecast'), tabs = el('div', 'forecast-tabs'), list = el('div', 'forecast-list');
    const names = { matched: T`Coinciden`, waiting: T`Fuera`, extra: T`Adicionales` };
    const captions = {
      matched: T`Estaban en la plantilla y entraron en el bloque.`,
      waiting: T`Estaban en la plantilla y quedaron fuera. La ausencia de datos no implica rechazo.`,
      extra: T`Se minaron sin figurar en esa plantilla.`,
    };
    box.append(el('summary','',T`Candidato y bloque minado`),
      el('p', 'vf-h', `${sourceLabel()} · ${fmtHM(new Date(snap.at), true)} · ${nf.format(snap.ids.size)} txs`),
      tabs,list);
    function select(k, offset = 0) {
      const ids = diff[k], page = ids.slice(offset,offset + 5);
      for (const b of tabs.children) b.setAttribute('aria-pressed',String(b.dataset.k === k));
      list.replaceChildren(el('p','vf-h',captions[k]));
      for (const id of page) {
        const seen = candidate()?.has(id) || inQueue(id);
        const text = k !== 'waiting' ? T`Localizar` : seen ? T`En cola` : T`Sin datos`;
        const row = el('button','forecast-row',null,el('code','',short(id)),el('span','',text));
        row.dataset.tx = id;
        row.type = 'button'; row.disabled = k === 'waiting' && !seen && !follow;
        row.onmouseenter = row.onfocus = () => highlight(id,'•');
        row.onmouseleave = row.onblur = () => highlight(null);
        // El toque de un botón en Safari no implica que reciba el foco.
        const open = k === 'waiting' && !seen ? follow : onTx;
        row.onclick = () => open?.(id, { k, offset });
        list.append(row);
      }
      if (ids.length > 5) {
        const bar = el('div','pages');
        for (const step of [-5,5]) {
          const b = el('button','',step < 0 ? T`Anterior` : T`Siguiente`);
          b.type = 'button'; b.disabled = offset+step < 0 || offset+step >= ids.length;
          b.onclick = () => { select(k,offset+step); list.querySelector('button:not(:disabled)')?.focus(); };
          bar.append(b);
        }
        list.append(bar);
      }
    }
    for (const [k,label] of Object.entries(names)) {
      const b = el('button',k,null,el('b','num',nf.format(diff[k].length)),el('span','',label));
      b.type = 'button'; b.dataset.k = k; b.onclick = () => select(k); tabs.append(b);
    }
    restoreForecast = ({k, offset}) => { box.open = true; select(k,offset); };
    select('matched');
    return box;
  }

  function render(meta, hl) {
    if (!meta) return;
    if (compare?.h === meta.height) compare.set(meta.height > 0 ? meta.height - 1 : 1);   // el que se mira ha cambiado: nunca consigo mismo
    box.classList.toggle('vs', compare?.h != null);
    if (compare?.h != null) { compare.render(title, body, meta, () => { compare.set(null); render(meta, hl); body.querySelector('.vs-go')?.focus(); }); return; }
    title.replaceChildren(T`Bloque `, el('b', 'num', '#' + nf.format(meta.height)));
    const pool = clean(meta.extras?.pool?.name, 32), n = num(meta.txs ?? meta.tx_count), w = num(meta.weight);
    const fees = num(meta.extras?.totalFees) ?? num(meta.fees), sub = subsidy(meta.height), med = num(meta.extras?.medianFee);
    const range = Array.isArray(meta.extras?.feeRange) ? meta.extras.feeRange.map(num).filter(v => v != null) : [];
    const rows = [];
    if (pool) {
      const b = el('button', 'pool', pool), [mine, all] = pools(pool);
      b.type = 'button'; b.setAttribute('aria-pressed', String(hl === pool));
      b.title = hl === pool ? T`Quitar el resaltado` : T`Resaltar sus bloques recientes`;
      b.onclick = () => onPool(pool);
      rows.push(row(T`Pool`, b, all > 1 ? el('small', '', T`${mine} de los últimos ${all}`) : ''));
    }
    rows.push(row(T`Recompensa`, fees == null ? '—' : fmtBTC(sub + fees), fees != null ? el('small', '', T`subsidio ${fix(sub / 1e8, 3)} + fees ${fix(fees / 1e8, fees >= 1e7 ? 3 : 4)}`) : ''));
    if (w != null) {
      const pct = Math.min(100, w / 4e4), bar = el('i', 'bar', null, el('i'));
      bar.firstChild.style.setProperty('width', pct + '%');
      rows.push(row(T`Lleno`, `${fix(pct, pct >= 99.95 ? 0 : 1)} %`, bar, el('small', '', [fmtVsize(w / 4), n ? nf.format(n) + T` txs` : ''].filter(Boolean).join(' · '))));
    }
    if (meta.fromPool != null && n > 1) {
      rows.push(row(T`Muestra local`, T`La app registró ${nf.format(meta.fromPool)} de ${nf.format(n - 1)} txs antes del bloque`,
        el('small', '', T`Sin la coinbase, creada por el minero.`)));
    }
    if (med != null) rows.push(row(T`Fee mediana`, `~${fmtRate(med)} sat/vB`, range.length > 1 ? el('small', '', T`de ${fmtRate(range[0])} a ${fmtRate(range[range.length - 1])}`) : ''));
    const opr = opReturnShare(meta.thumb?.ordered);      // de las marcas que ya llegaron con el bloque: sin pedir nada
    if (opr) rows.push(row('OP_RETURN', T`${nf.format(opr.n)} txs`, el('small', '', T`${fix(opr.pct, opr.pct >= 10 || !opr.n ? 0 : 1)} % de las txs, sin coinbase`)));
    const hs = hitos?.(meta) || [];
    if (hs.length) rows.push(el('div', 'r hito', null, el('dt', '', hs.length > 1 ? T`◆ Hitos` : T`◆ Hito`), el('dd', '', null, ...hs.map(h => el('span', '', h)))));
    // las tres más grandes (por vbytes), sin la coinbase: salen de la maqueta, cuando ya está
    const txs = meta.thumb?.ordered, list = el('ol', 'big');
    if (txs?.length > 1) {
      const top = txs.some(t => t.unknown) ? [] : txs.slice(1).filter(t => num(t.vsize)).sort((a, b) => b.vsize - a.vsize).slice(0, 3);
      for (const t of top) {
        const sq = el('i', 'sq'), b = el('button', '', null, sq, el('code', '', short(t.txid)), el('span', 'num', fmtSize(t.vsize)), el('span', 'num', `${fmtRate(t.rate)} sat/vB`));
        sq.style.setProperty('background', feeCss(t.rate));
        b.type = 'button'; b.title = T`Abrir la transacción`; b.onclick = () => onTx(t.txid);
        const rank = String(list.children.length + 1);
        b.dataset.tx = t.txid;
        b.onmouseenter = b.onfocus = () => highlight(t.txid, rank);
        b.onmouseleave = b.onblur = () => highlight(null);
        list.append(el('li', '', null, b));
      }
      if (!top.length) list.append(el('li', 'none', T`Este servidor no da el tamaño de las txs.`));
    } else list.append(el('li', 'none', T`Cargando el bloque…`));
    const vs = compare && el('button', 'vs-go', T`Comparar con otro bloque…`);
    if (vs) { vs.type = 'button'; vs.onclick = () => { compare.set(meta.height > 0 ? meta.height - 1 : 1); render(meta, hl); box.scrollTop = 0; body.querySelector('[data-k="p"]:not(:disabled),[data-k="b"]')?.focus({ preventScroll: true }); }; }
    const again = replay && txs?.length > 1 && !txs.some(t => t.unknown) && el('button', 'vs-go', T`Ver cómo se llenó ▸`);
    if (again) { again.type = 'button'; again.title = T`Repite en el cubo la llegada de sus txs, unas 30 veces más deprisa`; again.onclick = () => replay(meta); }
    body.replaceChildren(el('dl', '', null, ...rows), el('h3', '', T`Las 3 más grandes`), list, again || '', comparison(meta, txs), verify ? verifyNode(meta) : '', vs || '');
  }

  const api = {
    get isOpen() { return !box.hidden; },
    render,
    restore(state) { restoreForecast?.(state); },
    open(meta, hl) { box.hidden = false; render(meta, hl); },
    close() { if (box.hidden) return; const had = box.contains(document.activeElement); box.hidden = true; compare?.set(null); box.classList.remove('vs'); onClose?.(had); },
  };
  return api;
}
