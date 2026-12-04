// Informe del bloque que se mira: quién lo minó, cuánto se llevó, cómo de lleno va, la fee mediana
// y sus tres transacciones más grandes. Todo sale de lo que la página ya tiene del bloque (sus
// metadatos y su maqueta): no hace ninguna petición. Los textos del servidor entran por textContent.
import { nf, fix, fmtRate, fmtBTC, fmtSize, fmtVsize, subsidy } from './format.js';
import { feeCss } from './color.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);
const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const short = id => id.slice(0, 6) + '…' + id.slice(-6);

// box: el <aside>. onTx(txid): abrir una tx. onPool(nombre): resaltar los bloques de ese pool.
// pools(nombre): [cuántos de los recientes son suyos, cuántos recientes hay]. compare: el comparador
// (compare.js), que pinta en este mismo panel cuando se le elige un segundo bloque.
export function createReport({ box, onTx, onPool, pools, onClose, compare, hitos }) {
  const body = el('div', 'rep-b'), title = el('h2', '', 'Informe'), x = el('button', 'x', '×');
  x.type = 'button'; x.setAttribute('aria-label', 'Cerrar el informe'); title.id = 'rep-t';
  box.setAttribute('aria-labelledby', 'rep-t');
  box.tabIndex = -1;                                   // al abrirse recibe el foco: el teclado y el lector siguen dentro
  box.replaceChildren(x, title, body);
  x.onclick = () => api.close();
  const row = (label, ...kids) => el('div', 'r', null, el('dt', '', label), el('dd', '', null, ...kids));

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
    body.replaceChildren(el('dl', '', null, ...rows), el('h3', '', 'Las 3 más grandes'), list, vs || '');
  }

  const api = {
    get isOpen() { return !box.hidden; },
    render,
    open(meta, hl) { box.hidden = false; render(meta, hl); },
    close() { if (box.hidden) return; const had = box.contains(document.activeElement); box.hidden = true; compare?.set(null); box.classList.remove('vs'); onClose?.(had); },
  };
  return api;
}
