// Menú «Herramientas» y paleta (Ctrl+K): es el mismo panel. Arriba, lo de todos los días en seis
// fichas («Rápido»: en el teléfono, las del teléfono); debajo, dos pestañas (Acciones · Ver) y, a su
// lado, «Ajustes», que abre su pantalla. Al escribir en el filtro desaparecen fichas y pestañas y queda
// una sola lista con todo lo que coincide, ajustes incluidos. Todo lo que tiene atajo está también aquí
// como botón. Popover en escritorio, hoja inferior en móvil.
// Los grupos se piden cada vez que se abre (pueden cambiar: txs seguidas, modo de color…).
//
// Un grupo es { title, tab: 'acc' | 'ver' | 'aj', items } ('aj': solo sale al filtrar; vive en Ajustes).
// Un elemento es { label, note?, kbd?, run, keep?, quick?, deep?, kw? } (acción; quick: { icon, label, d, m }
// la sube a las fichas, en el puesto d en escritorio y m en el teléfono; deep: solo sale al filtrar, porque
// ya vive en otro panel; kw: otras palabras con las que el filtro la encuentra), { label, options: [{ label,
// on, run }] } (elección entre varias) o { label, note?, run, del, delLabel } (acción con «quitar»).
import { icon } from './icons.js';
import { T, N, tr } from './i18n.js';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// El gesto que cierra un panel (clic o toque fuera) no actúa sobre lo que hay debajo: se
// absorben este pointerdown y el clic que lo sigue.
const eat = ev => { ev.preventDefault(); ev.stopPropagation(); };
export function swallow(ev) {
  eat(ev);
  const done = () => { removeEventListener('click', eat, true); removeEventListener('pointerup', later, true); removeEventListener('pointercancel', done, true); };
  const later = () => setTimeout(done, 120);              // el clic llega justo después de soltar
  addEventListener('click', eat, true); addEventListener('pointerup', later, true); addEventListener('pointercancel', done, true);
}

const TABS = [['acc', N`Acciones`], ['ver', N`Ver`]];
const phone = matchMedia('(max-width:760px)');
const rank = it => (it.quick ? (phone.matches ? it.quick.m : it.quick.d) : 0) || 0;     // su puesto entre las fichas (0: no es ficha aquí)

// tab: { get(), set(v) } recuerda la última pestaña (solo su nombre)
// miss(texto) → un elemento que ofrecer cuando el filtro no encuentra nada (o null)
// settings() abre la pantalla de Ajustes (una subvista: llama a show)
// gate(fn): quien abre el menú desde su botón pasa por aquí (main.js espera a que esté cargado lo que el menú enseña)
export function createTools({ btn, groups, onOpen, tab, miss, settings, context, gate = fn => fn() }) {
  const root = $('tools'), body = $('tools-body'), filter = $('tools-q'), title = $('tools-t'), back = $('tools-back'), top = $('tools-top');
  let opener = null, sub = null, from = null, cur = TABS.some(t => t[0] === tab?.get()) ? tab.get() : 'acc';   // from: lo que abrió la subvista (para devolverle el foco)
  const search=el('div','tl-search'), clear=el('button','tl-clear','×');
  filter.before(search);
  clear.type='button';
  clear.hidden=true;
  search.append(icon('search',17),filter,clear);
  const count = el('span', 'tl-count');
  count.setAttribute('role', 'status'); count.setAttribute('aria-atomic', 'true');
  title.after(count);
  const up=el('button','x tl-up','↑');
  up.type='button'; up.id='tools-up'; up.hidden=true;
  $('tools-x').before(up);
  body.addEventListener('scroll',()=>{
    const hide=body.scrollTop<96;
    if(hide!==up.hidden) up.hidden=hide;
  },{passive:true});
  up.onclick=()=>{
    body.scrollTop=0;
    (sub ? back : root).focus({preventScroll:true});
  };
  const tiles = el('div', 'tl-tiles'), tabs = el('div', 'tl-tabs'), bar = el('div', 'tl-bar'), cfg = el('button', 'tl-tab tl-cfg');
  tiles.setAttribute('role', 'group');
  tabs.setAttribute('role', 'tablist');
  const tabBtn = new Map();
  for (const [k] of TABS) {
    const b = el('button', 'tl-tab'); b.type = 'button'; b.id = 'tl-tab-' + k; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'tools-body');
    b.onclick = () => setTab(k, true);
    tabBtn.set(k, b); tabs.append(b);
  }
  cfg.type = 'button'; cfg.dataset.id = '⚙'; cfg.hidden = !settings;
  cfg.onclick = () => { from = '⚙'; settings(); };
  bar.append(tabs, cfg);
  top.append(tiles, bar);
  const enter = cls => { body.classList.remove('sw', 'fwd', 'bck'); body.classList.add(cls); };
  body.addEventListener('animationend', ev => { if (ev.target === body) body.classList.remove('sw', 'fwd', 'bck'); });
  function setTab(k, focus) {
    const was = cur;
    cur = k; tab?.set(k);
    render(); body.scrollTop = 0;
    if (was !== k) enter('sw');
    if (focus) tabBtn.get(k).focus();
  }
  function tile(it) {
    const b = el('button', 'tl-t'); b.type = 'button';
    b.dataset.icon=it.quick.icon;
    b.append(icon(it.quick.icon), el('span', '', it.quick.label || it.label));
    if (it.kbd) { const k = el('kbd', '', it.kbd); k.setAttribute('aria-hidden', 'true'); b.append(k); }
    b.title = it.label + (it.note ? ` · ${it.note}` : '');
    if (it.quick.on != null) b.setAttribute('aria-pressed', String(it.quick.on));
    if (it.quick.on) b.classList.add('on');
    if (it.off) b.disabled = true;
    b.dataset.id = it.label;
    b.onclick = () => { if (!it.keep) close(); else from = it.label; it.run(); };
    return b;
  }

  function item(it, done) {
    if (it.options) {                                   // elección: botones con aria-pressed
      const row = el('div', 'tl-i tl-seg'), seg = el('span', 'sgc');
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', it.label);
      row.append(el('span', 'tl-l', it.label), seg);
      it.options.forEach((o, k) => {
        const b = el('button', '', o.label); b.type = 'button'; if (!o.act) b.setAttribute('aria-pressed', String(!!o.on));   // act: no elige nada, hace algo
        if (o.title) b.title = o.title;
        b.dataset.opt = `${it.label}/${k}`;
        // se queda abierto (se ve el cambio) y el foco sigue en la misma opción tras repintar
        b.onclick = () => {
          const again = () => { if (root.hidden || sub) return; render(); (body.querySelector(`[data-opt="${CSS.escape(b.dataset.opt)}"]`) || root).focus(); };
          const r = o.run(); again();
          if (r?.then) r.then(again, again);               // opciones que preguntan algo (p. ej. un permiso)
        };
        seg.append(b);
      });
      return row;
    }
    const b = el('button', 'tl-i'); b.type = 'button';
    if (it.off) b.disabled = true;
    if (it.dest) b.dataset.dest=it.dest;
    if (it.icon || it.quick) b.append(icon(it.icon || it.quick.icon, 18));
    b.append(el('span', 'tl-l', it.label));
    if (it.note) b.append(el('small', '', it.note));
    if (it.kbd) { const k = el('kbd', '', it.kbd); k.setAttribute('aria-hidden', 'true'); b.append(k); }
    if (it.keep) b.classList.add('sub');                // abre un panel aquí dentro: lleva su «›»
    b.dataset.id = it.label;
    b.onclick = () => { if (!it.keep) close(); else from = it.label; it.run(); if (it.keep) { render(); if (!root.contains(document.activeElement)) (body.querySelector('button') || root).focus(); } done?.(); };
    if (!it.del) return b;
    const row = el('div', 'tl-row'), x = el('button', 'tl-del', '×'); x.type = 'button';
    x.title = it.delLabel || T`Quitar`; x.setAttribute('aria-label', x.title);
    x.onclick = () => { it.del(); render(); (body.querySelector('button') || filter).focus(); };
    row.append(b, x);
    return row;
  }

  let contextual=false, catalog, index, visible;
  // Un índice por apertura. Solo la escritura reutiliza el catálogo.
  // Los cambios de estado, idioma, pestaña o subvista invalidan las filas.
  function render(typing=false) {
    if (sub) return;
    if (!typing || !catalog) {
      catalog=groups();
      index=new Map();
      visible=null;
      for (const g of catalog) for (const it of g.items) {
        const text=plain([g.title,it.label,it.note,it.kw,it.quick?.label,...(it.options||[]).map(o=>o.label)].join(' '));
        index.set(it,{text,row:null});
      }
      title.textContent=T`Herramientas`;
      filter.placeholder=T`Buscar herramientas y ajustes`;
      filter.setAttribute('aria-label',filter.placeholder);
      up.title=T`Volver arriba`;
      up.setAttribute('aria-label',up.title);
      clear.setAttribute('aria-label',T`Limpiar filtro`);
      cfg.replaceChildren(icon('settings', 16), T`Ajustes`);
      tiles.setAttribute('aria-label', T`Rápido`);
      tabs.setAttribute('aria-label', T`Secciones`);
      for (const [k, name] of TABS) tabBtn.get(k).textContent=tr(name);
    }
    clear.hidden=!filter.value;
    const q=plain(filter.value.trim()), out=[], all=catalog, matches=[];
    const words = q.split(/\s+/);
    let results = 0;
    const actions = contextual && !q ? context?.() || [] : [];
    const reserved = new Set(actions.map(it => it.label));
    const picks = all.flatMap(g => g.items).filter(rank).sort((a, b) => rank(a) - rank(b)).slice(0, 6);
    // sin filtro: fichas + la pestaña elegida (sin repetir lo que ya está en las fichas)
    top.hidden = !!q || contextual;
    if (!top.hidden) {
      const act = document.activeElement, ti = [...tiles.children].indexOf(act);
      tiles.replaceChildren(...picks.map(tile));
      if (ti >= 0) (tiles.children[ti] || root).focus();
      for (const [k, b] of tabBtn) { b.setAttribute('aria-selected', String(k === cur)); b.tabIndex = k === cur ? 0 : -1; }
      body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-labelledby', 'tl-tab-' + cur);
    } else { body.removeAttribute('role'); body.removeAttribute('aria-labelledby'); }
    if (actions.length) {
      const group = el('section','tl-g tl-context');
      group.append(...actions.map(it=>item(it)));
      out.push(group);
    }
    for (const g of all) {
      if (!q && (contextual ? g.tab === 'aj' : g.tab !== cur)) continue;
      const items = g.items.filter(it => {
        if (!q) return !it.deep && (contextual ? !reserved.has(it.quick?.label || it.label) : !picks.includes(it));
        const {text}=index.get(it);
        return words.every(word => text.includes(word));
      });
      results += items.length;
      if (!items.length && !(g.empty && !q)) continue;
      matches.push(...items);
      out.push({g,items});
    }
    // Conservar la lista si una tecla más deja los mismos resultados.
    if (q && results && visible?.length===results && matches.every((it,i)=>visible[i]===it)) return;
    visible=q ? matches : null;
    for (let i=0;i<out.length;i++) {
      const {g,items}=out[i];
      if (!g) continue;
      const sec=el('section','tl-g'), h=el('h3','',g.title);
      sec.append(h,...items.map(it=>index.get(it).row ||= item(it)));
      if (!items.length) sec.append(el('p','tl-empty',g.empty));
      out[i]=sec;
    }
    if (!out.length) {
      // nada coincide: si lo escrito parece un txid o una altura, se ofrece buscarlo en la cadena
      const alt = miss?.(filter.value);
      out.push(el('p', 'tl-empty', alt ? T`Ninguna herramienta se llama así.` : T`Nada con ese nombre. Prueba «tema», «avisos», «imagen»…`));
      if (alt) out.push(item(alt));
    }
    const text = q ? T`Resultados · ${results}` : '';
    if (count.textContent !== text) count.textContent = text;
    body.replaceChildren(...out);
  }

  function open({ palette = false } = {}) {
    if (!root.hidden) { if (palette) filter.focus(); return; }
    contextual = palette;
    onOpen?.();
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : btn;
    from = null;
    filter.value = '';
    home(false);
    body.scrollTop = 0;
    root.hidden = false; root.classList.remove('out'); root.classList.add('in');
    btn.setAttribute('aria-expanded', 'true');
    // con teclado (paleta) se empieza escribiendo; con ratón o dedo no se abre el teclado del móvil
    if (palette || matchMedia('(hover:hover) and (pointer:fine)').matches) filter.focus(); else root.focus();
  }
  function close(restore = true) {
    if (root.hidden) return;
    root.hidden = true; root.classList.remove('in');
    btn.setAttribute('aria-expanded', 'false');
    const s = sub; sub = null; s?.onClose?.();
    catalog=index=visible=null;
    up.hidden=true;
    filter.value=''; body.replaceChildren(); tiles.replaceChildren();
    root.classList.remove('see');
    if (restore && opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  // Subvista (p. ej. el asesor de fee): ocupa el panel, con «volver» a la lista.
  function show(name, node, onClose) {
    const previous = sub;
    sub = { onClose, scroll: previous?.scroll ?? body.scrollTop };
    if (body.firstChild !== node) previous?.onClose?.();
    count.textContent = '';
    root.classList.add('see');                           // en móvil, menos velo: la subvista señala cosas en la escena
    title.textContent = name; back.hidden = false; search.hidden=filter.hidden=true; top.hidden = true;
    body.removeAttribute('role'); body.removeAttribute('aria-labelledby');
    body.replaceChildren(node); body.scrollTop = 0;
    enter('fwd');
    const first=[...node.querySelectorAll('button,input,textarea,select')].find(n => n.offsetParent && !n.disabled);
    const wouldType=first?.matches('input:not([type=checkbox],[type=radio]),textarea') && matchMedia('(pointer:coarse)').matches;
    // En móvil el teclado se abre cuando la persona toca el campo.
    (wouldType || !first ? root : first).focus({preventScroll:true});
  }
  function home(focus = true) {
    const s = sub; sub = null; s?.onClose?.();
    root.classList.remove('see');
    back.hidden = true; search.hidden=filter.hidden=false;
    render();
    if (!focus) return;
    if (s) { enter('bck'); body.scrollTop = s.scroll; }
    const origin = from != null && [...root.querySelectorAll('.tl-t,button.tl-i,.tl-cfg')].find(b => b.dataset.id === from && !b.disabled && b.getClientRects().length);
    from = null;
    if (origin) origin.focus({preventScroll:true});
    else if (matchMedia('(hover:hover) and (pointer:fine)').matches) filter.focus();
    else { body.scrollTop = 0; root.focus(); }
  }

  btn.onclick = () => (root.hidden ? gate(() => open()) : close());
  // el foco nunca debería salir del panel, pero si sale, Esc lo cierra igual
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !root.hidden && !root.contains(ev.target)) { ev.preventDefault(); ev.stopPropagation(); if (sub) home(); else close(); } }, true);
  $('tools-x').onclick = () => close();
  back.onclick = () => home();
  function unfilter() {
    filter.value=''; render(); body.scrollTop=0;
    filter.focus({preventScroll:true});
  }
  clear.onclick=unfilter;
  filter.addEventListener('input', () => { render(!!filter.value); body.scrollTop=0; });
  root.addEventListener('keydown', ev => {
    if (ev.isComposing || ev.defaultPrevented) return;
    // Escribir no necesita medir todos los botones visibles en cada pulsación.
    if (!['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape','Enter'].includes(ev.key)) return;
    const focusable = ev.key==='Escape' || ev.key==='Enter' ? [] : [...root.querySelectorAll('input,textarea,button,select,summary,a[href],[tabindex]')]
      .filter(n => n.getClientRects().length && n.tabIndex >= 0 && !n.matches(':disabled') && !n.closest('[inert]'));
    const act = document.activeElement, i = focusable.indexOf(act);
    // fichas (rejilla de 3 columnas) y pestañas: también con ← → ; ↑ ↓ saltan de fila
    if (!sub && ev.key.startsWith('Arrow') && (act?.classList.contains('tl-t') || act?.classList.contains('tl-tab'))) {
      const T = [...tiles.children], k = T.indexOf(act), dx = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0, dy = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
      ev.preventDefault(); ev.stopPropagation();
      const cols = matchMedia('(max-height:550px)').matches ? 6 : 3;
      if (k >= 0) {
        if (dx) {
          for (let j=1; j<=T.length; j++) {
            const next = T[(k + dx*j + T.length) % T.length];
            if (!next.disabled) { next.focus(); break; }
          }
        }
        else if (T[k + dy * cols] && !T[k + dy * cols].disabled) T[k + dy * cols].focus();
        else (dy > 0 ? tabBtn.get(cur) : filter).focus();
      } else if (dx) {                                    // las pestañas y, tras ellas, «Ajustes»
        const B = [...tabBtn.values(), ...(cfg.hidden ? [] : [cfg])], to = B[(B.indexOf(act) + dx + B.length) % B.length];
        if (to === cfg) cfg.focus(); else setTab(TABS[B.indexOf(to)][0], true);
      }
      else if (dy < 0) (T.filter(t=>!t.disabled).at(-1) || filter).focus();
      else (body.querySelector('button') || filter).focus();
      return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation();
      if (sub) home();
      else if (filter.value) unfilter();
      else close();
    }
    else if (ev.key === 'Enter' && document.activeElement === filter) {
      ev.preventDefault();
      const first = body.querySelector('button:not(:disabled)'), seg = first?.closest('.sgc');
      // Si hay varias acciones (p. ej. grabar o descargar), Entrar primero
      // lleva el foco a la opción que coincide, sin ejecutar la de al lado.
      if (seg && !first.hasAttribute('aria-pressed')) {
        const q=plain(filter.value.trim());
        const choices=[...seg.querySelectorAll('button:enabled')];
        (choices.find(b=>plain(b.textContent).includes(q)) || first).focus();
      } else (seg?.querySelector('button[aria-pressed="false"]') || first)?.click();
    }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (act?.matches('select,textarea,input:not(#tools-q)')) return;   // las flechas cambian la cifra o mueven el cursor
      ev.preventDefault();
      if ((act === filter || act === clear) && filter.value.trim() && ev.key === 'ArrowDown') {
        (body.querySelector('button:not(:disabled)') || filter).focus(); return;
      }
      focusable[(i + (ev.key === 'ArrowDown' ? 1 : -1) + focusable.length) % focusable.length]?.focus();
    } else if (ev.key === 'Tab' && focusable.length) {             // el foco no se escapa del panel
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (ev.shiftKey && (document.activeElement === first || i < 0)) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });
  // Clic o toque fuera: cerrar, y nada más. Ese gesto no llega a lo que hay debajo (no abre una
  // tx del lienzo ni pulsa otro botón): se absorben el pointerdown y el clic que lo sigue.
  // El botón de la cabecera ya alterna por su cuenta.
  document.addEventListener('pointerdown', ev => {
    if (root.hidden || root.contains(ev.target) || btn.contains(ev.target)) return;
    swallow(ev); close(false);
  }, true);

  // Algo ha cambiado fuera (p. ej. el estado de una tx seguida): se repinta sin mover el foco.
  function refresh() {
    if (root.hidden || sub) return;
    const act = document.activeElement, inside = body.contains(act);
    render();
    if (inside) {
      const same = [...body.querySelectorAll('button:enabled')].find(b =>
        act.dataset.id ? b.dataset.id === act.dataset.id : act.dataset.opt && b.dataset.opt === act.dataset.opt);
      (same || filter).focus({ preventScroll: true });
    }
  }

  return { open, close, show, home, refresh, get isOpen() { return !root.hidden; } };
}
