// Estado de observación en memoria. Un delta aislado no constituye una plantilla completa.
export class Candidate {
  reset() { this.ids = null; this.fresh = false; }
  update(p) {
    if (p.full) this.ids = new Set(p.full.map(t => t.txid));
    if (!this.ids) return;
    for (const id of p.removed || []) this.ids.delete(id);
    for (const t of p.added || []) this.ids.add(t.txid);
    if (this.ids.size > 40000) { this.reset(); return; }
    this.fresh = true;
  }
  take(at, source) {
    if (!this.fresh || !this.ids?.size) return null;
    this.fresh = false;
    return { ids: new Set(this.ids), source, at };
  }
}

export function difference(snapshot, txids, source) {
  if (!snapshot || source !== snapshot.source || !txids.length) return null;
  const waiting = new Set(snapshot.ids), matched = [], extra = [];
  waiting.delete(txids[0]);
  for (const id of txids.slice(1)) (waiting.delete(id) ? matched : extra).push(id);
  return { matched, waiting: [...waiting], extra };
}

// Con una lista de txids se puede dibujar el bloque, pero no deducir las tarifas de sus txs.
// Los valores de relleno son solo para el dibujo y nunca sustituyen la respuesta original.
export function blockTransactions(meta, txs, pool) {
  if (!txs[0]?.unknown) return txs;
  return txs.map(t => {
    if (!t.unknown) return t;
    const e = pool.get(t.txid);
    if (e && !e.ghost && !e.dead && e.vsize > 0 && Number.isFinite(e.rate)) {
      return { ...t, fee: e.fee, vsize: e.vsize, value: e.value, rate: e.rate, unknown: false };
    }
    return { ...t, fee: null, value: null, vsize: 200, rate: meta.extras?.medianFee ?? 1 };
  });
}

// El aviso de minado, los hitos y los pagos del mismo bloque comparten una señal.
export function chimeGate() {
  const recent = new Set();
  return height => {
    if (height == null) return true;
    if (recent.has(height)) return false;
    recent.add(height);
    if (recent.size > 20) recent.delete(recent.values().next().value);
    return true;
  };
}

export function shouldHold({ kiosk, history, report, replay, detail, expanded, blockZoom }) {
  return !kiosk && !!(history || report || replay || detail || expanded || blockZoom);
}

// La lista y los dos niveles de zoom deben resaltar exactamente la misma selección.
export function matchesFilter(e, band, pick) {
  if (!band && !pick) return true;
  return !e.unknown && (!band || (e.rate >= band.lo && e.rate < band.hi)) && (!pick || pick(e));
}

export function ranked(items, band, pick, key) {
  const rows = [];
  let total = 0;
  for (const e of items) {
    if (e.dead || e.ghost || !e.vis || e.coinbase) continue;
    total++;
    if (matchesFilter(e, band, pick)) rows.push(e);
  }
  rows.sort((a, b) => Number(!!a.unknown) - Number(!!b.unknown) ||
    (key === 'time' ? (a.time || Infinity) - (b.time || Infinity) : b[key] - a[key]));
  return { rows, total };
}
