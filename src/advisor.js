// Asesor de fee «¿Cuánto pago?»: una subvista del menú Herramientas. Eliges la urgencia y el
// tamaño y dice cuánto pagar (sat/vB, sats y USD) con las fees que ya recomienda tu servidor;
// una tx fantasma cae en el mempool donde caería la tuya. No pide nada nuevo a la red y nada
// de lo que eliges sale del navegador.
import { nf, fmtRate, fmtUSD, numStr } from './format.js';
import { T, N, tr } from './i18n.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const URG = [['fastestFee', N`Ya`], ['halfHourFee', '~30 min'], ['hourFee', '~1 h'], ['economyFee', N`Sin prisa`]];
const SIZES = [[140, N`Pago simple (SegWit)`], [225, N`Pago simple antiguo (legacy)`], [400, N`Con varias entradas`]];
const VB_MIN = 60, VB_MAX = 100000;

// fees(): últimas fees recomendadas o null · usd(): precio o null · proj(): bloques estimados ·
// offline(): ¿sin conexión? · retry(): volver a pedirlas · onRate(rate|null): avisa de la fee elegida
export function createAdvisor({ tools, scene, fees, usd, proj, offline, retry, onRate }) {
  let manual = null, open = false, urg = 'fastestFee', vb = 140, ui = null, ghostKey = '', ghostT = 0, retryT = 0;

  function build() {
    const quotes = URG.map(() => el('b', 'num'));
    const urgB = URG.map(([k, label], i) => {
      const b = el('button', '', null, el('span', '', tr(label)), quotes[i]); b.type = 'button';
      b.onclick = () => { manual = null; custom.value = ''; custom.removeAttribute('aria-invalid'); urg = k; render(); };
      return b;
    });
    const sizeB = SIZES.map(([v, title]) => {
      const b = el('button', 'num', String(v)); b.type = 'button';
      b.title = `${v} vB · ${tr(title)}`; b.setAttribute('aria-label', b.title);
      b.onclick = () => { vb = v; inp.value = v; inp.removeAttribute('aria-invalid'); render(); };
      return b;
    });
    const inp = el('input', 'num'); inp.type = 'number'; inp.id = 'adv-vb'; inp.min = VB_MIN; inp.max = VB_MAX; inp.step = 1; inp.value = vb; inp.inputMode = 'numeric';
    inp.setAttribute('aria-label', T`Tamaño de la transacción en vB`);
    inp.addEventListener('input', () => {
      const v = Math.round(+inp.value), okV = inp.value !== '' && v >= VB_MIN && v <= VB_MAX;
      inp.setAttribute('aria-invalid', String(!okV));
      if (okV) vb = v;
      render();
    });
    inp.addEventListener('change', () => { inp.value = vb; inp.removeAttribute('aria-invalid'); render(); });
    const ug = el('div', 'sgc adv-u', null, ...urgB); ug.setAttribute('role', 'group'); ug.setAttribute('aria-label', T`Urgencia`);
    const sg = el('span', 'sgc', null, ...sizeB); sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', T`Tamaños típicos`);
    const rate = el('b', 'num'), cost = el('p', 'adv-c num'), where = el('p', 'adv-w'), stale = el('p', 'adv-st', T`Sin conexión: son las últimas cifras conocidas.`);
    const res = el('div', 'adv-r', null, el('p', 'adv-f', null, rate, el('u', '', ' sat/vB')), cost, where, stale);
    res.setAttribute('role', 'status');
    const custom = el('input','num');
    custom.type = 'number'; custom.inputMode = 'decimal'; custom.id = 'adv-rate';
    custom.min = '0.01'; custom.max = '100000'; custom.step = '0.01'; custom.placeholder = '—';
    const label = el('label','',T`Simular tarifa`); label.htmlFor = custom.id;
    const hint = el('p', 'adv-kind');
    const error = (input, msg) => {
      const p = el('p', 'adv-invalid', msg); p.id = input.id + '-err'; p.setAttribute('role', 'alert');
      input.setAttribute('aria-describedby', p.id);
      return p;
    };
    const vbErr = error(inp, T`Usa un tamaño entre ${VB_MIN} y ${nf.format(VB_MAX)} vB.`);
    const rateErr = error(custom, T`Usa de ${numStr(0.01)} a ${nf.format(100000)} sat/vB, con hasta dos decimales.`);
    custom.oninput = () => {
      const ok = !custom.validity.badInput && custom.validity.valid;
      custom.setAttribute('aria-invalid', String(!ok));
      manual = custom.value && ok ? +custom.value : null;
      render();
    };
    const main = el('div', 'adv-m', null, ug, res,
      el('div', 'adv-s adv-size', null, el('div', 'adv-head', null, el('label', '', T`Tamaño`), hint),
        sg, el('span', 'adv-in', null, inp, el('u', '', 'vB')), vbErr),
      el('div','adv-s',null,label,el('span','adv-in',null,custom,el('u','','sat/vB')), rateErr),
      el('p','adv-n',T`Simulación local. No se envía ningún pago.`),
      el('p', 'adv-n', T`«TU TX» marca en el mempool dónde caería. Es una estimación, no una garantía.`));
    main.querySelector('label').htmlFor = 'adv-vb';
    const wait = el('div', 'adv-wait', null, el('i', 'sk-b'), el('i', 'sk-b'), el('i', 'sk-b')); wait.setAttribute('role', 'status'); wait.setAttribute('aria-label', T`Esperando las fees del servidor…`);
    const again = el('button', 'adv-again', T`Reintentar`); again.type = 'button';
    again.onclick = () => { retry(); clearTimeout(retryT); retryT = setTimeout(() => { retryT = 0; render(); }, 5000); render(); };
    const err = el('div', 'adv-err', null, el('p', '', T`No llegan las fees: el servidor no responde.`), again);
    return { root: el('div', 'adv', null, main, wait, err), main, wait, err, urgB, quotes, sizeB, inp, custom, hint, vbErr, rateErr, rate, cost, where, stale };
  }

  // en qué bloque estimado entraría una tx con esa fee
  function whereText(rate) {
    const P = proj();
    if (!P.length) return '';
    let i = P.findIndex((p, k) => (k === 0 && p.blockVSize < 0.97e6) || (p.feeRange?.[0] != null && rate >= p.feeRange[0]));
    if (i < 0) i = P.length - 1;
    const rest = i > 0 && i === P.length - 1 && P[i].blockVSize > 1.5e6;
    return i === 0 ? T`▸ Próximo bloque · ≈ 10 min` : rest ? T`◂ Al fondo de la cola · sin hora` : T`◂ Bloque +${i + 1} · ≈ ${(i + 1) * 10} min`;
  }

  function ghost(rate) {
    const P = proj(), cut = P[0]?.feeRange?.[0];
    const band = rate != null && (!P.length || P[0].blockVSize < 0.97e6 || cut == null || rate >= cut);
    const key = rate == null ? '' : `${rate}|${vb}|${band}`;
    if (key === ghostKey) return;
    const first = !ghostKey;
    ghostKey = key;
    clearTimeout(ghostT);
    const put = () => scene.setGhost(key === '' ? null : { rate, vsize: vb, band });
    if (first || !key) put(); else ghostT = setTimeout(put, 160);     // al cambiar de opción, sin lluvia de fantasmas
  }

  function render() {
    if (!open) return;
    const f = fees(), have = !!f && URG.some(([k]) => f[k] > 0), off = offline();
    ui.main.hidden = !have; ui.wait.hidden = have || (off && !retryT); ui.err.hidden = have || !off || !!retryT;
    if (!have) { ghost(null); onRate(null); return; }
    if (!(f[urg] > 0)) urg = URG.find(([k]) => f[k] > 0)[0];          // un nodo que no da todas: la primera que haya
    const badSize = ui.inp.getAttribute('aria-invalid') === 'true', badRate = ui.custom.getAttribute('aria-invalid') === 'true';
    ui.vbErr.hidden = !badSize; ui.rateErr.hidden = !badRate;
    URG.forEach(([k, label], i) => {
      const b = ui.urgB[i], ok = f[k] > 0, quote = ok ? fmtRate(f[k]) : '—';
      b.disabled = !ok; b.setAttribute('aria-pressed', String(!badRate && manual == null && k === urg));
      b.title = ok ? `${quote} sat/vB` : T`Tu servidor no da esta estimación`;
      b.setAttribute('aria-label', `${tr(label)} · ${b.title}`);
      if (ui.quotes[i].textContent !== quote) ui.quotes[i].textContent = quote;
    });
    SIZES.forEach(([v], i) => ui.sizeB[i].setAttribute('aria-pressed', String(!badSize && v === vb)));
    ui.hint.textContent = badSize ? '' : tr(SIZES.find(([v]) => v === vb)?.[1] || '');
    ui.stale.hidden = !off;
    if (badSize || badRate) {
      ui.rate.textContent = '—'; ui.cost.textContent = ui.where.textContent = '';
      ghost(null); onRate(null); return;
    }
    const rate = manual ?? f[urg], sats = manual == null ? Math.ceil(rate * vb) : Math.ceil(Math.round(rate * 100) * vb / 100), u = usd(), d = u ? sats / 1e8 * u : 0;
    // La región de estado solo anuncia cambios reales, no cada actualización del nodo.
    const text = (n, value) => { if (n.textContent !== value) n.textContent = value; };
    text(ui.rate, manual == null ? fmtRate(rate) : numStr(rate));
    text(ui.cost, `${nf.format(sats)} sats` + (u ? (d < 0.01 ? ' · < ' + fmtUSD(0.01) : ' · ≈ ' + fmtUSD(d)) : ''));
    text(ui.where, whereText(rate));
    ghost(rate); onRate(rate);
  }

  return {
    get isOpen() { return open; },
    update: render,
    open() {
      manual = null; ui = build(); open = true; ghostKey = '';
      render();                                           // antes de mostrarla: el foco va a algo que se ve
      tools.show(T`¿Cuánto pago?`, ui.root, () => { open = false; clearTimeout(ghostT); clearTimeout(retryT); retryT = 0; ghostKey = ''; scene.setGhost(null); onRate(null); });
      if (!ui.main.hidden) ui.urgB.find(b => b.getAttribute('aria-pressed') === 'true')?.focus();
    },
  };
}
