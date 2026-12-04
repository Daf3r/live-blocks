// Comparador de dos bloques, dentro del panel del informe: el que se mira (A) frente a otro (B).
// Abrirlo no pide nada: A y los bloques recientes ya están en memoria. Solo si B no está, y solo
// cuando tú lo pides (botón, flechas o escribir su altura), se hace UNA petición por sus cifras; su
// mosaico es otra descarga aparte y también se pide con un botón. Las diferencias van escritas,
// no solo coloreadas. Los textos del servidor entran por textContent.
import { nf, fix, fmtRate, fmtBTC, fmtVsize, subsidy } from './format.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, title, run) => { const b = el('button', cls, text); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.onclick = run; return b; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);
const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const H = h => '#' + nf.format(h);
// fecha corta: «4 dic, 8:03»; de otro año, solo el día («4 dic 2024»)
const dShort = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), dOld = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });
const when = ts => { const d = new Date(ts * 1000); return (d.getFullYear() === new Date().getFullYear() ? dShort : dOld).format(d); };

// Las cifras de un bloque que se comparan (null: el servidor no la da).
function facts(m) {
  const fees = num(m.extras?.totalFees) ?? num(m.fees), w = num(m.weight);
  const range = Array.isArray(m.extras?.feeRange) ? m.extras.feeRange.map(num).filter(v => v != null) : [];
  return { pool: clean(m.extras?.pool?.name, 32), t: num(m.timestamp), n: num(m.txs ?? m.tx_count), full: w != null ? Math.min(100, w / 4e4) : null, vb: w != null ? w / 4 : null,
    med: num(m.extras?.medianFee), lo: range.length > 1 ? range[0] : null, hi: range.length > 1 ? range[range.length - 1] : null, pay: fees != null ? subsidy(m.height) + fees : null };
}
// Las mismas seis filas, siempre en el mismo orden, para cada bloque y para sus diferencias.
const LABELS = ['Minado', 'Pool', 'Txs', 'Lleno', 'Fee mediana', 'Recompensa'];
const values = f => [
  [f.t != null ? when(f.t) : '—'], [f.pool || '—'], [f.n != null ? nf.format(f.n) : '—'],
  [f.full != null ? `${fix(f.full, f.full >= 99.95 ? 0 : 1)} %` : '—', f.vb != null ? fmtVsize(f.vb) : ''],
  [f.med != null ? `~${fmtRate(f.med)} sat/vB` : '—', f.lo != null ? `${fmtRate(f.lo)} – ${fmtRate(f.hi)}` : ''],
  [f.pay != null ? fmtBTC(f.pay) : '—']];
const span = s => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 172800 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${nf.format(Math.round(s / 86400))} días`);
const pct = (a, b) => (b > 0 ? ` (${a > b ? '+' : '−'}${fix(Math.abs(a / b - 1) * 100, Math.abs(a / b - 1) < 0.1 ? 1 : 0)} %)` : '');

// Lo que cambia en A respecto a B, en palabras: una entrada por fila, [texto, signo] (1 más, -1 menos,
// 0 ni lo uno ni lo otro). «—» si falta la cifra en alguno de los dos.
export function differences(a, b) {
  const A = facts(a), B = facts(b), no = ['—', 0];
  const cmp = (x, y, more, less, same, eps = 0) => (x == null || y == null ? no : Math.abs(x - y) <= eps ? [same, 0] : x > y ? [more, 1] : [less, -1]);
  const dn = Math.abs((A.n ?? 0) - (B.n ?? 0)), df = Math.abs((A.full ?? 0) - (B.full ?? 0)), dm = Math.abs((A.med ?? 0) - (B.med ?? 0)), dp = Math.abs((A.pay ?? 0) - (B.pay ?? 0));
  const r = A.med > 0 && B.med > 0 ? Math.max(A.med, B.med) / Math.min(A.med, B.med) : 0;                    // «×3» más cara, «÷3» más barata
  const times = r >= 1.5 ? ` (${A.med > B.med ? '×' : '÷'}${fix(r, r < 10 ? 1 : 0)})` : '';
  return [
    A.t == null || B.t == null ? no : [A.t === B.t ? 'a la vez' : `${span(Math.abs(A.t - B.t))} ${A.t > B.t ? 'después' : 'antes'}`, 0],
    !A.pool || !B.pool ? no : [A.pool === B.pool ? 'el mismo pool' : 'otro pool', 0],
    cmp(A.n, B.n, `${nf.format(dn)} más${pct(A.n, B.n)}`, `${nf.format(dn)} menos${pct(A.n, B.n)}`, 'las mismas'),
    cmp(A.full, B.full, `${fix(df, 1)} puntos más lleno`, `${fix(df, 1)} puntos menos lleno`, 'igual de lleno', 0.049),
    cmp(A.med, B.med, `${fmtRate(dm)} sat/vB más cara${times}`, `${fmtRate(dm)} sat/vB más barata${times}`, 'la misma', 0.0049),
    cmp(A.pay, B.pay, `${fmtBTC(dp)} más`, `${fmtBTC(dp)} menos`, 'la misma'),
  ];
}

// find(h): el bloque de esa altura si está en memoria. fetch(h): lo pide (una petición; canFetch: si
// se puede). mosaic(meta): descarga y maqueta su mosaico. draw(canvas, meta): lo pinta con la escala
// de color de la página. tip(): altura del último bloque. link(a, b): enlace para compartir.
// show(b, a): pasar a mirar B y comparar con A. onChange(): ha cambiado el bloque elegido.
export function createCompare({ find, fetch, canFetch, mosaic, draw, tip, link, copy, show, onChange }) {
  let h = null, state = 'ok', mos = null, seq = 0, redraw = () => {};
  const api = {
    get h() { return h; },
    // user: lo ha pedido la persona (se va a por él); si no, solo se ofrece el botón
    set(n, user) {
      h = n; mos = null; const my = ++seq;
      state = n == null || find(n) ? 'ok' : 'ask';
      if (state === 'ask' && user && canFetch) load(my);
      onChange?.();
    },
    render,
  };
  function load(my = seq) {
    state = 'load'; redraw();
    fetch(h).then(m => { if (my !== seq) return; state = m ? 'ok' : 'fail'; redraw(); });
  }

  function card(m, tag, head) {
    const cv = el('canvas', 'vs-cv'), box = el('div', 'vs-m', null, cv);
    cv.width = cv.height = 208; cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', m.thumb ? `Mosaico del bloque ${m.height}` : `Perfil de fees del bloque ${m.height}`);
    draw(cv, m);
    const dl = el('dl', '', null, ...values(facts(m)).map(([v, s], i) => el('div', 'r', null, el('dt', '', LABELS[i]), el('dd', '', v, s ? el('small', '', s) : ''))));
    return el('section', 'vs-c vs-' + tag.toLowerCase(), null, el('h3', '', null, el('span', 'vs-tag', tag), ...head), box, dl);
  }

  function render(title, body, a, back) {
    redraw = () => { if (h != null && body.isConnected) render(title, body, a, back); };
    const key = body.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    const top = tip(), b = find(h), ok = b && state !== 'load';
    title.replaceChildren('Comparar bloques');
    // elegir B: flechas y altura a mano, en la cabecera de su columna
    const valid = n => Number.isInteger(n) && n >= 0 && (top == null || n <= top) && n !== a.height;
    const go = n => { if (valid(n)) { api.set(n, true); redraw(); } };
    const inp = el('input', 'num');
    inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 10; inp.value = nf.format(h); inp.dataset.k = 'h'; inp.autocomplete = 'off'; inp.spellcheck = false;
    inp.setAttribute('aria-label', 'Altura del bloque con el que comparar');
    inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); inp.onchange(); } };
    inp.oninput = () => inp.classList.remove('bad');
    inp.onfocus = () => { if (!inp.classList.contains('bad')) inp.value = String(h); inp.select(); };
    inp.onblur = () => { if (!inp.classList.contains('bad')) inp.value = nf.format(h); };
    inp.onchange = () => { const t = inp.value.replace(/[\s.#]/g, ''), n = /^\d{1,8}$/.test(t) ? +t : NaN; if (n === h) return; if (valid(n)) go(n); else inp.classList.add('bad'); };
    const step = d => { let n = h + d; if (n === a.height) n += d; return n; };
    const prev = btn('vs-s', '‹', 'Un bloque más antiguo', () => go(step(-1))), next = btn('vs-s', '›', 'Un bloque más nuevo', () => go(step(1)));
    prev.dataset.k = 'p'; next.dataset.k = 'n'; prev.disabled = !valid(step(-1)); next.disabled = !valid(step(1));
    const pick = [el('span', 'vs-pick', null, prev, el('label', 'num', '#', inp), next)];

    let right, diff = null;
    const bk = btn('vs-l', '‹ Informe', null, back), foot = el('div', 'vs-f', null, bk); bk.dataset.k = 'b';
    if (ok) {
      right = card(b, 'B', pick);
      if (!b.thumb) {                                           // se ve el perfil de sus fees; el mosaico es otra descarga, a petición
        const more = btn('vs-get', mos === 'load' ? 'Descargando…' : mos === 'fail' ? 'Reintentar' : '↓ Mosaico', mos === 'fail' ? 'No se pudo descargar. Reintentar' : 'Descargar su mosaico (~1 MB)',
          () => { const my = seq; mos = 'load'; redraw(); mosaic(b).then(done => { if (my !== seq) return; mos = done ? null : 'fail'; redraw(); }); });
        more.dataset.k = 'm'; more.disabled = mos === 'load'; if (mos === 'load') more.classList.add('busy');
        right.querySelector('.vs-m').append(more);
      }
      const rows = differences(a, b);
      diff = el('section', 'vs-d', null, el('h3', '', null, H(a.height), el('span', '', ' frente a '), H(b.height)), el('div', 'vs-m', null, el('p', '', null, el('i', 'up', '▲'), ' más', el('i', '', ' · '), el('i', 'dn', '▼'), ' menos que ' + H(b.height))),
        el('ul', '', null, ...rows.map(([t, s], i) => el('li', s > 0 ? 'up' : s < 0 ? 'dn' : t === '—' ? 'na' : '', null, el('span', 'k', LABELS[i]), el('span', 'v', null, s ? el('i', '', s > 0 ? '▲' : '▼') : '', (s ? ' ' : '') + t)))));
      const sw = btn('vs-l', '⇄ Ver ' + H(b.height), `Ver el bloque ${b.height} y compararlo con el ${a.height}`, () => show(b, a)); sw.dataset.k = 'w';
      const url = link(a, b), cp = url && btn('vs-l', 'Copiar enlace', null, () => copy(url)); if (cp) { cp.dataset.k = 'c'; cp.title = 'Solo lleva las dos alturas'; }
      foot.append(sw, cp || '');
    } else {
      const load2 = state !== 'load' && canFetch && btn('vs-load', state === 'fail' ? 'Reintentar' : 'Cargar el bloque', null, () => load()); if (load2) load2.dataset.k = 'l';
      const msg = el('p', state === 'load' ? 'busy' : '', state === 'load' ? 'Pidiendo sus cifras…' : state === 'fail' ? 'No se pudo cargar ese bloque.' : !canFetch ? 'La demo no guarda bloques más antiguos.' : 'No está en memoria. Cargarlo es una sola petición al servidor.');
      msg.setAttribute('role', 'status');
      right = el('section', 'vs-c vs-b vs-none', null, el('h3', '', null, el('span', 'vs-tag', 'B'), ...pick), el('div', 'vs-w', null, msg, load2 || ''));
    }
    body.replaceChildren(el('div', 'vs-g', null, card(a, 'A', [el('b', 'num', H(a.height))]), right, diff || ''), foot);
    if (key) body.querySelector(`[data-k="${key}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }
  return api;
}
