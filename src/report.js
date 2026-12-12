// Informe del bloque que se mira: quién lo minó, cuánto se llevó, cómo de lleno va, la fee mediana
// y sus tres transacciones más grandes. Solo se consultan el historial y la verificación
// al pedirlos. Los textos del servidor entran por textContent.
import { hasSignature } from './soundscape.js';
import { difference } from './inspection.js';
import { nf, fmtHM, fmtDate, numStr, fix, trim0, fmtRate, fmtBTC, fmtSize, fmtVsize, subsidy } from './format.js';
import { legendRate, feeCss } from './color.js';
import { blockStats } from './block-stats.js';
import { blockHistory, blockInterval, compareHistory, observations, windowSize } from './block-insights.js';
import { icon } from './icons.js';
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
export function createReport({ box, onBand, onTx, onPool, pools, onClose, compare, hitos, verify, replay, source, sourceLabel, candidate, inQueue, highlight, follow, draw, canInspect, failed, retry, recent = () => [], historySource, demo, playSignature }) {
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
    const key = source() + "/" + meta.id;
    let c = checks.get(key);
    if (c) return c.node;
    const go = el('button', 'vf-go', T`Verificar este bloque`), hint = el('p', 'vf-h', T`Pide el encabezado y la lista de txs, y hace las cuentas en tu navegador.`);
    const list = el('ul', 'vf-l'), say = el('p', 'vf-s'), node = el('section', 'vf', null, el('h3', '', T`No confíes, verifica`), go, hint, list, say);
    go.type = 'button'; list.hidden = say.hidden = true; say.setAttribute('role', 'status');
    const line = (ok, text) => { const [m, cls, sr0] = MARK[String(ok)], sr = tr(sr0); const i = el('i', '', m); i.setAttribute('aria-hidden', 'true'); return el('li', cls, null, i, el('span', 'sr', sr), el('span', '', text)); };
    const prevN = meta.height > 0 ? '#' + nf.format(meta.height - 1) : '';
    go.onclick = async () => {
      say.hidden = true; go.disabled = true; go.textContent = T`Verificando…`; hint.hidden = true; list.hidden = false;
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
    checks.set(key, { node });
    if (checks.size > 6) checks.delete(checks.keys().next().value);
    return node;
  }

  // Los cálculos usan la maqueta completa, también al filtrar el histograma.
  // La consulta es independiente del comparador de dos bloques y se cancela
  // si cambiamos de bloque, de servidor o de vista.
  const history = blockHistory(historySource);
  let generation, pending, expanded, problem, refresh;
  function resetHistory() {
    pending?.abort(); pending = null;
    expanded = problem = false;
  }
  function brief(meta, txs, diff, incomplete) {
    const facts = el('dl'), results = el('div','rp-past'), status = el('p','rp-note');
    const area = el('section','rp-brief',null,el('h3','',T`Lo más interesante de este bloque`),facts);
    const target = historySource ? windowSize(meta) : 0;
    const data = !incomplete && observations(meta, txs);
    const go = el('button','rp-history');
    go.type = 'button'; go.id = 'rp-history-go'; go.setAttribute('aria-controls','rp-past');
    status.setAttribute('role','status'); results.id = 'rp-past';
    const interval = el('span'), clockNote = el('p','rp-note');
    status.id = 'rp-history-status'; go.setAttribute('aria-describedby',status.id);
    area.append(clockNote);
    if (meta.height > 0) facts.append(row(T`Desde el bloque anterior`,interval));
    if (data) {
      const { n, known, older, space } = data;
      const addShare = (label, part, all, amount = '') => {
        const pct = all ? part / all * 100 : null;
        const value = pct == null ? T`Sin datos` : (pct > 0 && pct < .1 ? '<' + fix(.1,1)
          : pct < 100 && pct > 99.9 ? '>' + fix(99.9,1) : trim0(fix(pct,1))) + ' %';
        const line = row(label,amount + value);
        if (all) {
          line.classList.add('rp-share');
          line.style.setProperty('--share',pct + '%');
        }
        facts.append(line);
      };
      if (diff) facts.append(row(T`Ausentes de la última plantilla`,nf.format(diff.extra.length) + (diff.extra.length === 1 ? T` tx` : T` txs`)));
      const largest = n === 1 ? T`Espacio de la única tx` : T`Espacio de las ${Math.min(n,10)} mayores`;
      addShare(largest,space?.sum,space?.total,space ? fmtSize(space.sum) + ' · ' : '');
      addShare(T`Vistas más de 1 h antes`,older,known);
      const note = [T`Sin coinbase`];
      if (known) note.push(T`${nf.format(older)} de ${nf.format(known)} con hora`);
      if (known < n) note.push(T`${nf.format(n-known)} sin hora`);
      area.append(el('p','rp-note',note.join(' · ')));
    } else if (incomplete) area.append(el('p','rp-note',T`El resumen del bloque está incompleto.`));
    else if (meta.height === 0) area.append(el('p','rp-note',T`Es el primer bloque.`));

    function table(list) {
      const labels = { count:T`Transacciones`, full:T`Lleno`, rate:T`Fee mediana` + ' (sat/vB)' };
      const fmt = (key,v) => key === 'count' ? nf.format(v) : key === 'full' ? trim0(fix(v,2)) + ' %' : trim0(fix(v,2));
      const rows = compareHistory(meta,list);
      if (!rows.length) return el('p','rp-note',T`Faltan cifras para comparar estos bloques.`);
      const table = el('table','',null,el('thead','',null,el('tr','',null,el('td'),el('th','',T`Este bloque`),el('th','',T`Mediana`))));
      const body = el('tbody');
      table.setAttribute('aria-labelledby','rp-history-go');
      for (const { key, value, median, unusual } of rows) {
        const name = el('th','',labels[key]); name.scope = 'row';
        body.append(el('tr','',null,name,el('td','',fmt(key,value)),el('td','',fmt(key,median))));
        if (unusual && fmt(key,value) !== fmt(key,median)) {
          const text = unusual > 0 ? T`Mayor que en ${unusual} de 144 bloques.` : T`Menor que en ${-unusual} de 144 bloques.`;
          const note = el('td','rp-rank',text); note.colSpan = 3;
          body.append(el('tr','',null,note));
        }
      }
      table.append(body);
      return table;
    }

    refresh = () => {
      const list = history.previous(meta,recent()), gap = blockInterval(meta,list[0]);
      if (gap == null) interval.textContent = T`Sin datos`;
      else {
        const s = Math.abs(gap);
        interval.textContent = (gap < 0 ? '−' : '') + (s >= 3600 ? nf.format(Math.floor(s/3600)) + ' h ' : '') +
          (s >= 60 ? Math.floor(s%3600/60) + ' min ' : '') + s%60 + ' s';
      }
      clockNote.textContent = gap < 0 ? T`La hora declarada es anterior a la del bloque previo.` : '';
      if (!target) return;
      const ready = list.length === target, open = expanded && ready;
      const label = target === 1 ? T`Comparar con el anterior` : T`Comparar con los ${target} anteriores`;
      go.replaceChildren(icon('history',16), pending ? T`Cancelar · ${list.length} / ${target}` : problem ? T`Reintentar` : label);
      go.setAttribute('aria-expanded',String(open));
      results.hidden = !open;
      if (open) results.replaceChildren(table(list));
      const message = problem ? T`No se pudo completar la serie de bloques.` :
        pending ? T`Consultando el historial…` : !ready ? T`El servidor activo verá las alturas consultadas.` : '';
      if (status.textContent !== message) status.textContent = message;
    };
    function reveal() {
      refresh();
      if (!expanded || document.activeElement !== go) return;
      // Mostrar el resultado desplazando solo lo necesario, sin ocultar el foco.
      const overflow = results.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 12;
      const room = go.getBoundingClientRect().top - title.getBoundingClientRect().bottom - 6;
      if (overflow > 0 && room > 0) box.scrollTop += Math.min(overflow, room);
    }
    go.onclick = async () => {
      if (pending) { resetHistory(); refresh(); return; }
      const local = recent();
      if (history.previous(meta,local).length === target) {
        expanded = !expanded; problem = false; reveal(); return;
      }
      const ctl = pending = new AbortController();
      problem = false; refresh();
      let complete = false;
      try { complete = await history.load(meta,local,ctl.signal,() => refresh()); }
      catch { /* Sin respuesta: se puede reintentar solo a petición del usuario. */ }
      if (ctl.signal.aborted) return;
      pending = null; expanded = complete; problem = !complete; reveal();
    };
    if (target) area.append(go,status,results);
    refresh();
    return area;
  }

  let restoreForecast;
  // El conjunto de la plantilla es independiente de la muestra visual y de su cobertura.
  function comparison(meta, diff) {
    const snap = meta.candidate;
    restoreForecast = null;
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
      const desc = el('p','vf-h',captions[k]);
      list.replaceChildren(desc);
      if (!ids.length) list.append(el('p','vf-h',T`Sin transacciones en este grupo.`));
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
          if (step > 0) bar.append(el('span','num',`${nf.format(offset+1)}–${nf.format(offset+page.length)} / ${nf.format(ids.length)}`));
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

  // Solo conservamos el filtro del bloque actual. Identidad de la maqueta para
  // reutilizar los recuentos al resaltar un pool o cambiar la paleta.
  let shown, filter, cached, ordered;
  function transactions(txs) {
    const area = el('section', 'rp-tx');
    const list = el('ol', 'big');
    if (!txs || txs.length < 2) {
      const text = txs ? T`Solo contiene la coinbase.` : failed?.() ? T`No se pudo descargar el bloque` : T`Cargando el bloque…`;
      const status = el('p', 'vf-h', text); status.setAttribute('role','status');
      area.append(status);
      if (!txs && failed?.()) {
        const b = el('button','vf-go',T`Reintentar`);
        b.type = 'button'; b.onclick = retry; area.append(b);
      }
      return area;
    }
    if (txs !== ordered) { cached = blockStats(txs); ordered = txs; }
    const { total, known, bands, marked, marks, largest } = cached;
    const header = el('h3', 'rp-hist-title', T`Tarifas`, el('span', '', 'sat/vB'));
    const bars = el('div', 'rp-bars'), tags = el('div', 'rp-tags');
    const buttons = new Map();
    const read = el('p','rp-read');
    read.setAttribute('role','status'); read.setAttribute('aria-atomic','true');
    const clear = el('button','rp-clear',T`Quitar filtro`);
    clear.type = 'button';
    const show = el('button','rp-show',T`Ver en el bloque`);
    show.type = 'button';
    show.onclick = () => {
      const range = bands[filter];
      if (range) onBand(range.from,range.to);
    };
    const biggest = el('h3','rp-largest');
    function select(k) {
      filter = k;
      const { n, top } = largest(k);
      const label = buttons.get(k)?.title;
      read.textContent = label || (known === total ? T`${nf.format(total)} txs sin coinbase` : T`${nf.format(known)} de ${nf.format(total)} txs sin coinbase`);
      clear.hidden = k == null;
      show.hidden = !onBand || !Number.isInteger(k) || !bands[k];
      for (const [key, b] of buttons) b.setAttribute('aria-pressed',String(k === key));
      biggest.textContent = n >= 3 ? T`Las 3 más grandes` : T`Transacciones`;
      list.replaceChildren();
      for (const t of top) {
        const rank = String(list.children.length + 1);
        const sq = el('i', 'sq'), b = el('button', 'rp-open', null, sq, el('code', '', short(t.txid)),
          el('span', 'num', fmtSize(t.vsize)), el('span', 'num', `${legendRate(t.rate)} sat/vB`));
        sq.style.setProperty('background', feeCss(t.rate));
        const li = el('li','',null,b);
        const action = (btn, title, privacy) => {
          btn.type = 'button'; btn.title = title; btn.dataset.tx = t.txid;
          btn.onclick = () => onTx(t.txid, null, privacy);
          btn.onmouseenter = btn.onfocus = () => highlight(t.txid, rank);
          btn.onmouseleave = btn.onblur = () => highlight(null);
        };
        action(b, T`Abrir la transacción`, false);
        if (canInspect?.()) {
          const shield = el('button','rp-shield',null,icon('shield',17));
          shield.setAttribute('aria-label', T`Privacidad de la transacción ${rank}`);
          shield.setAttribute('aria-describedby','rp-pv-info');
          action(shield, T`Ver el análisis de privacidad`, true);
          li.append(shield);
        }
        list.append(li);
      }
      if (!known) list.append(el('li', 'none', T`Este servidor no da el tamaño de las txs.`));
    }
    function bind(b, key, count, title) {
      b.type = 'button'; b.disabled = !count; b.title = title; b.setAttribute('aria-label', title);
      b.onclick = () => select(filter === key ? null : key);
      buttons.set(key,b);
    }
    if (known) {
      const peak = Math.max(...bands.map(b => b.count));
      for (const [i, { from, to, count }] of bands.entries()) {
        const fill = el('i'), upper = to === Infinity ? '+' : '';
        const text = upper ? '≥ ' + numStr(from) : T`Desde ${numStr(from)} hasta menos de ${numStr(to)}`;
        const bar = el('button','',null,el('b','num',nf.format(count)),el('span','',null,fill),el('small','num',numStr(from)+upper));
        fill.style.setProperty('--ratio',String(count/peak));
        fill.style.setProperty('--fee',feeCss(upper ? from : (from+to)/2));
        bind(bar,i,count,`${text} sat/vB · ${nf.format(count)} txs`);
        bars.append(bar);
      }
      bars.setAttribute('role','group'); bars.setAttribute('aria-label',T`Filtrar por tarifa`);
      area.append(header,bars);
      if (marked) {
        for (const {kind, count} of marks) {
          const b = el('button','',kind.label,el('b','num',nf.format(count)));
          bind(b,kind.k,count,`${kind.label} · ${nf.format(count)} / ${nf.format(marked)} txs`);
          b.setAttribute('aria-description',kind.tip); b.title += ' · ' + kind.tip;
          tags.append(b);
        }
        area.append(tags);
        if (marked !== total) area.append(el('p','vf-h',T`Marcas disponibles en ${nf.format(marked)} de ${nf.format(total)} txs.`));
      }
      area.append(el('div','rp-info',null,read,clear),show);
    }
    clear.onclick = () => { const old = buttons.get(filter); select(null); old?.focus({ preventScroll:true }); };
    area.append(biggest,list);
    select(buttons.get(filter)?.disabled === false ? filter : null);
    if (canInspect?.() && known) {
      const help = el('p','rp-pv-info',null,icon('shield',16),
        el('span','',T`Privacidad` + ' · ' + T`Al abrir una tx, el servidor recibe su ID. El análisis se hace en tu navegador.`));
      help.id = 'rp-pv-info'; area.append(help);
    }
    return area;
  }

  function render(meta, hl) {
    if (!meta) return;
    const changed = shown !== meta.id;
    if (changed) { shown = meta.id; filter = null; box.scrollTop = 0; }
    const poolFocus = body.querySelector('.pool:focus'), briefFocus = body.querySelector('.rp-history:focus');
    if (changed || compare?.h != null || generation !== historySource?.gen) resetHistory();
    generation = historySource?.gen;
    if (compare?.h === meta.height) compare.set(meta.height > 0 ? meta.height - 1 : 1);
    box.classList.toggle('vs', compare?.h != null);
    if (compare?.h != null) {
      compare.render(title, body, meta, () => { compare.set(null); render(meta, hl); body.querySelector('.rp-compare')?.focus(); });
      return;
    }
    title.replaceChildren(T`Bloque `, el('b', 'num', '#' + nf.format(meta.height)));
    const pool = clean(meta.extras?.pool?.name, 32), n = num(meta.txs ?? meta.tx_count), w = num(meta.weight);
    const fees = num(meta.extras?.totalFees) ?? num(meta.fees), sub = subsidy(meta.height), med = num(meta.extras?.medianFee);
    const range = Array.isArray(meta.extras?.feeRange) ? meta.extras.feeRange.map(num).filter(v => v != null) : [];
    const txs = meta.thumb?.ordered;
    const summary = el('div','rp-summary'), identity = el('div','rp-id');
    if (txs?.length && draw) {
      const cv = el('canvas','rp-mosaic'); cv.width = cv.height = 132;
      cv.setAttribute('aria-hidden','true'); draw(cv,meta); summary.append(cv);
    }
    if (pool) {
      const b = el('button','pool',pool), [mine, all] = pools(pool);
      b.type = 'button'; b.setAttribute('aria-pressed', String(hl === pool));
      b.title = hl === pool ? T`Quitar el resaltado` : T`Resaltar sus bloques recientes`;
      b.onclick = () => onPool(pool); identity.append(b);
      if (all > 1) identity.append(el('small','',T`${mine} de los últimos ${all}`));
    }
    if (num(meta.timestamp) > 0 && meta.timestamp <= 8.64e12) identity.append(el('time','',fmtDate(meta.timestamp)));
    summary.append(identity);
    const pct = w == null ? null : Math.min(100, w / 4e4);
    const metrics = el('dl','rp-metrics',null,
      row(T`Transacciones`, n == null ? '—' : nf.format(n)),
      row(T`Lleno`, pct == null ? '—' : fix(pct,pct >= 99.95 ? 0 : 1) + ' %'),
      row(T`Fee mediana`, med == null ? '—' : fmtRate(med), med == null ? '' : el('span','',' sat/vB')));
    const actions = el('div','rp-actions');
    if (replay && txs?.length > 1 && !txs.some(t => t.unknown)) {
      const again = el('button','vs-go rp-play',null,icon('play',16),T`Repetir`);
      again.type = 'button'; again.title = T`Ver cómo se llenó ▸`;
      again.setAttribute('aria-description',T`Repite en el cubo la llegada de sus txs, unas 30 veces más deprisa`);
      again.onclick = () => replay(meta); actions.append(again);
    }
    if (compare) {
      const vs = el('button','vs-go rp-compare',null,icon('compare',16),T`Comparar`);
      vs.type = 'button'; vs.title = T`Comparar con otro bloque…`;
      vs.onclick = () => {
        compare.set(meta.height > 0 ? meta.height - 1 : 1); render(meta, hl); box.scrollTop = 0;
        body.querySelector('[data-k="p"]:not(:disabled),[data-k="b"]')?.focus({ preventScroll: true });
      };
      actions.append(vs);
    }
    if (playSignature && hasSignature(meta.id, demo)) {
      const label = demo ? T`Escuchar firma simulada` : T`Escuchar firma musical`;
      const music = el('button', 'vs-go rp-signature', null, icon('music', 16), label);
      music.type = 'button';
      music.title = T`Suena una vez y no cambia tus ajustes de sonido.`;
      music.setAttribute('aria-description', music.title);
      const result = el('span', 'vf-h');
      result.setAttribute('role', 'status');
      result.hidden = true;
      music.onclick = async () => {
        if (music.hasAttribute('aria-busy')) return;
        result.hidden = true;
        music.setAttribute('aria-busy', 'true');
        let played;
        try { played = await playSignature(meta.id); } catch { /* reintento con otro toque */ }
        music.removeAttribute('aria-busy');
        if (!played?.ok) {
          result.textContent = played?.why === 'busy' ? T`Está sonando un aviso. Prueba de nuevo en unos segundos.`
            : T`No se pudo reproducir. Revisa el sonido en Ajustes.`;
          result.hidden = false;
        }
      };
      actions.append(music, result);
    }
    const rows = [];
    rows.push(row(T`Recompensa`, fees == null ? '—' : fmtBTC(sub + fees), fees != null ? el('small', '', T`subsidio ${fix(sub / 1e8, 3)} + fees ${fix(fees / 1e8, fees >= 1e7 ? 3 : 4)}`) : ''));
    if (w != null) rows.push(row(T`Tamaño virtual`, fmtVsize(w / 4)));
    if (range.length > 1) rows.push(row(T`Tarifas`, T`de ${fmtRate(range[0])} a ${fmtRate(range[range.length - 1])}` + ' sat/vB'));
    if (meta.fromPool != null && n > 1) rows.push(row(T`Muestra local`,
      T`La app registró ${nf.format(meta.fromPool)} de ${nf.format(n - 1)} txs antes del bloque`,
      el('small', '', T`Sin la coinbase, creada por el minero.`)));
    const hs = hitos?.(meta) || [];
    if (hs.length) rows.push(el('div', 'r hito', null, el('dt', '', hs.length > 1 ? T`◆ Hitos` : T`◆ Hito`), el('dd', '', null, ...hs.map(h => el('span', '', h)))));
    const snap = meta.candidate;
    const incomplete = historySource && meta.tx_count > 0 && txs && txs.length !== meta.tx_count;
    const diff = !incomplete && snap?.ids instanceof Set && txs && difference(snap, txs.map(t => t.txid), source());
    body.replaceChildren(summary,metrics,actions,brief(meta,txs,diff,incomplete),transactions(txs),incomplete ? '' : comparison(meta,diff),
      el('dl','rp-details',null,...rows),verify ? verifyNode(meta) : '');
    if (briefFocus && !changed) body.querySelector('.rp-history')?.focus({ preventScroll:true });
    if (poolFocus && !changed) body.querySelector('.pool')?.focus({ preventScroll:true });
  }

  const api = {
    get isOpen() { return !box.hidden; },
    render,
    escape() {
      const action = box.classList.contains('vs') ? box.querySelector('[data-k="b"]') : body.querySelector('.rp-clear:not([hidden])');
      if (!action) return false;
      action.click(); return true;
    },
    restore(state) { restoreForecast?.(state); },
    open(meta, hl) { box.hidden = false; render(meta, hl); },
    close() { if (box.hidden) return; if (pending) resetHistory(); const had = box.contains(document.activeElement); box.hidden = true; compare?.set(null); box.classList.remove('vs'); onClose?.(had); },
  };
  return api;
}
