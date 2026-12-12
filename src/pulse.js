// «Pulso de la red»: una subvista de Herramientas con lo que se entiende de un vistazo —¿está barato?,
// ritmo de los bloques, próximo ajuste de dificultad, halving y límites del mempool del nodo—.
// Casi todo sale de lo que la página ya tiene (bloques recientes y lo que trae el WebSocket). Lo único
// que se pide, una vez por carga y solo al abrir esta vista, es el histórico de la semana
// (/api/v1/statistics/1w) para «¿está barato?» y el reparto por pool de las últimas 24 h
// (/api/v1/mining/pools/24h) para «Quién mina»; si el servidor no da alguno, esa parte no aparece.
import { nf, fix, trim0, fmtRate, subsidy, fmtDayMonth } from './format.js';
import { cheapness, pace, epochs, poolIndex } from './calc.js';
import { T, N, tr } from './i18n.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const mmss = s => { const seconds = Math.round(s); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
const btc = v => trim0(fix(v / 1e8, 4));
const VERDICT = { barato: [N`BARATO`, N`Suele ser buen momento para consolidar o mover sin prisa.`], normal: [N`NORMAL`, ''], caro: [N`CARO`, N`Si no corre prisa, quizá compense esperar.`], estable: [N`COMO SIEMPRE`, N`Lleva así casi todo el periodo.`] };

// chain(): bloques recientes · da(): estimación del ajuste o null · meminfo(): límites del mempool o null
// fees(): fees recomendadas o null · src: origen de datos (fetchStats) · demo: sin histórico del servidor
export function createPulse({ tools, src, demo, chain, da, meminfo, fees }) {
  let open = false, ui = null, week, asked = false, pools = null;     // week: undefined = pendiente · null = no hay · { days, res }

  function build() {
    const sec = (cls, title) => { const s = el('section', 'pu-s ' + cls, null, el('h3', '', title)); return s; };
    const ring = () => { const r = el('i', 'ring big'); r.setAttribute('aria-hidden', 'true'); return r; };
    const u = {};
    // ¿está barato?
    u.cheap = sec('pu-cheap', T`¿Está barato?`);
    u.cv = el('b', 'pu-v'); u.cbar = el('div', 'pu-bar', null, el('i')); u.cbar.setAttribute('role', 'img'); u.ct = el('p', 'pu-t'); u.cn = el('p', 'pu-n');
    u.cwait = el('div', 'adv-wait', null, el('i', 'sk-b'), el('i', 'sk-b'));
    u.cheap.append(u.cwait, u.cv, u.cbar, u.ct, u.cn);
    // ritmo
    u.pace = sec('pu-pace', T`Ritmo`);
    u.pv = el('b', 'pu-v num'); u.pbars = el('div', 'pu-iv'); u.pbars.setAttribute('role', 'img'); u.pt = el('p', 'pu-t');
    u.pace.append(el('p', 'pu-h', null, u.pv, el('u', '', T` por bloque`), el('span', 'pu-ref', '10 min')), u.pbars, u.pt);
    // quién mina (24 h)
    u.who = sec('pu-who', T`Quién mina · 24 h`);
    u.wbar = el('div', 'pu-wb'); u.wbar.setAttribute('role', 'img'); u.wl = el('ul', 'pu-wl');
    u.who.append(u.wbar, u.wl, el('p', 'pu-n', T`Qué parte de los bloques de las últimas 24 h minó cada pool.`));
    // dificultad
    u.diff = sec('pu-diff', T`Próximo ajuste de dificultad`);
    u.dr = ring(); u.dv = el('b', 'pu-v num'); u.dt = el('p', 'pu-t'); u.dn = el('p', 'pu-n');
    u.diff.append(el('div', 'pu-row', null, u.dr, el('div', '', null, el('p', 'pu-h', null, u.dv), u.dt)), u.dn);
    // halving
    u.halv = sec('pu-halv', T`Halving`);
    u.hr = ring(); u.hv = el('b', 'pu-v num'); u.ht = el('p', 'pu-t');
    u.halv.append(el('div', 'pu-row', null, u.hr, el('div', '', null, el('p', 'pu-h', null, u.hv, el('u', '', T` bloques`)), u.ht)));
    // mempool del nodo
    u.mem = sec('pu-mem', T`Mempool del nodo`);
    u.mv = el('b', 'pu-v num'); u.mt = el('p', 'pu-t'); u.mbar = el('div', 'pu-bar mem', null, el('i')); u.mbar.setAttribute('role', 'img'); u.mn = el('p', 'pu-n');
    u.mem.append(el('p', 'pu-h', null, u.mv, el('u', '', T` sat/vB para entrar`)), u.mt, u.mbar, u.mn);
    u.empty = el('p', 'pu-empty', T`Aún no hay datos de la red. Aparecerán al recibirlos.`);
    u.empty.setAttribute('role', 'status');
    u.root = el('div', 'pu', null, u.cheap, u.pace, u.who, u.diff, u.halv, u.mem, u.empty);
    return u;
  }

  function ask() {
    if (asked) return;
    if (demo || !src.fetchStats) { week = null; return; }
    asked = true;
    src.fetchStats('1w').then(pts => {
      const cuts = (pts || []).filter(p => p.cut != null);
      // La referencia semanal no cambia cuando llegan cifras de memoria del nodo.
      const days = cuts.length ? (cuts.at(-1).t - cuts[0].t) / 86400 : 0;
      const res = days >= 1 && cheapness(cuts.map(p => p.cut), cuts.at(-1).cut);
      week = res ? { days, res } : null;
      render();
    });
    src.fetchPools?.().then(p => { pools = p; render(); });
  }

  function render() {
    if (!open) return;
    const C = chain(), top = C[0], D = da(), M = meminfo(), F = fees();
    // --- ¿está barato? ---
    const res = week?.res;
    ui.cheap.hidden = week === null;
    ui.cwait.hidden = week !== undefined;
    for (const n of [ui.cv, ui.cbar, ui.ct, ui.cn]) n.hidden = !res;
    if (res) {
      const days = week.days, span = days >= 6.5 ? T`la última semana` : T`los últimos ${fix(days, days < 3 ? 1 : 0)} días`;
      ui.cv.textContent = tr(VERDICT[res.verdict][0]); ui.cv.className = 'pu-v ' + res.verdict;
      ui.cbar.style.setProperty('--x', (res.pos * 100).toFixed(1) + '%');
      const lt = Math.round(res.lt * 100), gt = Math.round(res.gt * 100);
      ui.ct.textContent = res.verdict === 'estable' ? T`Igual que ahora el ${Math.round(res.eq * 100)} % de ${span}.` : lt === 0 ? T`No ha estado más barato en ${span}.` : T`Más barato que ahora: el ${lt} % de ${span}.`;
      ui.cbar.setAttribute('aria-label', T`${tr(VERDICT[res.verdict][0]).toLowerCase()}: más barato el ${lt} % del tiempo, más caro el ${gt} %`);
      const now = F?.fastestFee > 0 ? T`Próximo bloque ahora: ${fmtRate(F.fastestFee)} sat/vB. ` : '';
      ui.cn.textContent = now + tr(VERDICT[res.verdict][1]);
    }
    // --- ritmo ---
    const ts = C.filter(b => !b.stale && b.timestamp > 0).map(b => b.timestamp);
    const key = ts.join(',');
    if (ui.paceKey !== key) {
      ui.paceKey = key;
      const P = pace(ts);
      ui.pace.hidden = !P;
      if (P) {
        ui.pv.textContent = mmss(P.avg);
        const pct = Math.round(Math.abs(P.luck - 1) * 100);
        ui.pt.textContent = T`últimos ${P.n} bloques, una barra cada uno · ${pct < 3 ? T`al ritmo esperado (10 min)` : T`un ${pct} % más ${P.luck > 1 ? T`rápido` : T`lento`} de lo esperado`}`;
        const s = [...ts].sort((a, b) => a - b), iv = s.slice(1).map((t, i) => Math.max(0, t - s[i])), max = Math.max(1200, ...iv);
        ui.pbars.replaceChildren(...iv.map(v => { const b = el('i', v > 600 ? 'slow' : ''); b.style.height = Math.max(4, v / max * 100).toFixed(0) + '%'; b.title = mmss(v); return b; }));
        ui.pbars.style.setProperty('--ten', (600 / max * 100).toFixed(1) + '%');
        ui.pbars.setAttribute('aria-label', T`Tiempo entre los últimos ${P.n} bloques; la línea marca 10 minutos`);
      }
    }
    // --- quién mina ---
    ui.who.hidden = !pools;
    if (pools && ui.wl.dataset.n !== String(pools.total)) {
      ui.wl.dataset.n = pools.total;
      const pct = r => (r.pct < 1 ? '<1' : String(Math.round(r.pct))) + ' %', name = r => (r.other ? T`otros (${r.pools})` : r.name);
      ui.wbar.replaceChildren(...pools.rows.map(r => { const i = el('i', r.other ? 'o' : ''); if (!r.other) i.dataset.p = poolIndex(r.name); i.style.flexGrow = r.n; i.title = `${name(r)} · ${pct(r)}`; return i; }));
      ui.wbar.setAttribute('aria-label', T`Reparto de los ${nf.format(pools.total)} bloques de las últimas 24 horas por pool`);
      ui.wl.replaceChildren(...pools.rows.map(r => {
        const d = el('i', 'pdot' + (r.other ? ' o' : '')); if (!r.other) d.dataset.p = poolIndex(r.name);
        return el('li', '', null, d, el('span', 'n', name(r)), el('b', 'num', pct(r)), el('span', 'c num', `${nf.format(r.n)} ${r.n === 1 ? T`bloque` : T`bloques`}`));
      }));
    }
    // --- dificultad ---
    const E = top ? epochs(top.height) : null;
    ui.diff.hidden = !D || !E;
    if (D && E) {
      ui.dr.style.setProperty('--p', (D.progressPercent ?? E.diffPct * 100).toFixed(1));
      ui.dv.textContent = `${D.change >= 0 ? '+' : '−'}${fix(Math.abs(D.change), 1)} %`; ui.dv.className = 'pu-v num ' + (D.change >= 0 ? 'up' : 'dn');
      const left = D.remainingBlocks, when = D.estimatedRetargetDate > Date.now() ? new Date(D.estimatedRetargetDate) : null;
      ui.dt.textContent = T`en ${nf.format(left)} bloques` + (when ? ` · ≈ ${fmtDayMonth(when)}` : '');
      ui.dn.textContent = T`Estimación · media de la época: ${mmss(D.timeAvg / 1000)} por bloque`;
    }
    // --- halving ---
    ui.halv.hidden = !E;
    if (E) {
      ui.hr.style.setProperty('--p', (E.halvPct * 100).toFixed(1));
      ui.hv.textContent = nf.format(E.halvLeft);
      const h = top.height, days = Math.round(E.halvLeft / 144);
      ui.ht.textContent = T`≈ ${days > 60 ? nf.format(Math.round(days / 30.4)) + T` meses` : nf.format(days) + T` días`} · el subsidio pasará de ${btc(subsidy(h))} a ${btc(subsidy(h + E.halvLeft))} ₿`;
    }
    // --- mempool del nodo ---
    ui.mem.hidden = !M;
    if (M) {
      const purge = M.relayFee != null && M.minFee > M.relayFee * 1.001;
      ui.mv.textContent = fmtRate(M.minFee);
      ui.mem.classList.toggle('purge', purge);
      ui.mt.textContent = purge ? T`El nodo está lleno y purga lo que paga menos.` : T`El mínimo de siempre: no se está purgando nada.`;
      const use = M.usage > 0 && M.max > 0 ? Math.min(1, M.usage / M.max) : null;
      ui.mbar.hidden = ui.mn.hidden = use == null;
      if (use != null) {
        ui.mbar.style.setProperty('--x', (use * 100).toFixed(1) + '%');
        ui.mn.textContent = T`Memoria: ${Math.round(use * 100)} % de ${nf.format(Math.round(M.max / 1e6))} MB`;
        ui.mbar.setAttribute('aria-label', ui.mn.textContent);
      }
    }
    ui.empty.hidden = [ui.cheap, ui.pace, ui.who, ui.diff, ui.halv, ui.mem].some(section => !section.hidden);
  }

  return {
    get isOpen() { return open; },
    update: render,
    open() {
      ui = build(); open = true;
      ask(); render();
      tools.show(T`Pulso de la red`, ui.root, () => { open = false; });
    },
  };
}
