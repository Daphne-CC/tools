// Stitches along the edges that show, in millimetres like the pieces.
const Stitch = (() => {
  const GAP = .5, NAMES = { straight: 'Straight', zigzag: 'Zigzag', satin: 'Satin', blanket: 'Blanket', none: 'No stitches' }, WIDE = .45; // WIDE: thickness of the thread
  // Points GAP apart along a closed ring, each with the direction into the piece: [x, y, nx, ny].
  function even(r) {
    const n = r.length, len = r.map((p, i) => { const q = r[(i + 1) % n]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), all = len.reduce((a, b) => a + b, 0), m = Math.max(3, Math.round(all / GAP)), out = [];
    for (let k = 0, i = 0, l = 0; k < m; k++) { const s = all * k / m; while (i < n - 1 && l + len[i] < s) l += len[i++]; const p = r[i], q = r[(i + 1) % n], t = len[i] ? Math.min(1, (s - l) / len[i]) : 0; out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    return out.map((p, i) => { const a = out[(i + m - 2) % m], b = out[(i + 2) % m], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [...p, y / l, -x / l]; });
  }
  // Swaps stretches of !v shorter than min points, so a stray pixel doesn't break the line.
  function settle(on, v, min) { const n = on.length, s = on.indexOf(v); if (s < 0) return; for (let i = 1, from = 0; i <= n; i++) { const j = (s + i) % n; if (on[j] !== v) from ||= i; else if (from) { if (i - from < min) for (let k = from; k < i; k++) on[(s + k) % n] = v; from = 0; } } }
  // The stretches of a piece's outline that nothing covers. Edges along the side of the picture are left out.
  function edges(D, p) {
    if (p.edges) return p.edges; const t = 1.3 * D.mm, e = D.mm; p.edges = [];
    for (const r of p.rings) {
      const l = even(r), n = l.length, on = l.map(([x, y, a, b]) => x > e && y > e && x < D.W - e && y < D.H - e && D.at(x + a * t, y + b * t) === p); settle(on, true, 4); settle(on, false, 5);
      if (!on.includes(false)) { p.edges.push({ l, closed: true }); continue; } const s = on.indexOf(false); let run = null;
      for (let i = 1; i <= n; i++) { const j = (s + i) % n; if (on[j]) (run ||= []).push(l[j]); else if (run) { p.edges.push({ l: run }); run = null; } }
    }
    return p.edges;
  }
  // A line some way inside the edge. Where it would come too near another part of the outline, as in a sharp tip, it takes the short way.
  function inset(p, { l, closed }, d) {
    const grid = new Map(), key = (x, y) => Math.floor(y / d) * 100003 + Math.floor(x / d); for (const e of p.edges) for (const q of e.l) { const k = key(q[0], q[1]); (grid.get(k) || grid.set(k, []).get(k)).push(q); }
    const free = (x, y) => { for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) for (const q of grid.get(key(x + u * d, y + v * d)) || []) if (Math.hypot(q[0] - x, q[1] - y) < d * .9) return false; return true; };
    const pts = l.map(([x, y, a, b]) => [x + a * d, y + b * d]).filter(q => free(...q)), out = []; if (closed && pts.length) pts.push(pts[0]); let run = [];
    for (const q of pts) { const a = run.at(-1); if (a && Math.hypot(q[0] - a[0], q[1] - a[1]) > 2) { out.push(run); run = []; } run.push(q); } out.push(run); return out.filter(r => r.length > 2);
  }
  // Cuts a line into stitches.
  function dashes(line, on, off) {
    const out = []; let run = [line[0]], left = on, sew = true;
    for (let i = 1; i < line.length; i++) { let a = line[i - 1]; const b = line[i]; for (let l = Math.hypot(b[0] - a[0], b[1] - a[1]); l > 0;) { const s = Math.min(l, left), t = s / l; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; l -= s; left -= s; if (sew) run.push(a); if (left <= 1e-9) { if (sew) out.push(run); sew = !sew; left = sew ? on : off; run = [a]; } } }
    if (sew && run.length > 1) out.push(run); return out;
  }
  // The thread as lines. wide: how far zigzag, satin and blanket stitches reach.
  function marks(D, p, kind, wide) {
    const deep = Math.min(wide - .4, Math.max(.8, p.r * .9)), all = edges(D, p); if (kind === 'none') return [];
    return all.flatMap(e => {
      const { l, closed } = e, at = (i, d) => { const [x, y, a, b] = l[i % l.length]; return [x + a * d, y + b * d]; }, every = mm => { const n = l.length - (closed ? 0 : 1), k = Math.max(1, Math.round(n * GAP / mm)); return Array.from({ length: k + 1 }, (_, i) => Math.round(n * i / k)); };
      if (kind === 'straight') return inset(p, e, Math.min(1.5, Math.max(.5, p.r * .45))).flatMap(r => dashes(r, 2.4, .7));
      if (kind === 'blanket') return [[...l.map(([x, y]) => [x, y]), ...(closed ? [at(0, 0)] : [])], ...every(Math.max(2, wide)).slice(0, closed ? -1 : undefined).map(i => [at(i, 0), at(i, deep)])];
      return [every(kind === 'satin' ? GAP : 1.3).map((i, k) => at(i, k % 2 ? deep : -.4))];
    });
  }
  return { marks, edges, NAMES, WIDE };
})();
