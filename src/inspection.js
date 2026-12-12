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

export function shouldHold({ kiosk, history, report, replay, detail, expanded, blockZoom }) {
  return !kiosk && !!(history || report || replay || detail || expanded || blockZoom);
}

export function ranked(items, band, pick, key) {
  const rows = [];
  let total = 0;
  for (const e of items) {
    if (e.dead || e.ghost || !e.vis || e.coinbase) continue;
    total++;
    if ((!band || (e.rate >= band.lo && e.rate < band.hi)) && (!pick || pick(e))) rows.push(e);
  }
  rows.sort((a, b) => key === 'time' ? (a.time || Infinity) - (b.time || Infinity) : b[key] - a[key]);
  return { rows, total };
}
