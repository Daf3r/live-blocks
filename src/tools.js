// Menú «Herramientas» y paleta (Ctrl+K): es el mismo panel, con un filtro arriba. Todo lo que
// tiene atajo está también aquí como botón. Popover en escritorio, hoja inferior en móvil.
// Los grupos se piden cada vez que se abre (pueden cambiar: txs seguidas, modo de color…).
//
// Un elemento es { label, note?, kbd?, run, keep? } (acción), { label, options: [{ label, on, run }] }
// (elección entre varias) o { label, note?, run, del, delLabel } (acción con «quitar»).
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

export function createTools({ btn, groups, onOpen }) {
  const root = $('tools'), body = $('tools-body'), filter = $('tools-q'), title = $('tools-t'), back = $('tools-back');
  let opener = null, sub = null;

  function item(it, done) {
    if (it.options) {                                   // elección: botones con aria-pressed
      const row = el('div', 'tl-i tl-seg'), seg = el('span', 'sgc');
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', it.label);
      row.append(el('span', 'tl-l', it.label), seg);
      it.options.forEach((o, k) => {
        const b = el('button', '', o.label); b.type = 'button'; b.setAttribute('aria-pressed', String(!!o.on));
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
    b.append(el('span', 'tl-l', it.label));
    if (it.note) b.append(el('small', '', it.note));
    if (it.kbd) { const k = el('kbd', '', it.kbd); k.setAttribute('aria-hidden', 'true'); b.append(k); }
    b.onclick = () => { if (!it.keep) close(); it.run(); if (it.keep) { render(); if (!root.contains(document.activeElement)) (body.querySelector('button') || root).focus(); } done?.(); };
    if (!it.del) return b;
    const row = el('div', 'tl-row'), x = el('button', 'tl-del', '×'); x.type = 'button';
    x.title = it.delLabel || 'Quitar'; x.setAttribute('aria-label', x.title);
    x.onclick = () => { it.del(); render(); (body.querySelector('button') || filter).focus(); };
    row.append(b, x);
    return row;
  }

  function render() {
    if (sub) return;
    const q = plain(filter.value.trim()), out = [];
    for (const g of groups()) {
      const items = g.items.filter(it => !q || plain(`${g.title} ${it.label} ${it.note || ''} ${(it.options || []).map(o => o.label).join(' ')}`).includes(q));
      if (!items.length && !(g.empty && !q)) continue;
      const sec = el('section', 'tl-g'), h = el('h3', '', g.title);
      sec.append(h, ...items.map(it => item(it)));
      if (!items.length) sec.append(el('p', 'tl-empty', g.empty));
      out.push(sec);
    }
    if (!out.length) out.push(el('p', 'tl-empty', 'Nada con ese nombre.'));
    body.replaceChildren(...out);
  }

  function open({ palette = false } = {}) {
    if (!root.hidden) { if (palette) filter.focus(); return; }
    onOpen?.();
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : btn;
    home(false);
    filter.value = '';
    render();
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
    root.classList.remove('see');
    if (restore && opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  // Subvista (p. ej. el asesor de fee): ocupa el panel, con «volver» a la lista.
  function show(name, node, onClose) {
    sub = { onClose };
    root.classList.add('see');                           // en móvil, menos velo: la subvista señala cosas en la escena
    title.textContent = name; back.hidden = false; filter.hidden = true;
    body.replaceChildren(node);
    ([...node.querySelectorAll('button,input')].find(n => n.offsetParent && !n.disabled) || root).focus();
  }
  function home(focus = true) {
    const s = sub; sub = null; s?.onClose?.();
    root.classList.remove('see');
    title.textContent = 'Herramientas'; back.hidden = true; filter.hidden = false;
    render();
    if (focus) filter.focus();
  }

  btn.onclick = () => (root.hidden ? open() : close());
  // el foco nunca debería salir del panel, pero si sale, Esc lo cierra igual
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !root.hidden && !root.contains(ev.target)) { ev.preventDefault(); ev.stopPropagation(); if (sub) home(); else close(); } }, true);
  $('tools-x').onclick = () => close();
  back.onclick = () => home();
  filter.addEventListener('input', render);
  root.addEventListener('keydown', ev => {
    const focusable = [...root.querySelectorAll('input:not([hidden]),button:not([hidden]),select')].filter(n => n.offsetParent);
    const i = focusable.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (sub) home(); else close(); }
    else if (ev.key === 'Enter' && document.activeElement === filter) {
      // Enter en el filtro pulsa lo primero que queda; si es una elección (Sí/No…), la opción que no está puesta
      ev.preventDefault();
      const first = body.querySelector('button'), seg = first?.closest('.sgc');
      (seg ? seg.querySelector('button[aria-pressed="false"]') || first : first)?.click();
    }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (document.activeElement?.type === 'number') return;       // las flechas cambian la cifra
      ev.preventDefault();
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
    const i = [...body.querySelectorAll('button')].indexOf(document.activeElement);
    render();
    if (i >= 0) ([...body.querySelectorAll('button')][i] || root).focus();
  }

  return { open, close, show, home, refresh, get isOpen() { return !root.hidden; } };
}
