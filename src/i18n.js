// Idioma de la interfaz: español (la fuente, escrita en el propio código), inglés, portugués o francés.
//   T`Lleva ${n} bloques esperando`   → en español, la frase tal cual; en otro idioma, la plantilla del
//                                        diccionario para «Lleva {} bloques esperando» con sus huecos.
//   tr('Cerrar')                      → lo mismo para una cadena suelta (tablas, HTML estático).
// Cada diccionario (i18n-en.js, i18n-pt.js, i18n-fr.js) solo se descarga si hace falta, y solo el del
// idioma activo: en español esto no pesa ni pide nada. Las cadenas nunca llevan HTML: todo acaba en
// textContent o en un atributo.
// Idioma: ?lang=es|en|pt|fr (sin guardar) → lb.lang (lo elegido a mano) → el del navegador («es…» →
// español, «pt…» → portugués, «fr…» → francés; cualquier otro → inglés). Fuera del navegador (tests), siempre español.
// Añadir un idioma: su código en LANGS, src/i18n-<código>.js con las mismas claves que i18n-en.js y su
// nombre en el selector (main.js); tests/i18n.test.mjs vigila que no falte ni sobre nada.
export const LANGS = ['es', 'en', 'pt', 'fr'];
const KEY = 'lb.lang';
const dom = typeof document !== 'undefined';
export const autoLang = () => {
  if (!dom) return 'es';
  const l = /^([a-z]{2})\b/i.exec(navigator.language || 'es')?.[1].toLowerCase();
  return LANGS.includes(l) ? l : 'en';
};
function wanted() {
  if (!dom) return 'es';
  try { const q = new URLSearchParams(location.search).get('lang'); if (LANGS.includes(q)) return q; } catch { /* sin URL */ }
  try { const v = localStorage.getItem(KEY); if (LANGS.includes(v)) return v; } catch { /* sin almacenamiento */ }
  return autoLang();
}

let lang = 'es', dict = null;                         // dict: Map «plantilla en español» → plantilla en el idioma activo; null = español
const loaded = {}, subs = new Set(), keys = new WeakMap();
// Un import con el nombre escrito entero por idioma (y no `./i18n-${l}.js`): así se ve qué archivos
// puede pedir la página y nunca se pide otro.
const DICTS = { en: () => import('./i18n-en.js'), pt: () => import('./i18n-pt.js'), fr: () => import('./i18n-fr.js') };
async function load(l) {
  if (l === 'es') return null;
  return loaded[l] ||= new Map(Object.entries((await DICTS[l]()).default));
}

export const getLang = () => lang;
export const onLang = fn => { subs.add(fn); };        // se llama al cambiar de idioma, en el orden en que se apuntaron
function render(strings, vals) {
  if (dict) {
    let k = keys.get(strings);
    if (k === undefined) keys.set(strings, k = strings.join('{}'));
    const tpl = dict.get(k);
    if (tpl !== undefined) return vals.length ? tpl.replace(/\{(\d+)\}/g, (m, i) => (i < vals.length ? String(vals[i]) : m)) : tpl;
  }
  let s = strings[0];
  for (let i = 0; i < vals.length; i++) s += String(vals[i]) + strings[i + 1];
  return s;
}
// Lo pintado se recuerda (texto → plantilla y valores) para poder repintarlo en el otro idioma sin
// recargar: las frases fijas, todas; las que llevan cifras, las últimas (las viejas ya no están en pantalla).
const fixed = new Map(), recent = new Map(), RECENT = 3000;
function remember(out, strings, vals) {
  if (!vals.length) { if (!fixed.has(out)) fixed.set(out, [strings, vals]); return; }
  recent.delete(out); recent.set(out, [strings, vals]);
  if (recent.size > RECENT) recent.delete(recent.keys().next().value);
}
// Plantilla etiquetada. En español no busca nada: concatena, como haría la plantilla sin etiqueta.
export function T(strings, ...vals) {
  const out = render(strings, vals);
  if (dom) remember(out, strings, vals);
  return out;
}
// Una cadena suelta (de una tabla o del HTML): tr('Cerrar'). N`Cerrar` solo la marca para el
// diccionario y la deja en español: es para las tablas que se crean una vez, al cargar el módulo,
// y se traducen con tr() en el momento de pintarlas.
const one = new Map();
export function tr(s) {
  if (typeof s !== 'string' || !s) return s;
  let a = one.get(s); if (!a) one.set(s, a = [s]);
  const out = (dict && dict.get(s)) ?? s;
  if (dom) remember(out, a, []);
  return out;
}
export const N = strings => strings[0];

// HTML estático: dentro de cada [data-i18n] se traducen los nodos de texto y los atributos visibles.
// data-i18n-c="contexto" en un elemento distingue su texto de otro igual con otro sentido (clave «texto|contexto»).
// Se recuerda el original en español de cada uno, y solo se vuelve a tocar lo que sigue como se dejó
// (lo que el código ha cambiado después es cosa suya).
// El original se apunta una sola vez, al cargar (first), con el HTML aún intacto y en español, sea cual
// sea el idioma. Lo que el código añade después ya está en el idioma de entonces: si aquí se tomara por
// español, al cambiar de idioma se quedaría como estaba; eso lo repinta repaint().
const ATTRS = ['title', 'aria-label', 'placeholder', 'aria-valuetext', 'alt'];
const srcText = new WeakMap(), srcAttr = new WeakMap();
function applyDom(first = false) {
  if (!dom) return;
  for (const root of document.querySelectorAll('[data-i18n]')) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = root; n; n = w.nextNode()) {
      if (n.nodeType === 3) {
        let o = srcText.get(n);
        if (!o) {
          if (!first) continue;
          const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.data); if (!m[2] || !/\p{L}/u.test(m[2])) continue;
          const c = n.parentElement.dataset.i18nC; srcText.set(n, o = { a: m[1], es: m[2], z: m[3], now: n.data, key: c ? m[2] + '|' + c : m[2] });
        }
        if (n.data !== o.now) continue;
        o.now = o.a + ((dict && dict.get(o.key)) ?? o.es) + o.z;
        if (n.data !== o.now) n.data = o.now;
      } else {
        let o = srcAttr.get(n);
        if (!o && !first) continue;
        for (const a of ATTRS) {
          if (!n.hasAttribute(a)) continue;
          const cur = n.getAttribute(a);
          if (!o?.[a]) { if (!first) continue; if (!o) srcAttr.set(n, o = {}); o[a] = { es: cur, now: cur }; }
          const e = o[a];
          if (cur !== e.now) continue;
          e.now = tr(e.es);
          if (cur !== e.now) n.setAttribute(a, e.now);
        }
      }
    }
  }
}

// Lo que ya está pintado desde el código: cada texto o atributo que coincide con algo que salió de
// T o tr se vuelve a componer en el idioma nuevo. Lo que se compone a trozos lo repinta su módulo (onLang).
function repaint() {
  const again = s => { const r = fixed.get(s) || recent.get(s); return r ? T(r[0], ...r[1].map(v => (typeof v === 'string' && again(v)) || v)) : null; };
  const w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) {
      if (srcText.has(n) || n.data.length < 2) continue;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.data), r = m[2] && again(m[2]);
      if (r != null && r !== m[2]) n.data = m[1] + r + m[3];
    } else {
      const o = srcAttr.get(n);
      for (const a of ATTRS) {
        if (!n.hasAttribute(a) || (o && o[a] && n.getAttribute(a) === o[a].now)) continue;
        const cur = n.getAttribute(a), r = again(cur);
        if (r != null && r !== cur) n.setAttribute(a, r);
      }
    }
  }
}

// Cambia de idioma sin recargar: carga el diccionario si hace falta, traduce el HTML estático y avisa
// a quien pinta (onLang). Devuelve el idioma que queda (si el diccionario no carga, el que había).
export async function setLang(l) {
  if (!LANGS.includes(l) || l === lang) return lang;
  let d;
  try { d = await load(l); } catch { return lang; }
  lang = l; dict = d;
  if (dom) { document.documentElement.lang = l; applyDom(); repaint(); }
  for (const fn of subs) { try { fn(l); } catch (e) { console.error(e); } }
  return lang;
}

// Al cargar: el diccionario llega antes de que nadie pinte (los módulos que importan este esperan).
// En español applyDom solo apunta los originales (no cambia nada), para un cambio de idioma posterior.
{
  const l = wanted();
  if (l !== 'es') { try { dict = await load(l); lang = l; } catch { /* sin diccionario: español */ } }
  if (dom) { if (lang !== 'es') document.documentElement.lang = lang; applyDom(true); }
}
