// Ajustes → Avisos. La previsualización usa un ejemplo fijo, sin pedir permiso ni consultar datos.
import { T } from './i18n.js';
import { fmtShort, nf } from './format.js';
import { getPolicy, savePolicy, scheduled, history, genericBody, syncFailed } from './notice-policy.js';

const el = (tag, cls, text, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  n.append(...kids.filter(Boolean));
  return n;
};
const btn = (label, run) => {
  const n = el('button', 'fw-a', label);
  n.type = 'button'; n.onclick = run;
  return n;
};
const group = (id, label, ...kids) => {
  const n = el('details', 'av-pd nc-group', '', el('summary', '', label), ...kids);
  n.id = 'notice-' + id;
  return n;
};
const check = (id, text, run) => {
  const input = el('input'); input.type = 'checkbox'; input.id = id;
  input.onchange = () => run(input.checked);
  return { input, label:el('label', 'fw-all', '', input, el('span', '', text)) };
};

// El nombre de host basta para identificar un destino. No exponer posibles rutas privadas.
const host = url => { try { return new URL(url).host; } catch { return '—'; } };
function connectionPanel({ src, srv, push, openServers, go }) {
  const main = el('div'), relay = el('div');
  const root = group('connections', T`Conexiones`, main, btn(T`Cambiar servidor`, openServers),
    relay, push?.can && btn(T`Tu propio servidor de avisos`, () => go('relay')));
  function paint() {
    if (!root.open) return;
    const h = src.health(), { hold } = srv();
    const status = {ok:h.slow ? T`va lento` : T`conectado`, degraded:T`con problemas`, error:T`sin conexión`, connecting:T`conectando`}[h.state];
    main.replaceChildren(el('b', '', T`Servidor de datos` + ' · ' + status),
      el('p', 'nc-host', T`Principal` + ' · ' + host(src.primary)),
      el('p', 'nc-host', !src.auto && !src.onBackup ? T`Respaldo desactivado`
        : (src.onBackup ? T`Respaldo en uso` : T`Respaldo automático`) + ' · ' + host(src.backup)),
      el('p', '', T`El servidor que responde ve tu IP y las consultas que haces. Solo el principal recibe las consultas de seguimiento.`));
    if (hold) main.append(el('p', 'nc-warn', T`En pausa hasta que confirmes el servidor del enlace.`));
    const state = !push?.supported ? T`No disponible aquí` : push.blocked ? T`Permiso bloqueado`
      : push.count ? T`Con avisos registrados` : push.auto ? T`Al seguir una tx` : T`Sin avisos registrados aquí`;
    relay.replaceChildren(el('b', '', T`Relé de avisos` + ' · ' + state));
    if (push?.supported) relay.append(el('p', 'nc-host', (push.own ? T`Relé propio` : T`Relé oficial`) + ' · ' + push.host),
      el('p', '', T`Solo para avisos con la app cerrada. Recibe el txid que activas y tu suscripción push. No recibe tus notas ni tus direcciones.`));
  }
  root.ontoggle = paint;
  return { root, paint };
}

export function noticeView(context) {
  const root = el('div', 'nc'), connections = connectionPanel(context);
  const error = el('p', 'av-r');
  error.setAttribute('role', 'status'); error.dataset.k = 'ko'; error.hidden = true;
  const warn = fail => {
    error.hidden = !fail;
    error.textContent = fail ? T`No se pudieron guardar todos los cambios. Con la app cerrada podrían seguir los ajustes anteriores.` : '';
  };
  async function save(patch) {
    const saved = savePolicy({ ...getPolicy(), ...patch });
    paint();
    warn(!await saved);
  }

  const minimal = btn(T`Sin detalles`, () => save({ details:false })), full = btn(T`Con detalles`, () => save({ details:true }));
  const options = el('div', 'sgc', '', minimal, full);
  options.setAttribute('role', 'group'); options.setAttribute('aria-label', T`Pantalla bloqueada`);
  const sample = el('div', 'nc-example');
  sample.setAttribute('aria-live', 'polite');
  const risk = el('p', 'nc-warn', T`Los detalles pueden incluir notas, nombres, importes o parte del txid.`);
  const preview = group('preview', T`Pantalla bloqueada`, options, sample, risk,
    el('p', '', T`Se aplica a los nuevos avisos, también con la pantalla desbloqueada. El sistema decide cómo mostrarlos.`),
    el('p', '', T`Para presentar, activa Vista discreta en General. También oculta los pagos en pantalla.`));

  function schedule(kind, title) {
    const change = patch => save({ [kind]:{ ...getPolicy()[kind], ...patch } });
    const toggle = check('nc-' + kind, title, on => change({ on }));
    const time = key => {
      const input = el('input'); input.type = 'time'; input.required = true;
      input.id = 'nc-' + kind + '-' + key;
      input.onchange = () => {
        if (input.value && input.validity.valid) change({ [key]:input.value });
        else input.value = getPolicy()[kind][key];
      };
      return input;
    };
    const from = time('from'), to = time('to'), status = el('p', 'nc-now');
    const range = el('div', 'nc-range', '', el('label', '', T`Desde`, from), el('label', '', T`Hasta`, to));
    const node = el('div', 'nc-slot', '', toggle.label, range, status);
    node.setAttribute('role', 'group'); node.setAttribute('aria-label', title);
    return { node, paint() {
      const slot = getPolicy()[kind];
      toggle.input.checked = slot.on;
      range.hidden = status.hidden = !slot.on;
      if (document.activeElement !== from) from.value = slot.from;
      if (document.activeElement !== to) to.value = slot.to;
      status.textContent = slot.from === slot.to ? T`Todo el día` : scheduled(slot) ? T`En silencio ahora` : T`Fuera del horario silencioso`;
    } };
  }
  const network = schedule('network', T`Eventos de red`), personal = schedule('personal', T`Pagos personales`);
  const quiet = group('quiet', T`Horario silencioso`,
    el('p', '', T`Hora local del dispositivo. Si coinciden las dos horas, se silencia todo el día.`),
    network.node, personal.node,
    el('p', '', T`Pausa sonidos automáticos, vibración y notificaciones locales. Durante el silencio de pagos, cada push pide al sistema un aviso visible sin detalles ni sonido.`));
  quiet.ontoggle = () => { network.paint(); personal.paint(); };

  const names = { network:T`Eventos de red`, personal:T`Pagos personales`, test:T`Prueba de aviso`, other:T`Avisos` };
  const states = { listed:T`El navegador indicó que se mostró`, requested:T`Solicitado al navegador`, blocked:T`Sin permiso o sin soporte`,
    failed:T`Fallo del navegador`, muted:T`Omitido por horario`, silent:T`Silencio solicitado` };
  const keep = check('nc-keep', T`Guardar historial aquí`, on => save({ history:on }));
  const log = el('ol', 'nc-log'), empty = el('p'), reload = btn(T`Actualizar`, () => load());
  const clear = btn(T`Borrar historial`, () => load(true));
  const actions = el('div', 'fw-acts', '', reload, clear);
  const events = group('history', T`Historial de avisos`, keep.label,
    el('p', '', T`Solo hora, categoría, canal y estado. Hasta 30 registros de los últimos 7 días. Al desactivarlo se borran.`),
    el('p', '', T`El navegador no puede confirmar que hayas visto u oído un aviso.`), actions, empty, log);
  let ticket = 0;
  async function load(reset = false) {
    const current = ++ticket;
    if (!events.open || !getPolicy().history) return;
    const rows = await history(reset);
    if (current !== ticket) return;
    clear.disabled = !rows?.length;
    empty.textContent = !rows ? T`No se pudo acceder al historial local.` : rows.length ? '' : T`Aún no hay avisos guardados.`;
    log.replaceChildren(...(rows || []).map(e => el('li', '', '', el('b', '', names[e.kind]),
      el('time', '', fmtShort(e.at/1000)), el('span', '', (e.via === 'push' ? 'Push' : T`Local`) + ' · ' + states[e.state]))));
  }
  events.ontoggle = () => load();

  function paint() {
    const p = getPolicy();
    warn(syncFailed());
    minimal.setAttribute('aria-pressed', String(!p.details)); full.setAttribute('aria-pressed', String(p.details));
    risk.hidden = !p.details;
    if (sample.dataset.details !== String(p.details)) {
      sample.dataset.details = String(p.details);
      sample.replaceChildren(el('small', '', T`Vista previa · ejemplo`), el('b', '', p.details ? T`Transacción confirmada` : 'Live·Blocks'),
        el('span', '', p.details ? 'a10bc42d…810fff11 · ' + T`bloque #${nf.format(900000)}` : genericBody()));
    }
    network.paint(); personal.paint(); connections.paint();
    keep.input.checked = p.history;
    actions.hidden = !p.history;
    if (!p.history) { ticket++; empty.textContent = ''; log.replaceChildren(); }
    else load();
  }
  root.append(preview, quiet, events, connections.root, error);
  return { root, paint, connections:connections.root };
}
