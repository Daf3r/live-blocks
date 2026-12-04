// Ventana flotante (Document Picture-in-Picture): altura, fee y reloj del último bloque, siempre
// encima de lo demás. Solo donde el navegador la ofrece (hoy, Chromium de escritorio): en el resto
// ni se nombra. No pide nada a la red: enseña las cifras que la página ya tiene, con las reglas del
// mismo style.css, y todo se escribe con textContent.
export function createPip({ data, onChange }) {
  const api = window.documentPictureInPicture;
  let win = null, n = null, lastH = null;

  function sync() {
    if (!win) return;
    const d = data();
    win.document.documentElement.className = document.documentElement.className;      // tema claro/oscuro
    const set = (el, txt) => { if (el.textContent !== txt) el.textContent = txt; };
    set(n.h, d.height); set(n.ago, d.ago ? '⏱ ' + d.ago : ''); set(n.fee, d.fee); set(n.press, d.press);
    n.chip.style.background = d.chip || '';
    n.press.className = 'pip-p l' + (d.lvl || 0);
    if (d.h && lastH && d.h !== lastH) {                                                // bloque nuevo: un fogonazo
      const b = win.document.body; b.classList.remove('boom'); void b.offsetWidth; b.classList.add('boom');
    }
    if (d.h) lastH = d.h;
  }

  async function toggle() {
    if (win) { win.close(); return; }
    let w;
    try { w = await api.requestWindow({ width: 300, height: 150 }); } catch { return; }   // sin gesto o denegada: no pasa nada
    const D = w.document, mk = (tag, cls, ...kids) => { const e = D.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
    D.documentElement.lang = document.documentElement.lang; D.title = 'live-blocks';
    // Los estilos: las reglas del style.css ya cargado, copiadas a una hoja construida (CSSOM: ni
    // red ni <style> en línea, que la CSP no dejaría). Si el navegador no puede, un <link> al mismo archivo.
    try {
      const sheet = new w.CSSStyleSheet();
      sheet.replaceSync([...document.querySelector('link[rel="stylesheet"]').sheet.cssRules].map(r => r.cssText).join('\n'));
      D.adoptedStyleSheets = [sheet];
    } catch {
      const css = mk('link'); css.rel = 'stylesheet'; css.href = new URL('style.css', location.href).href; D.head.append(css);
    }
    D.body.className = 'pip';
    const logo = mk('span', 'logo', mk('i'), mk('i'), mk('i'), mk('i')); logo.setAttribute('aria-hidden', 'true');
    n = { h: mk('div', 'pip-h num'), ago: mk('b', 'pip-ago num'), fee: mk('b', 'num'), chip: mk('i', 'chip'), press: mk('span', 'pip-p') };
    const unit = mk('u', '', 'sat/vB');
    D.body.append(mk('div', 'pip-top', logo, n.ago), n.h, mk('div', 'pip-f', n.chip, n.fee, unit, n.press));
    win = w; lastH = null;
    w.addEventListener('pagehide', () => { win = null; n = null; onChange?.(); });
    sync(); onChange?.();
  }

  return { supported: !!api?.requestWindow, get open() { return !!win; }, toggle, sync, close: () => win?.close() };
}
