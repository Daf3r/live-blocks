// Se carga la primera vez que se abre Ajustes → Servidor.
import { DEFAULT_API, PUBLIC_API, hostOf } from './servers.js';
import { parseApi, probeServer } from './api.js';
import { nf, pageUrl } from './format.js';
import { T } from './i18n.js';
import { createSees, diagnose } from './node.js';

export function serverView({ cfg, el, custom, autoBackup, backupPref, demo, src, subject, status, store }) {
  const $ = id => document.getElementById(id);
  const cfgForm = cfg.querySelector('form'), cfgUrl = $('cfg-url'), cfgBk = $('cfg-backup');
  let bkTouched = false, testing = 0;
  const cfgBad = bad => { $('cfg-err').hidden = !bad; cfgUrl.setAttribute('aria-invalid', String(bad)); };
  function cfgSync() {
    const v = parseApi(cfgUrl.value), own = !!cfgUrl.value.trim() && v !== DEFAULT_API;
    $('cfg-main').textContent = own ? (v ? hostOf(v) : '…') : hostOf(DEFAULT_API);
    $('cfg-def').hidden = own;
    // con tu propio servidor el respaldo no se activa solo: lo decides tú
    if (!bkTouched) cfgBk.checked = own ? custom && autoBackup : (custom || backupPref !== '0');
    const same = v === PUBLIC_API;                      // mempool.space no puede respaldarse a sí mismo
    cfgBk.disabled = same; if (same) cfgBk.checked = false;
    $('cfg-res').replaceChildren(); $('cfg-diag').hidden = true; testing++;
  }
  // Estado de la conexión de ahora (no de lo que se escribe abajo): se refresca mientras el diálogo
  // está abierto. La altura se compara con el otro servidor solo si el respaldo está activado: con
  // él apagado no se pregunta a nadie más.
  let peerInfo, peerAt = 0, peerOn = false, stateTimer = 0;
  // «Qué ve tu servidor»: se pinta al desplegarlo y se pone al día mientras siga abierto
  let sees;
  $('cfg-sees').addEventListener('toggle', () => { if ($('cfg-sees').open) { sees ||= createSees($('cfg-seen'), { demo }); sees(); } });
  const cmpBtn = el('button', 'cmp', T`Comparar`); cmpBtn.type = 'button'; cmpBtn.title = T`Pregunta la altura al respaldo (una petición a mempool.space)`;
  cmpBtn.onclick = () => { peerOn = true; cfgState(); };
  function cfgState() {
    if ($('cfg-sees').open) sees?.();
    if (demo) return;
    const { lag, gotData } = status();
    const h = src.health(), set = (id, cls, t, more, node) => {
      const d = $(id), key = `${cls}|${t}|${more}|${!!node}`;
      if (d.dataset.k === key) return;                  // sin cambios: no se rehace (un botón dentro no pierde el clic)
      d.dataset.k = key; d.className = cls; d.replaceChildren(t, more ? el('small', '', more) : '', node || ''); d.title = d.textContent;
    };
    const what = h.why === 'lento' ? T`va lento` : T`no responde`;
    if (h.state === 'ok' && h.onBackup) set('st-now', 'warn', T`Por el respaldo`, h.why === 'a mano' ? '' : `${subject().toLowerCase()} ${what}`);
    else set('st-now', { ok: 'ok', degraded: 'warn', error: 'ko' }[h.state] || '', { ok: gotData ? T`● En vivo` : T`Conectando…`, degraded: T`Conexión parcial`, error: T`Sin conexión` }[h.state] || T`Conectando…`);
    set('st-lat', h.slow || lag ? 'warn' : '', h.restMs == null ? '—' : `${nf.format(h.restMs)} ms`, h.slow || lag ? 'lento' : '');
    set('st-ws', h.ws ? '' : 'warn', h.ws ? T`✓ en vivo` : T`✗ reconectando`, h.ws && h.wsMs != null ? `${nf.format(h.wsMs)} ms` : '');
    // Con qué se compara la altura: estando en el respaldo, con el principal (el tuyo: se le pregunta
    // sin más). Con el principal en uso, al respaldo solo se le pregunta si lo pides («Comparar»);
    // con el respaldo apagado, ni eso.
    const other = h.onBackup ? T`el principal` : T`el respaldo`, ask = h.onBackup || (h.auto && peerOn);
    const p = ask ? peerInfo : null, d = p?.height != null && h.height != null ? p.height - h.height : null;
    set('st-h', d > 0 ? 'warn' : '', h.height == null ? '—' : nf.format(h.height),
      !ask ? (h.auto ? T`respaldo: sin comparar` : T`sin comparar: respaldo apagado`) : !p ? T`comparando…` : d == null ? T`${other} no contesta` : d === 0 ? T`✓ igual que ${other}` : d > 0 ? T`${d} por detrás d${other}` : T`${-d} por delante`,
      !ask && h.auto ? cmpBtn : null);
    if (ask && (performance.now() - peerAt > 30000 || !peerAt)) { peerAt = performance.now(); src.peer().then(v => { peerInfo = v; if (cfg.open) cfgState(); }); }
  }
  function openServers(shown) {
    cfgUrl.value = demo || !shown || shown === DEFAULT_API ? '' : shown; bkTouched = false; cfgBad(false); cfgSync();
    $('cfg-state').hidden = demo; peerInfo = undefined; peerAt = 0; peerOn = false; cfgState();
    clearInterval(stateTimer); stateTimer = setInterval(cfgState, 1000);
    $('cfg-node').open = $('cfg-sees').open = false;
    cfg.showModal(); cfgUrl.select();
  }
  cfgUrl.addEventListener('input', () => { cfgBad(false); cfgSync(); });
  cfgBk.addEventListener('change', () => { bkTouched = true; });
  // Probar conexión: altura por REST (latencia) y WebSocket; nada interno del nodo
  $('cfg-test').onclick = async () => {
    const res = $('cfg-res'), raw = cfgUrl.value.trim(), url = raw ? parseApi(raw) : DEFAULT_API, my = ++testing;
    if (!url) { cfgBad(true); cfgUrl.focus(); return; }
    res.className = ''; res.textContent = T`Probando…`; $('cfg-diag').hidden = true;
    const r = await probeServer(url);
    if (my !== testing) return;                          // cambió la URL o se cerró el diálogo mientras tanto
    res.className = r.ok && r.ws ? 'ok' : r.ok ? 'warn' : 'ko';
    res.replaceChildren(...(r.ok
      ? [el('b', '', r.ws ? '✓' : '!'), T` ${nf.format(r.ms)} ms · bloque ${nf.format(r.height)} · WebSocket ${r.ws ? '✓' : '✗'}`]
      : [el('b', '', '✗'), ' ' + r.error]));
    // causa probable y cómo arreglarlo (plegado)
    const why = diagnose(r, url, location.origin);
    $('cfg-diag').replaceChildren(why || ''); $('cfg-diag').hidden = !why;
  };
  // clic fuera del diálogo (en el fondo): cancelar
  cfg.addEventListener('click', ev => {
    const r = cfg.getBoundingClientRect();
    if (ev.target === cfg && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)) cfg.close('cancel');
  });
  // Enter en el campo = Guardar (sin esto, el botón por defecto del formulario sería otro)
  cfgUrl.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); cfgForm.requestSubmit(cfgForm.querySelector('[value="save"]')); } });
  // Guardar una URL que no vale no cierra el diálogo: se explica qué se espera
  cfgForm.addEventListener('submit', ev => {
    if (ev.submitter?.value === 'save' && cfgUrl.value.trim() && !parseApi(cfgUrl.value)) { ev.preventDefault(); cfgBad(true); cfgUrl.focus(); }
  });
  cfg.addEventListener('close', () => {
    const act = cfg.returnValue, v = parseApi(cfgUrl.value);
    cfg.returnValue = ''; testing++;                 // un Esc posterior no repite la última acción
    clearInterval(stateTimer);
    if (!act || act === 'cancel') return;
    const params = new URLSearchParams(location.search);       // la URL de ahora (puede llevar ?tx=)
    params.delete('api'); params.delete('demo'); params.delete('every');
    if (act === 'demo') params.set('demo', '1');
    else if (act === 'default') { store.del('lb.api'); store.del('lb.backup'); }
    else {
      const own = v && v !== DEFAULT_API ? v : null;
      if (!own) store.del('lb.api');
      else if (!store.set('lb.api', own)) params.set('api', own);    // sin almacenamiento: al menos va en la URL
      // el respaldo solo se guarda si se aparta de lo normal (propio: apagado; por defecto: encendido)
      if (cfgBk.checked === !own || own === PUBLIC_API) store.del('lb.backup'); else store.set('lb.backup', cfgBk.checked ? '1' : '0');
    }
    const to = pageUrl(params);
    // misma URL (p. ej. solo cambió lo guardado): recargar; asignarla no navegaría si lleva #ancla
    if (to === location.pathname + location.search + location.hash) location.reload(); else location.assign(to);
  });
  return { open: openServers, refresh: cfgState };
}
