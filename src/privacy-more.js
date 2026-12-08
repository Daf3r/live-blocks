// «Análisis completo» del panel «Privacidad» (vista de transacción). Se carga con import() solo cuando se
// abre: lo de siempre no pesa más. Todo local y sin red: la nota paso a paso, el percentil frente a
// una muestra real, qué parece la tx, el mapa de enlaces en el diagrama, la entropía de Boltzmann,
// «qué cambiaría si…», herramientas que ayudan y un informe que se copia o se descarga desde aquí.
// SEGURIDAD: solo textContent y atributos de texto; nada de innerHTML.
import { T, tr } from './i18n.js';
import { nf, numStr } from './format.js';
import { whatIf, weighText, doubtText } from './privacy.js';
import { confText } from './txtype.js';
import { SAMPLE, percentile } from './privacy-sample.js';
import { toolsFor, VERIFIED, staleMonths } from './privacy-tools.js';

const MAX_IO = 17;                    // como en tx.js: más allá, el diagrama agrupa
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
const pct = x => numStr(Math.round(x * 100)) + ' %';
const list = l => (l.length <= 1 ? l.join('') : T`${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);
const lang = () => (typeof document !== 'undefined' && document.documentElement.lang) || 'es';
const month = v => { const [y, m] = v.split('-').map(Number); return new Date(y, m - 1, 15).toLocaleDateString(lang(), { month: 'short', year: 'numeric' }); };

// --- mapa de enlaces: qué casilla del diagrama es de quién, según los hallazgos
//   own: del que paga (sus entradas y el cambio que se le atribuye) · pay: pago probable
//   mix: salidas iguales de un coinjoin (indistinguibles) · later: gastadas juntas después
export function linkGroups(tx, r) {
  const g = new Map();
  if (!tx || !r) return g;
  const set = (k, v) => { if (!g.has(k)) g.set(k, v); };
  const find = id => r.findings.find(f => f.id === id);
  if (r.coinjoin) for (const n of find('coinjoin')?.outs || []) set('out:' + n, 'mix');
  else {
    tx.vin.forEach((_, k) => set('in:' + k, 'own'));
    const own = [...(find('change')?.outs || []), ...(find('mixed')?.outs || []), ...(find('reuse')?.how === 'back' ? find('reuse').outs : [])];
    for (const n of own) set('out:' + n, 'own');
    const pay = tx.vout.map((o, n) => [o, n]).filter(([o]) => o.type !== 'op_return' && o.value > 0 && o.type !== 'anchor');
    if (own.length && pay.length === 2) for (const [, n] of pay) set('out:' + n, 'pay');
  }
  for (const n of find('cospend')?.outs || []) set('out:' + n, 'later');
  return g;
}
const GROUP = {
  own: ['●', () => T`Del que paga`], pay: ['■', () => T`Pago probable`], mix: ['▲', () => T`Iguales, sin dueño claro`], later: ['◆', () => T`Gastadas juntas después`],
};
export function paint(io, groups) {
  if (!io) return;
  io.classList.toggle('pv-map', !!groups);
  for (const t of io.querySelectorAll('.io-t[data-io]')) {
    const v = groups?.get(t.dataset.io);
    if (v) t.dataset.pv = v; else delete t.dataset.pv;
  }
}
function mapText(tx, groups) {
  const by = {};
  for (const [k, v] of groups) { const [side, n] = k.split(':'); (by[v] ||= { in: [], out: [] })[side].push(+n + 1); }
  return Object.keys(GROUP).filter(v => by[v]).map(v => {
    const parts = [by[v].in.length && (by[v].in.length === tx.vin.length && tx.vin.length > 1 ? T`todas las entradas` : (by[v].in.length === 1 ? T`entrada ${by[v].in[0]}` : T`entradas ${list(by[v].in)}`)),
      by[v].out.length && (by[v].out.length === 1 ? T`salida ${by[v].out[0]}` : T`salidas ${list(by[v].out)}`)].filter(Boolean);
    return `${GROUP[v][1]()}: ${list(parts)}.`;
  }).join(' ');
}

// --- informe en texto (Markdown sencillo): solo lo que el panel enseña
export function report({ tx, r, what, bz, when = new Date() }) {
  const L = [T`# Privacidad de la tx ${tx.txid || ''}`.trim(), '',
    T`Generado en este navegador el ${when.toLocaleString(lang())}. Indicios estadísticos, no pruebas; no se ha enviado nada a ningún sitio.`, '',
    T`- Nota: ${r.score}/100 (${r.label})`];
  const p = percentile(r.score);
  if (p != null) L.push(T`- Más privada que el ${p} % de ${nf.format(SAMPLE.n)} txs reales (bloques ${nf.format(SAMPLE.from)} a ${nf.format(SAMPLE.to)}, ${month(SAMPLE.date)}): referencia, no verdad.`);
  if (r.type) L.push(T`- Parece: ${r.type.label} (${confText(r.type.conf)})`);
  if (r.weighs?.length && r.fixed == null) L.push(T`- Por qué «${r.label}»: ${weighText(r)}`);
  for (const p of r.pros || []) L.push(T`- A favor: ${p}`);
  if (r.doubt) L.push(T`- Datos: ${doubtText(r.doubt)}`);
  if (r.findings.length) {
    L.push('', T`## Hallazgos`);
    for (const f of r.findings) L.push(`- ${f.text}` + (f.conf ? ` ${T`[${confText(f.conf)}]`}` : '') + (f.fp ? ` ${T`Falla: ${f.fp}`}` : '') + (f.src ? ` ${T`Fuente: ${f.src}.`}` : ''));
  }
  if (r.breakdown.length) { L.push('', T`## La nota, paso a paso`, T`- Se parte de 100.`); for (const b of r.breakdown) L.push(`- ${b.name}: −${b.cost}`); if (r.fixed != null) L.push(T`- Coinjoin: la nota se fija en ${r.fixed}.`); }
  if (what?.length) { L.push('', T`## Qué cambiaría si…`); for (const w of what) L.push(`- ${w.text}: ${w.from} → ${w.to}`); }
  if (bz?.ok) L.push('', T`## Entropía (Boltzmann)`, T`- ${nf.format(bz.n)} interpretaciones, ${numStr(+bz.entropy.toFixed(2))} bits, ${bz.det.length} enlaces seguros.`);
  if (r.tips.length) { L.push('', T`## Cómo mejorarlo`); for (const t of r.tips) L.push(`- ${t}`); }
  L.push('', T`Hecho con live-blocks (análisis local en el navegador).`);
  return L.join('\n');
}

const bar = p => { const i = h('i'); i.style.setProperty('--p', p + '%'); return h('div', { class: 'pv-bar', 'aria-hidden': 'true' }, i); };

// fill(nodo, { c, tx, r, spends, uses, io, list }): pinta los detalles dentro de `nodo`. `c` guarda el
// estado entre repintados (mapa encendido, entropía ya calculada, secciones abiertas). `list`: las
// casillas son una lista («Revisar mi tx»), no el diagrama de la vista de tx.
export function fill(node, { c, tx, r, spends, uses, io, list = false }) {
  const st = c.pvMoreSt || (c.pvMoreSt = {});
  const sec = (title, ...kids) => h('section', { class: 'pv-s' }, h('h4', { text: title }), ...kids);
  const out = [];

  // 1. la nota, paso a paso, y dónde cae frente a la muestra
  const p = percentile(r.score);
  out.push(sec(T`La nota, paso a paso`,
    r.fixed != null ? h('p', { text: T`Parece un coinjoin: la nota se fija en 90 (55 si además hay reutilización), sin restar el resto.` }) : null,
    r.breakdown.length && r.fixed == null ? h('ul', { class: 'pv-bd' }, h('li', {}, h('span', { text: T`Se parte de` }), h('b', { class: 'num', text: '100' })),
      r.breakdown.map(b => h('li', {}, h('span', { text: b.name }), h('b', { class: 'num', text: '−' + b.cost }))),
      h('li', { class: 'tot' }, h('span', { text: T`Nota (redondeada a 5, entre 5 y 95)` }), h('b', { class: 'num', text: String(r.score) })))
      : r.fixed == null ? h('p', { text: T`Nada resta: ${r.score} es el máximo (nunca 100, porque una tx sola no demuestra nada).` }) : null,
    p != null && h('div', { class: 'pv-pct' },
      h('p', { text: T`Más privada que el ${p} % de ${nf.format(SAMPLE.n)} txs reales (bloques ${nf.format(SAMPLE.from)} a ${nf.format(SAMPLE.to)}, ${month(SAMPLE.date)}).` }),
      bar(p),
      h('p', { class: 'pv-small', text: T`Es una referencia, no la verdad: la mitad de esa muestra reutiliza direcciones, así que «mejor que la media» no es mucho.` }))));

  // 2. qué parece esta tx
  if (r.type) out.push(sec(T`Qué parece esta tx`,
    h('p', {}, h('b', { text: r.type.label }), h('span', { class: 'pv-conf', text: ` · ${confText(r.type.conf)}` })),
    h('p', { text: r.type.means }),
    h('ul', { class: 'pv-evl' }, r.type.ev.map(e => h('li', { text: e })), r.type.traits.length ? h('li', { text: T`También: ${list(r.type.traits)}.` }) : null),
    h('p', { class: 'pv-small', text: T`Por la forma, nunca por quién la hizo: no se nombra a nadie y puede fallar.` })));

  // 3. mapa de enlaces en el diagrama
  const groups = linkGroups(tx, r);
  if (io && groups.size) {
    const btn = h('button', { type: 'button', class: 'pv-bb', 'aria-pressed': String(!!st.map), text: list ? T`Señalar en la lista` : T`Señalar en el diagrama` });
    const set = on => { st.map = on; btn.setAttribute('aria-pressed', String(on)); paint(io, on ? groups : null); };
    btn.addEventListener('click', () => set(!st.map));
    const used = new Set(groups.values());
    out.push(sec(T`Mapa de enlaces`, h('p', { text: T`Quién parece dueño de qué, según los hallazgos de arriba.` }), btn,
      h('ul', { class: 'pv-key' }, Object.keys(GROUP).filter(v => used.has(v)).map(v => h('li', {}, h('i', { class: 'pv-g-' + v, 'aria-hidden': 'true', text: GROUP[v][0] }), GROUP[v][1]()))),
      h('p', { class: 'pv-small', text: mapText(tx, groups) })));
    if (st.map) paint(io, groups);
  }

  // 4. entropía de Boltzmann (bajo demanda)
  const bzBox = h('div', { class: 'pv-bz' });
  const showBz = bz => {
    if (!bz.ok) return bzBox.replaceChildren(h('p', { text: bz.reason === 'big' ? T`Demasiado grande para calcularla aquí (${bz.ins} entradas y ${bz.outs} salidas): el recuento crece como 3 elevado a su suma.` : T`Faltan importes para calcularla.` }));
    const nIn = tx.vin.length, nOut = tx.vout.length, kids = [
      h('p', {}, h('b', { class: 'num', text: nf.format(bz.n) }), ` ${bz.n === 1 ? T`interpretación posible` : T`interpretaciones posibles`} · ${T`entropía ${numStr(+bz.entropy.toFixed(2))} bits`}${bz.n > 1 ? ' · ' + T`eficiencia ${pct(bz.eff)}` : ''}`),
      h('p', { text: bz.n === 1 ? T`Con estos importes solo hay una forma de leerla: cada salida sale de las entradas que se ven, sin duda.` : T`Hay ${nf.format(bz.n)} formas de repartir entradas y salidas que cuadran; la eficiencia compara con un coinjoin perfecto del mismo tamaño.` })];
    const det = bz.det.filter(([o]) => tx.vout[o]?.value > 0);
    if (bz.n > 1 && det.length) kids.push(h('p', { text: T`Enlaces seguros (en todas las interpretaciones): ${list(det.slice(0, 4).map(([o, i]) => T`entrada ${i + 1} → salida ${o + 1}`))}${det.length > 4 ? T` y ${det.length - 4} más` : ''}.` }));
    if (bz.n > 1 && nIn <= 8 && nOut <= 8) {
      const rows = tx.vout.map((o, k) => [o, k]).filter(([o]) => o.value > 0);
      const cap = T`Probabilidad de que cada salida (fila) se pague con cada entrada (columna)`;
      kids.push(h('div', { class: 'pv-mx-w' }, h('table', { class: 'pv-mx' },
        h('caption', { class: 'sr', text: cap }),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: '' }), tx.vin.map((_, i) => h('th', { scope: 'col', text: T`E${i + 1}` })))),
        h('tbody', {}, rows.map(([, k]) => h('tr', {}, h('th', { scope: 'row', text: T`S${k + 1}` }),
          bz.lpm[k].map(v => { const td = h('td', { class: v === 1 ? 'one' : v === 0 ? 'zero' : '', text: pct(v) }); td.style.setProperty('--a', String(v)); return td; })))))),
        h('p', { class: 'pv-small', 'aria-hidden': 'true', text: cap }));
    }
    if (bz.merged) kids.push(h('p', { class: 'pv-small', text: T`${bz.merged === 1 ? T`Una entrada comparte` : T`${bz.merged} entradas comparten`} dirección con otra: cuentan como una.` }));
    kids.push(h('p', { class: 'pv-small', text: T`Solo mira importes (método de LaurentMT, 2017): no ve huellas ni lo que pasa antes o después. En la muestra de referencia, el 96,8 % de las txs tiene una sola interpretación, así que no entra en la nota.` }));
    bzBox.replaceChildren(...kids);
  };
  const bzD = h('details', { class: 'tx-more pv-sub' }, h('summary', { text: T`Entropía (Boltzmann)` }), bzBox);
  const runBz = () => {
    if (st.bz) return showBz(st.bz);
    bzBox.replaceChildren(h('p', { role: 'status', text: T`Calculando…` }));
    import('./boltzmann.js').then(m => { st.bz = m.boltzmann(tx); if (bzD.isConnected || bzD.open) showBz(st.bz); })
      .catch(() => bzBox.replaceChildren(h('p', { text: T`No se ha podido cargar el cálculo.` })));
  };
  bzD.open = !!st.bzOpen;
  bzD.addEventListener('toggle', () => { st.bzOpen = bzD.open; if (bzD.open) runBz(); });
  if (bzD.open) runBz();
  out.push(bzD);

  // 5. qué cambiaría si…
  const wk = (spends ? 's' : '') + (uses ? 'u' + uses.size : '');                 // se rehace si llega «Mirar más allá»
  if (st.whatKey !== wk) { st.what = whatIf(tx, { spends, uses }); st.whatKey = wk; }
  const what = st.what;
  out.push(sec(T`Qué cambiaría si…`,
    what.length ? h('ul', { class: 'pv-wi' }, what.map(w => h('li', {}, h('span', { text: w.text }), h('b', { class: 'num', text: `${w.from} → ${w.to}` }))))
      : h('p', { text: T`Nada que quien paga pudiera hacer distinto mejoraría la nota de esta tx.` }),
    what.length ? h('p', { class: 'pv-small', text: T`El mismo análisis sobre una copia cambiada de la tx: compara, pero no comprueba que esa otra tx fuera posible.` }) : null));

  // 6. herramientas que ayudan
  const ids = r.findings.map(f => f.id).concat(r.findings.some(f => f.id === 'join' || f.id === 'change') ? ['cj'] : [], ['node']);
  const tools = toolsFor(ids);
  if (tools.length) {
    const old = staleMonths() > 12;
    out.push(sec(T`Herramientas que ayudan`,
      h('ul', { class: 'pv-tools' }, tools.map(t => h('li', {}, h('b', { text: t.name }), h('span', { class: 'pv-site', text: ` · ${t.site}` }), h('br'), h('span', { text: t.what })))),
      h('p', { class: 'pv-small', text: T`Comprobado en ${month(VERIFIED)}${old ? T` (hace más de un año: puede haber cambiado)` : ''}. Sin enlaces ni patrocinio, en ningún orden. Información general, no asesoramiento legal ni financiero: en algunos países o servicios el coinjoin tiene consecuencias.` })));
  }

  // 7. informe: se copia o se descarga desde aquí, sin subir nada
  const say = h('span', { class: 'pv-say', role: 'status' });
  const text = () => report({ tx, r, what, bz: st.bz });
  const copy = async () => { try { await navigator.clipboard.writeText(text()); say.textContent = T`Análisis copiado ✓`; } catch { say.textContent = T`No se pudo copiar: descárgalo.`; } };
  const save = () => {
    const url = URL.createObjectURL(new Blob([text()], { type: 'text/markdown;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = `privacidad-${(tx.txid || 'tx').slice(0, 12)}.md`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say.textContent = T`Análisis descargado ✓`;
  };
  out.push(sec(T`Exportar análisis`, h('p', { class: 'pv-small', text: T`Lo que ves aquí, en texto, con la fecha y la hora de este aparato. Se queda en tu equipo.` }),
    h('div', { class: 'pv-ba' }, h('button', { type: 'button', class: 'pv-bb', text: T`Copiar informe`, onclick: copy }), h('button', { type: 'button', class: 'pv-bb', text: T`Descargar (.md)`, onclick: save }), say)));

  node.replaceChildren(...out);
}

