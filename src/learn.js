// «Modo aprender»: puntitos «?» junto a los rótulos clave. Al tocar o enfocar uno sale UNA frase
// (y un «Más» opcional con otra). Apagado no existe: ni capa, ni puntos, ni globo en el DOM. Los
// puntos viven en una capa aparte y se colocan midiendo el final del texto de su rótulo, así no
// mueven nada de sitio ni dependen de cómo se repinte cada cifra. Sin red: todo son cadenas cortas.
import { LEARN, SPOTS } from './learn-text.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// anchors: { clave: () => elemento del rótulo (o null) } · hidden(): ¿no toca enseñarlos ahora? ·
// before: el nodo ante el que se inserta la capa (orden de tabulación)
export function createLearn({ store, anchors, hidden, before, onChange }) {
  let on = false, layer = null, pop = null, timer = 0, cur = null;
  const dots = new Map();

  // el final del texto del rótulo (su último trozo pintado), en coordenadas de la ventana
  function tail(node) {
    if (!node || !node.isConnected || node.closest('[hidden]')) return null;
    const r = document.createRange(); r.selectNodeContents(node);
    let rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0);
    if (!rects.length) { const b = node.getBoundingClientRect(); if (b.width > 0 && b.height > 0) rects = [b]; }   // p. ej. un lienzo
    if (!rects.length) return null;
    const last = rects.reduce((a, b) => (b.right > a.right && b.top < a.bottom ? b : a), rects[rects.length - 1]);
    if (last.right > innerWidth - 17 || last.bottom < 0 || last.top > innerHeight) return null;
    // en la cabecera, sin invadir la cifra de al lado
    let nx = node.closest('.st')?.nextElementSibling;
    while (nx && !nx.getClientRects().length) nx = nx.nextElementSibling;
    return nx && nx.getBoundingClientRect().top < last.bottom && last.right + 17 > nx.getBoundingClientRect().left ? null : last;
  }
  // un ancla puede dar varios sitios, por orden de preferencia: se usa el primero donde cabe
  const spot = k => { for (const n of [anchors[k]?.()].flat()) { const t = tail(n); if (t) return t; } return null; };
  function place() {
    if (!on) return;
    const off = !!hidden?.();
    layer.hidden = off;
    if (off) { close(); return; }
    for (const [k, d] of dots) {
      const t = spot(k);
      d.hidden = !t;
      if (!t) { if (cur === d) close(); continue; }
      const x = Math.round(t.right + 3) + 'px', y = Math.round(t.top + t.height / 2 - 6.5) + 'px';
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
    const [term, short, more] = LEARN[d.dataset.k];
    const p2 = more ? el('p', 'lq-m', more) : null, btn = more ? el('button', 'lq-more', 'Más') : null;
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
  const onDown = ev => { if (cur && !pop.contains(ev.target) && !layer.contains(ev.target)) close(); };

  function build() {
    layer = el('div', 'lq-l'); layer.setAttribute('role', 'group'); layer.setAttribute('aria-label', 'Modo aprender: explicaciones');
    pop = el('div', 'lq-pop'); pop.id = 'lq-pop'; pop.setAttribute('role', 'status'); pop.hidden = true;
    for (const k of SPOTS) {
      if (!anchors[k]) continue;
      const d = el('button', 'lq', '?'); d.type = 'button'; d.dataset.k = k; d.hidden = true;
      d.setAttribute('aria-label', `¿Qué es «${LEARN[k][0]}»?`); d.setAttribute('aria-expanded', 'false'); d.setAttribute('aria-controls', 'lq-pop');
      // un toque abre y otro cierra; si llegaste con teclado (ya está abierto), Enter enseña el «Más»
      d.onclick = () => { const more = cur === d && pop.querySelector('.lq-more:not([hidden])'); if (more && d.matches(':focus-visible')) more.click(); else if (cur === d) close(); else open(d); };
      d.onfocus = () => { if (d.matches(':focus-visible')) open(d); };           // con teclado, al llegar
      d.onblur = ev => { if (cur === d && !pop.contains(ev.relatedTarget)) close(); };
      dots.set(k, d); layer.append(d);
    }
    before.before(layer, pop);                                   // el globo, fuera de la capa: va por encima de todo
    document.addEventListener('keydown', onKey, true); document.addEventListener('pointerdown', onDown, true);
    addEventListener('resize', place); addEventListener('scroll', place, true);
    timer = setInterval(place, 700);
  }
  function destroy() {
    clearInterval(timer); removeEventListener('resize', place); removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true);
    layer.remove(); pop.remove(); layer = pop = cur = null; dots.clear();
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
    const dl = el('dl', 'gl');
    for (const [term, short, more] of Object.values(LEARN)) {
      const dd = el('dd', '', short);
      if (more) dd.append(el('small', '', more));
      dl.append(el('dt', '', term), dd);
    }
    return dl;
  }

  return { get on() { return on; }, set, place, glossary };
}
