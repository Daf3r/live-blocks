// Exploración local. Congelamos filas y métricas al entrar para que ni el foco ni
// una comparación salten de transacción cuando el servidor actualice la plantilla.
import { icon } from './icons.js';
import { T } from './i18n.js';
import { nf, fmtRate, fmtHM, fmtSize, fmtVsize } from './format.js';
import { KINDS, kindOf } from './flags.js';
import { ranked } from './inspection.js';
import { feeCss } from './color.js';

const el = (tag, cls = '', text = null, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  n.append(...kids.filter(Boolean));
  return n;
};
function action(text, run, cls = '') {
  const b = el('button', cls, text);
  b.type = 'button'; b.onclick = run;
  return b;
}
function select(label, options, value, onChange) {
  const s = el('select');
  s.setAttribute('aria-label', label);
  for (const [v, t] of options) s.add(new Option(t, v));
  s.value = value; s.onchange = () => onChange(s.value);
  return s;
}
function number(label, value) {
  const input = el('input', 'num');
  input.type = 'number'; input.min = '0'; input.max = '1000000'; input.step = 'any';
  input.inputMode = 'decimal'; input.placeholder = label;
  input.setAttribute('aria-label',label + ' · sat/vB');
  if (value != null && isFinite(value)) input.value = value;
  return input;
}
const short = id => id.slice(0,6) + '…' + id.slice(-5);

export function explore({ scene, tools, pick, apply, openTx, say, star, second, masked, time, privacy }) {
  const root = el('div','explore'), head = el('div','xp-head'), compare = el('section','xp-compare');
  const list = el('ol','xp-list'), count = el('p','xp-count'), pages = el('div','pages');
  const selected = [], size = 10, pins = new Map();
  const empty = el('p','xp-empty',T`Sin coincidencias. Prueba otra muestra o limpia los filtros.`);
  compare.setAttribute('aria-label',T`Comparar`);
  compare.setAttribute('aria-live','polite');
  let scope = 'pool', sort = 'rate', offset = 0, rows, total, kind = pick || '';
  count.setAttribute('role','status');
  const pvNote = privacy && !masked ? el('p','xp-privacy',null,icon('shield',16),
    el('span','',T`Privacidad` + ' · ' + T`Al abrir una tx, el servidor recibe su ID. El análisis se hace en tu navegador.`)) : null;
  const label = e => masked ? T`Transacción` : short(e.id);
  function copy(e) {
    const {id, rate, fee, vsize, time, flags, where, vis, band, col} = e;
    return {id, rate, fee, vsize, time, flags, where, vis, band, col, unknown:e.unknown, stamp:where === 'block' ? scene.block.meta?.timestamp : null};
  }
  const sources = {
    pool:[...scene.pool.values()].filter(e=>e.vis && !e.dead && !e.ghost).map(copy),
    block:scene.block.ents.slice(1).map(copy),
  };
  const range = scene.band, lo = number(T`Desde`,range?.lo), hi = number(T`Hasta`,range?.hi);
  const panel = select(T`Muestra`,[['pool',T`Mempool`],['block',T`Bloque`]],scope,k=>{ scope=k; filter(); });
  const order = select(T`Orden`,[['rate',T`Tarifa`],['vsize',T`Tamaño`],['time',T`Espera`]],sort,k=>{ sort=k; filter(); });
  const kinds = select(T`Resaltar`,[['',T`Todas`],...KINDS.map(k=>[k.k,k.label])],kind,k=>{ kind=k; filter(); });
  const clear = action(T`Limpiar`, () => { lo.value = hi.value = kind = kinds.value = ''; filter(); });
  const applyRange = action(T`Aplicar`,filter,'xp-primary');
  const bounds = el('div','xp-bounds',null,lo,hi,applyRange,clear);
  bounds.onkeydown = ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); filter(); } };
  head.append(el('div','xp-select',null,panel,order,kinds), bounds, count);
  if (pvNote) head.append(pvNote);
  const status = e => e.where === 'block' ? T`Minada` : e.band ? T`Próxima` : T`En cola`;
  function badges(items) {
    scene.labelsOn = items.map((e,i)=>[e.id, i ? 'B' : 'A']);
    scene.dirty = true;
  }
  function paintComparison() {
    compare.hidden = !selected.length;
    compare.replaceChildren();
    badges(selected);
    for (const [i,e] of selected.entries()) {
      const key = i ? 'B' : 'A';
      const x = action('×',()=>{
        selected.splice(i,1); paintComparison(); updatePins();
        (compare.querySelector('button') || pins.get(e) || list.querySelector('button') || clear).focus();
      });
      x.setAttribute('aria-label',T`Quitar ${key}`);
      const cell = el('div','xp-cell',null,el('b','',key+' · '+label(e)),x,
        el('strong','num',e.unknown ? T`Dato no disponible` : fmtRate(e.rate)+' sat/vB'), el('span','num',e.unknown ? '—' : fmtSize(e.vsize)),
        el('span','num',e.fee != null ? nf.format(e.fee)+' sats' : '—'),el('span','',status(e)));
      cell.style.setProperty('--tile',e.col);
      compare.append(cell);
    }
    if (selected.length === 1) compare.append(el('p','',T`Elige B para comparar.`));
  }
  function choose(e) {
    const i = selected.findIndex(a=>a.id === e.id);
    if (i >= 0) selected.splice(i,1);
    else selected.splice(Math.min(1,selected.length),1,e);
    paintComparison();
    updatePins();
    // Al crecer la comparación, el botón elegido puede quedar bajo el borde de la lista.
    if (selected.length === 2) {
      if (pins.get(e)?.matches(':focus-visible')) {
        compare.tabIndex=-1;
        compare.focus({preventScroll:true});
      }
      compare.scrollIntoView({block:'nearest'});
    } else pins.get(e)?.scrollIntoView({block:'nearest'});
  }
  function updatePins() {
    for (const [e,pin] of pins) {
      const index = selected.findIndex(t=>t.id === e.id);
      const letter = index < 0 ? (selected.length ? 'B' : 'A') : (index ? 'B' : 'A');
      if (pin.textContent!==letter) {
        pin.textContent=letter;
        pin.setAttribute('aria-label',T`Comparar ${label(e)} · ${letter}`);
      }
      pin.setAttribute('aria-pressed',String(index>=0));
    }
  }
  function render() {
    empty.hidden=!!rows.length;
    pins.clear();
    const fragment=document.createDocumentFragment();
    for (const [i,e] of rows.slice(offset,offset+size).entries()) {
      function inspect(from, jump) {
        if (!scene.find(e.id,false)) { say(T`La transacción ya no está en la muestra.`); return; }
        const parent = root.parentElement, top = parent.scrollTop;
        tools.close(false);
        openTx(e.id, jump, () => {
          tools.open(); show(); badges(selected);
          parent.scrollTop = top;
          from.focus({ preventScroll:true });
        });
      }
      const btn = action('',()=>inspect(btn,false),'xp-open');
      const shield = pvNote && action('',()=>inspect(shield,true),'xp-shield');
      if (shield) {
        shield.append(icon('shield',17));
        shield.title = T`Ver el análisis de privacidad`;
        shield.setAttribute('aria-label',T`Privacidad de la transacción ${label(e)}`);
      }
      const tile = el('i');
      tile.style.setProperty('--tile', feeCss(e.rate));
      const age = e.time ? nf.format(Math.max(0,Math.floor(((e.stamp || time) - e.time)/60)))+' min' : '—';
      btn.append(tile, el('code','',label(e)), el('span','num',e.unknown ? '—' : sort==='time' ? age : fmtSize(e.vsize)),el('strong','num',e.unknown ? '—' : fmtRate(e.rate)+' sat/vB'));
      btn.onfocus = btn.onmouseenter = () => { scene.labelsOn = [[e.id, String(i+1)]]; scene.dirty = true; };
      btn.onblur = btn.onmouseleave = () => badges(selected);
      const pin = action('',()=>choose(e),'xp-pin');
      pins.set(e,pin);
      fragment.append(el('li','',null,btn,shield,pin));
    }
    updatePins();
    list.replaceChildren(fragment);
    pages.replaceChildren();
    if (rows.length > size) {
      const page = step => { offset += step; render(); list.querySelector('button')?.focus(); };
      const prev = action(T`Anterior`,()=>page(-size)), next = action(T`Siguiente`,()=>page(size));
      prev.disabled = !offset; next.disabled = offset+size >= rows.length;
      pages.append(prev,el('span','num',`${1+offset/size} / ${Math.ceil(rows.length/size)}`),next);
    }
  }
  function filter() {
    const low = +lo.value, high = hi.value ? +hi.value : Infinity;
    const badLo=!lo.checkValidity() || low >= high, badHi=!hi.checkValidity() || low >= high;
    lo.setAttribute('aria-invalid',String(badLo));
    hi.setAttribute('aria-invalid',String(badHi));
    if (badLo || badHi) { count.textContent = T`Revisa el intervalo de tarifas.`; return; }
    const band = low || isFinite(high) ? {lo:low,hi:high} : null;
    const k = kindOf(kind), sample = sources[scope];
    const test = k && (e=>k.test(e,e.stamp || time));
    ({rows, total} = ranked(sample,band,test,sort));
    offset = 0;
    const missing = k && sample.length && !sample.some(e=>k.group==='flag' ? e.flags!=null : e.time);
    count.textContent = missing ? T`Dato no disponible` : T`${nf.format(rows.length)} de ${nf.format(total)} · muestra de las ${fmtHM(new Date(time*1000),true)}`;
    apply(kind,band);
    render();
  }
  if (star) selected.push(copy(star));
  if (second && second.id!==star?.id) selected.push(copy(second));
  root.append(head,compare,empty,list,pages);
  paintComparison(); filter();
  function show() { tools.show(T`Explorar transacciones`,root,()=>{ scene.labelsOn=null; scene.dirty=true; }); }
  show();
}

export function feesView({ fees, block, proj, mem, scene, source, feesAt, feesSource, memAt, lastCheck, backup, openAdvisor, reference, pin, fixed, isAuto, demo }) {
  const box = el('div','fee-guide');
  const line = (label, rate, desc) => {
    const tile = el('i'); tile.style.setProperty('--tile', rate != null ? feeCss(rate) : 'var(--line2)');
    return el('div','fg-line',null,tile,el('b','',label),el('strong','num',rate == null ? '—':fmtRate(rate)+' sat/vB'),el('p','',desc));
  };
  box.append(line(T`Recomendada`,fees?.fastestFee,T`Orientación del servidor para el próximo bloque.`),
    line(T`Corte estimado`,proj[0]?.feeRange?.[0],T`Lo mínimo para entrar en el próximo bloque. Puede cambiar.`),
    line(T`Mediana minada`,block?.extras?.medianFee,T`Mitad por encima y mitad por debajo en el bloque ${block ? '#'+nf.format(block.height):'—'}.`),
    el('p','fg-note',T`Diez minutos es el promedio entre bloques. La espera real varía.`),
    action(T`¿Cuánto pago?`,openAdvisor,'xp-primary'));
  const input = number(T`Referencia`,reference);
  const save = action(T`Fijar`,()=>{ if (input.value && input.reportValidity()) pin(+input.value); });
  const reset = action(T`Quitar`,()=>{input.value=''; pin(null);});
  box.append(el('h3','',T`Referencia · sat/vB`),el('div','fg-ref',null,input,save,reset));
  if (isAuto) box.append(el('p','fg-note',T`El color se ajusta a la red. La marca conserva su valor.`),action(T`Escala fija`,fixed));
  const stamp = t=>t ? fmtHM(new Date(t),true) : '—';
  const row = (k,v)=>el('div','fg-status',null,el('span','',k),el('b','num',v));
  box.append(el('h3','',demo ? T`Simulada` : T`Última actualización`),
    row(T`Tarifas`,`${feesSource || '—'} · ${stamp(feesAt)}`),row(T`Mempool`,`${source} · ${stamp(memAt)}`));
  if (lastCheck != null) box.append(row(T`Siguiendo`,backup ? T`En espera del servidor principal` : stamp(lastCheck)));
  if (mem) box.append(el('p','fg-note', T`${nf.format(mem.count)} txs en el servidor (${fmtVsize(mem.vsize)}). El mosaico muestra una parte. La muestra del informe excluye la coinbase.`));
  return box;
}
