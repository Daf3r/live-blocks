// «Modo aprender»: puntitos «?» junto a los rótulos clave. Al tocar o enfocar uno sale UNA frase
// (y un «Más» opcional con otra). Apagado no existe: ni puntos ni globo en el DOM. Cada punto va
// en el DOM justo detrás de su rótulo (así el tabulador y el lector de pantalla lo encuentran en
// su sitio), pero con posición fija: no ocupa hueco ni mueve nada, y se coloca midiendo el final
// del texto del rótulo. Sin red: todo son cadenas cortas.
import { LEARN, SPOTS } from './learn-text.js';
import { T, tr } from './i18n.js';

const GAP = 21;                                                  // el punto (≤16 px) y su aire
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// anchors: { clave: () => elemento del rótulo (o null) } · hidden(): ¿no toca enseñarlos ahora? ·
// before: el nodo ante el que se inserta la capa (orden de tabulación)
export function createLearn({ store, anchors, hidden, before, onChange }) {
  let on = false, pop = null, timer = 0, cur = null;
  const dots = new Map();

  // el final del texto del rótulo (su último trozo pintado), en coordenadas de la ventana
  function tail(node) {
    if (!node || !node.isConnected || node.closest('[hidden]') || getComputedStyle(node).visibility === 'hidden') return null;      // (un rótulo que cede su sitio, p. ej. al aviso de pausa)
    const r = document.createRange(); r.selectNodeContents(node);
    let rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0);
    if (!rects.length) { const b = node.getBoundingClientRect(); if (b.width > 0 && b.height > 0) rects = [b]; }   // p. ej. un lienzo
    if (!rects.length) return null;
    const last = rects.reduce((a, b) => (b.right > a.right && b.top < a.bottom ? b : a), rects[rects.length - 1]);
    if (last.right > innerWidth - GAP || last.bottom < 0 || last.top > innerHeight) return null;
    // en la cabecera, sin invadir la cifra de al lado
    let nx = node.closest('.st')?.nextElementSibling;
    while (nx && !nx.getClientRects().length) nx = nx.nextElementSibling;
    return nx && nx.getBoundingClientRect().top < last.bottom && last.right + GAP > nx.getBoundingClientRect().left ? null : last;
  }
  // un ancla puede dar varios sitios, por orden de preferencia: se usa el primero donde cabe
  const spot = k => { for (const n of [anchors[k]?.()].flat()) { const t = tail(n); if (t) return t; } return null; };
  function place() {
    if (!on) return;
    const off = !!hidden?.();
    if (off) close();
    for (const [k, d] of dots) {
      const name = T`¿Qué es «${tr(LEARN[k][0])}»?`;                // el nombre sigue al idioma, que puede cambiar sin recargar
      if (d.getAttribute('aria-label') !== name) { d.setAttribute('aria-label', name); if (cur === d) close(); }
      const t = off ? null : spot(k);
      d.hidden = !t;
      if (!t) { if (cur === d) close(); continue; }
      const x = Math.round(t.right + 3) + 'px', y = Math.round(t.top + t.height / 2 - d.offsetHeight / 2 || t.top) + 'px';
      if (d.style.left !== x) d.style.left = x;
      if (d.style.top !== y) d.style.top = y;
    }
    if (cur) aim();
  }
  // el globo, pegado a su punto y sin salirse de la ventana
  function aim() {
    const r = cur.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)), below = r.bottom + 8 + h <= innerHeight - 8;
    pop.style.left = Math.round(x) + 'px'; pop.style.top = Math.round(below ? r.bottom + 8 : r.top - 8 - h) + 'px';
  }
  function open(d) {
    if (cur === d) return;
    close();
    const [term, short, more] = LEARN[d.dataset.k].map(tr);
    const p2 = more ? el('p', 'lq-m', more) : null, btn = more ? el('button', 'lq-more', T`Más`) : null;
    // «Más»: con el puntero, su botón; con teclado, otra pulsación sobre el mismo «?»
    if (more) { p2.hidden = true; btn.type = 'button'; btn.tabIndex = -1; btn.onclick = () => { p2.hidden = false; btn.hidden = true; aim(); }; }
    pop.replaceChildren(el('b', '', term), el('p', '', short), ...(more ? [p2, btn] : []));
    pop.hidden = false; cur = d; d.setAttribute('aria-expanded', 'true');
    aim();
  }
  function close() {
    if (!cur) return;
    cur.setAttribute('aria-expanded', 'false'); cur = null;
    pop.hidden = true; pop.replaceChildren();
  }
  const onKey = ev => { if (ev.key === 'Escape' && cur) { ev.stopPropagation(); ev.preventDefault(); close(); } };
  const onDown = ev => { if (cur && !pop.contains(ev.target) && !ev.target.closest?.('.lq')) close(); };

  // La diana del punto es mayor que el punto (para el dedo). Si el toque cae en ese margen y debajo
  // hay un control de verdad, o está más cerca otro «?», manda el otro: el punto no roba toques.
  function yieldTo(d, ev) {
    if (!ev.detail || ev.clientX == null) return false;                   // teclado
    const r = d.getBoundingClientRect(), x = ev.clientX, y = ev.clientY;
    if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return false;
    const dist = n => { const q = n.getBoundingClientRect(); return Math.hypot(x - (q.left + q.width / 2), y - (q.top + q.height / 2)); };
    const under = document.elementsFromPoint(x, y).filter(n => n !== d);
    const dot = under.filter(n => n.classList?.contains('lq')).sort((a, b) => dist(a) - dist(b))[0];
    const other = dot && dist(dot) < dist(d) ? dot : under.find(n => n.matches?.('button:not(.lq),input,a[href],select,summary'));
    if (!other) return false;
    if (other.classList.contains('lq')) { if (cur === other) close(); else open(other); } else { other.focus?.({ preventScroll: true }); other.click(); }
    return true;
  }
  function build() {
    pop = el('div', 'lq-pop'); pop.id = 'lq-pop'; pop.setAttribute('role', 'status'); pop.hidden = true;
    for (const k of SPOTS) {
      const home = [anchors[k]?.()].flat()[0];
      if (!home?.isConnected) continue;
      const d = el('button', 'lq', '?'); d.type = 'button'; d.dataset.k = k; d.hidden = true;
      d.setAttribute('aria-label', T`¿Qué es «${tr(LEARN[k][0])}»?`); d.setAttribute('aria-expanded', 'false'); d.setAttribute('aria-controls', 'lq-pop');
      // un toque abre y otro cierra; si llegaste con teclado (ya está abierto), Enter enseña el «Más»
      d.onclick = ev => { if (yieldTo(d, ev)) return; const more = cur === d && pop.querySelector('.lq-more:not([hidden])'); if (more && d.matches(':focus-visible')) more.click(); else if (cur === d) close(); else open(d); };
      d.onfocus = () => { if (d.matches(':focus-visible')) open(d); };           // con teclado, al llegar
      d.onblur = ev => { if (cur === d && !pop.contains(ev.relatedTarget)) close(); };
      dots.set(k, d); home.after(d);
    }
    before.before(pop);                                          // el globo, aparte: va por encima de todo
    document.addEventListener('keydown', onKey, true); document.addEventListener('pointerdown', onDown, true);
    addEventListener('resize', place); addEventListener('scroll', place, true);
    timer = setInterval(place, 700);
  }
  function destroy() {
    clearInterval(timer); removeEventListener('resize', place); removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true);
    for (const d of dots.values()) d.remove();
    pop.remove(); pop = cur = null; dots.clear();
  }

  function set(v, save = true) {
    v = !!v;
    if (v === on) return;
    on = v;
    if (save) { if (on) store.set('lb.learn', '1'); else store.del('lb.learn'); }
    document.documentElement.classList.toggle('learn', on);
    if (on) { build(); place(); } else destroy();
    onChange?.(on);
  }

  // El glosario: todos los términos, cada uno con su frase (y la segunda, si la tiene)
  function glossary() {
    const box = el('div', 'gl-w'), dl = el('dl', 'gl'), q = el('input', 'gl-q'), none = el('p', 'tl-empty', T`Ningún término con ese nombre.`), rows = [];
    q.type = 'search'; q.placeholder = T`Filtrar términos…`; q.setAttribute('aria-label', T`Filtrar el glosario`); q.spellcheck = false; q.autocomplete = 'off';
    const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const [term, short, more] of Object.values(LEARN).map(l => l.map(tr))) {
      const dt = el('dt', '', term), dd = el('dd', '', short);
      if (more) dd.append(el('small', '', more));
      rows.push([plain(`${term} ${short} ${more || ''}`), dt, dd]); dl.append(dt, dd);
    }
    const head = el('div','gl-head'), count = el('span','num');
    count.setAttribute('role','status');
    count.setAttribute('aria-atomic','true');
    q.oninput = () => {
      const parts = plain(q.value.trim()).split(/\s+/);
      let n = 0;
      for (const [t, dt, dd] of rows) {
        const match = parts.every(s => t.includes(s));
        if (dt.hidden === match) dt.hidden = dd.hidden = !match;
        if (match) n++;
      }
      none.hidden = n > 0;
      count.textContent = T`Resultados · ${n}`;
      if (box.parentElement) box.parentElement.scrollTop = 0;
    };
    q.onkeydown = ev => {
      if (ev.key !== 'Escape' || !q.value || ev.isComposing) return;
      ev.preventDefault(); ev.stopPropagation();
      q.value = ''; q.oninput();
    };
    head.append(q, count);
    box.append(head, dl, none);
    q.oninput();
    return box;
  }

  return { get on() { return on; }, set, place, glossary, quiz, count: Object.keys(LEARN).length };
}

// La lección conserva su propia escena. El mempool puede cambiar sin mover las tres respuestas.
function quiz() {
  const box = el('div', 'lesson'), step = el('div', 'lesson-step'), title = el('h3', 'lesson-title');
  const hint = el('p', 'lesson-hint'), choices = el('div', 'lesson-choices'), feedback = el('p', 'lesson-feedback');
  const result = el('div', 'lesson-result'), reset = el('button', 'lesson-reset', T`Repetir la lección`);
  title.id = 'lesson-title'; title.tabIndex = -1;
  hint.id = 'lesson-hint'; feedback.id = 'lesson-feedback'; step.id = 'lesson-step';
  title.setAttribute('aria-describedby', 'lesson-step lesson-hint lesson-feedback');
  choices.setAttribute('role', 'group'); choices.setAttribute('aria-labelledby', title.id);
  choices.setAttribute('aria-describedby', 'lesson-step lesson-hint');
  result.append(el('b', '', 'A · 144 vB'), el('span', '', '36 vB'));
  result.setAttribute('aria-hidden', 'true');       // las dos cifras se leen también en la explicación
  box.append(step, title, hint, choices, result, feedback, reset);

  const txs = [['A', 144, 6], ['B', 400, 3], ['C', 225, 8]];
  let index = 0;
  const options = txs.map(([id, size, rate]) => {
    const b = el('button', 'lesson-tx'), sq = el('i', 'lesson-' + id);
    b.type = 'button'; sq.setAttribute('aria-hidden', 'true');
    b.append(sq, el('b', '', id), el('span', '', size + ' vB'), el('span', '', rate + ' sat/vB'));
    b.onclick = () => {
      const explain = [T`B ocupa más espacio, 400 vB. El área del cuadrado representa el tamaño virtual.`,
        T`C paga 8 sat/vB. Esa tarifa indica cuántos sats paga por cada byte virtual.`,
        T`Entra A. Ocupa 144 vB y deja 36 vB libres. C paga más por vB, pero ni C ni B caben en los 180 vB disponibles.`];
      const answer = ['B', 'C', 'A'][index];
      if (!answer) return;
      feedback.textContent = T`${id === answer ? T`¡Bien!` : T`Elegiste ${id}.`} ${explain[index]}`;
      index++; render(true);
    };
    choices.append(b); return b;
  });
  function render(focus) {
    const done = index === 3;
    step.textContent = T`${T`Demo`} · ${Math.min(3, index + 1)} / 3`;
    title.textContent = [T`Encuentra la de mayor tamaño`, T`¿Cuál paga más por vB?`, T`¿Cuál crees que entrará?`, T`Bloque simulado`][index];
    hint.textContent = index === 2 ? T`Quedan 180 vB en el bloque. El minero elige la tx que más paga por vB entre las que caben.` : '';
    hint.hidden = !hint.textContent;
    feedback.hidden = !index;
    result.hidden = reset.hidden = !done;
    for (const b of options) b.disabled = done;
    if (focus) title.focus();
  }
  reset.type = 'button';
  reset.onclick = () => { index = 0; feedback.textContent = ''; render(true); };
  render(false);
  return box;
}
