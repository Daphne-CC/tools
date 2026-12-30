// The vector drawing -> fabric pieces to cut, in millimetres from the top left of the picture.
const Pieces = (() => {
  const { distance } = Trace, { inside } = Vector, bounds = Shapes.bounds, FINE = { smooth: .6, tol: .3, corner: 50 * Math.PI / 180 };
  const letter = k => k < 26 ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[k] : 'A' + letter(k - 26);
  // Adds points so none are more than 2 mm apart.
  const dense = r => r.flatMap((p, i) => { const q = r[(i + 1) % r.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2) || 1; return Array.from({ length: n }, (_, j) => [p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n]); });
  // Splits a ring into the runs of points where test is true. Runs shorter than min are left out.
  function runs(r, test, min) {
    const n = r.length, on = r.map(test); if (on.every(Boolean)) return [[...r, r[0]]]; const s = on.indexOf(false), out = []; let run = null;
    for (let i = 1; i <= n; i++) { const j = (s + i) % n; if (on[j]) (run ||= []).push(r[j]); else if (run) { out.push(run); run = null; } }
    return out.filter(p => p.reduce((l, q, i) => i ? l + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0) > min);
  }
  const beside = (i, w) => [i - 1, i + 1, i - w, i + w];

  // ---------- build ----------
  // doc: the drawing (see app.js), mm: size of a picture pixel, tuck: how far pieces run under the ones on top
  function build(doc, mm, tuck = 6) {
    const { w, h } = doc, T = tuck / mm, fab = id => doc.fabs.find(f => f.id === id), top = new Int32Array(w * h), all = [];
    for (const s of doc.shapes) {
      const f = fab(s.fab); if (f.off || s.fab === doc.bg) continue; const b = Shapes.whole(bounds(s.rings), 0), box = [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(w, b[2]), Math.min(h, b[3])]; if (box[2] <= box[0] || box[3] <= box[1]) continue;
      const v = Shapes.field([s], box), bw = box[2] - box[0], n = all.length + 1;
      for (let i = 0; i < v.length; i++) if (v[i] > .5) { const j = (((i / bw) | 0) + box[1]) * w + i % bw + box[0]; top[j] = n; }
      all.push({ shape: s, fab: f, n, box, f: v, cut: b.some((q, i) => q !== box[i]) });
    }
    const shown = new Int32Array(all.length + 1), body = []; for (let i = 0; i < top.length; i++) { const n = top[i]; if (n) { shown[n]++; const x = i % w, y = (i - x) / w; const b = body[n] ||= []; if (!b.length) b.push(x, y, x, y); else { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } } }
    const live = all.filter(p => shown[p.n] > 8), used = [...new Set(live.map(p => p.shape.layer))].sort((a, b) => a - b), layers = [];
    // Layers are lettered from the bottom, A first. A layer with several fabrics has an entry for each, under the same letter.
    used.forEach((v, k) => [...new Set(live.filter(p => p.shape.layer === v).map(p => p.fab))].forEach((f, i) => layers.push({ k, v, letter: letter(k), key: letter(k) + (i ? `-${i + 1}` : ''), fab: f, name: f.name, hex: f.hex })));
    for (const p of live) {
      p.layer = layers.find(l => l.v === p.shape.layer && l.fab === p.fab); const G = Math.ceil(2 * T) + 3, box = [Math.max(0, p.box[0] - G), Math.max(0, p.box[1] - G), Math.min(w, p.box[2] + G), Math.min(h, p.box[3] + G)], bw = box[2] - box[0], bh = box[3] - box[1], pw = p.box[2] - p.box[0], f = new Float32Array(bw * bh);
      for (let i = 0; i < p.f.length; i++) f[(((i / pw) | 0) + p.box[1] - box[1]) * bw + i % pw + p.box[0] - box[0]] = p.f[i]; const m = Uint8Array.from(f, v => v > .5 ? 1 : 0), { d } = distance(m, bw, bh); let grown = false;
      const under = i => top[(((i / bw) | 0) + box[1]) * w + i % bw + box[0]] > p.n; if (T > 0) for (let i = 0; i < f.length; i++) if (!m[i] && d[i] <= T && under(i)) { f[i] = 1; grown = true; }
      if (grown) { // evens out slits and steps in the edges that end up hidden
        const out = distance(Uint8Array.from(f, v => v > .5 ? 1 : 0), bw, bh).d, back = distance(Uint8Array.from(out, v => v > T ? 1 : 0), bw, bh).d; for (let i = 0; i < f.length; i++) if (f[i] <= .5 && back[i] > T && under(i)) f[i] = 1;
      }
      if (grown) for (let i = bw; i < f.length - bw; i++) if (m[i] && beside(i, bw).some(j => !m[j] && f[j] === 1)) f[i] = 1;
      const big = ([x, y]) => [x * mm, y * mm], rings = grown || p.cut ? Shapes.outlines(f, bw, bh, box[0], box[1], FINE, 6, null, p.shape.rings)[0] || p.shape.rings : p.shape.rings;
      p.rings = rings.map(r => Vector.flat(Vector.map(r, big).curve)); p.box = box; p.f = f; const b = body[p.n]; p.w = (b[2] - b[0] + 1) * mm; p.h = (b[3] - b[1] + 1) * mm; p.cx = (b[0] + b[2]) * mm / 2; p.cy = (b[1] + b[3]) * mm / 2; p.r = 0; p.x = p.cx; p.y = p.cy;
    }
    const last = {}, pieces = layers.flatMap(l => { const mine = live.filter(p => p.layer === l).sort((p, q) => Math.round(p.cy / 25) - Math.round(q.cy / 25) || p.cx - q.cx); mine.forEach(p => p.id = l.letter + (last[l.k] = (last[l.k] || 0) + 1)); return mine; });
    // the roomiest visible spot of each piece, for its number
    const edge = new Uint8Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) edge[i] = !x || !y || x === w - 1 || y === h - 1 || beside(i, w).some(j => top[j] !== top[i]) ? 1 : 0;
    const room = distance(edge, w, h).d; for (let i = 0; i < top.length; i++) if (top[i]) { const p = all[top[i] - 1]; if ((room[i] + .5) * mm > p.r) { p.r = (room[i] + .5) * mm; p.x = (i % w + .5) * mm; p.y = (((i / w) | 0) + .5) * mm; } }
    const at = (x, y) => { const u = Math.floor(x / mm), v = Math.floor(y / mm); return u >= 0 && v >= 0 && u < w && v < h ? top[v * w + u] : 0; };
    pieces.forEach(p => { p.hidden = p.rings.flatMap(r => runs(dense(r), ([x, y]) => at(x, y) > p.n, 3)); p.tiny = Math.min(p.w, p.h) < 10 || p.r < 2; });
    return { w, h, mm, W: w * mm, H: h * mm, back: fab(doc.bg).hex, ground: fab(doc.bg).name, pieces, layers, top, at: (x, y) => { const p = all[at(x, y) - 1]; return p && p.id ? p : null; } };
  }

  // ---------- templates ----------
  // What to cut. Iron-on: mirrored, and running past the edge of the shape below so it can be trimmed flush. Turned edge: with seam allowance.
  function templates(D, method, over = 3.5, seam = 6) {
    const { w, h, mm } = D, grow = method === 'fusible' ? over : method === 'turned' ? seam : 0, R = grow / mm + .5;
    return D.pieces.map(p => {
      let cut = p.rings, trim = []; const pw = p.box[2] - p.box[0], under = method === 'fusible' ? bases(D, p) : [];
      if (method === 'turned' || under.length) {
        const G = Math.ceil(grow / mm) + 2, x0 = p.box[0] - G, y0 = p.box[1] - G, W = pw + 2 * G, H = p.box[3] - p.box[1] + 2 * G, c = new Float32Array(W * H), m = new Uint8Array(W * H), base = new Uint8Array(W * H); let past = false;
        p.f.forEach((v, i) => { const j = (((i / pw) | 0) + G) * W + i % pw + G; c[j] = v; if (v > .5) m[j] = 1; }); const { d, near } = distance(m, W, H);
        for (const q of under) { const qw = q.box[2] - q.box[0]; for (let y = Math.max(0, q.box[1] - y0); y < Math.min(H, q.box[3] - y0); y++) for (let x = Math.max(0, q.box[0] - x0); x < Math.min(W, q.box[2] - x0); x++) if (q.f[(y + y0 - q.box[1]) * qw + x + x0 - q.box[0]] > .5) base[y * W + x] = 1; }
        const off = under.length ? distance(base, W, H).d : null;
        for (let i = 0; i < c.length; i++) if (!m[i] && d[i] < R + 1) { const x = i % W + x0, y = ((i / W) | 0) + y0; if (method === 'turned' || (x >= 0 && y >= 0 && x < w && y < h && !base[i] && off[near[i]] < 2)) { c[i] = Math.max(c[i], Math.min(1, R + .5 - d[i])); past = true; } }
        for (let i = W; i < c.length - W; i++) if (m[i] && beside(i, W).some(j => !m[j] && c[j] > .5)) c[i] = 1;
        if (past) {
          const got = Shapes.outlines(c, W, H, x0, y0, FINE)[0]; if (got) cut = got.map(r => Vector.flat(Vector.map(r, ([x, y]) => [x * mm, y * mm]).curve));
          // the dashed line follows the finished edge wherever the cut edge runs outside it
          const on = (x, y) => { const u = Math.floor(x / mm) - x0, v = Math.floor(y / mm) - y0; return u < 0 || v < 0 || u >= W || v >= H ? 99 : off[v * W + u]; }, t = 2.2 * mm;
          trim = method === 'turned' ? p.rings.map(r => [...r, r[0]]) : p.rings.map(dense).flatMap(r => { const n = r.length; return runs(r, (q, i) => { const a = r[(i + n - 1) % n], z = r[(i + 1) % n], dx = z[0] - a[0], dy = z[1] - a[1], l = Math.hypot(dx, dy) || 1, x = -dy / l * t, y = dx / l * t; return q[0] + x > 0 && q[1] + y > 0 && q[0] + x < D.W && q[1] + y < D.H && on(q[0] + x, q[1] + y) > 0 && on(q[0], q[1]) < 2; }, 3); });
        }
      }
      const f = method === 'fusible' ? ([x, y]) => [-x, y] : q => q, moved = cut.map(r => Vector.map(r, f)), [x0, y0, x1, y1] = bounds(moved), home = ([x, y]) => [x - x0, y - y0];
      return { id: p.id, layer: p.layer, w: x1 - x0, h: y1 - y0, rings: moved.map(r => Vector.map(r, home)), trim: trim.map(r => r.map(f).map(home)), tag: home(f([p.x, p.y])), r: p.r };
    });
  }
  // The lower pieces that most of this one lies on.
  function bases(D, p) {
    const pw = p.box[2] - p.box[0], spots = []; for (let i = 0; i < p.f.length; i += 3) if (p.f[i] > .5) spots.push([i % pw + p.box[0], ((i / pw) | 0) + p.box[1]]);
    return D.pieces.filter(q => { if (q.layer.k >= p.layer.k || q.n > p.n || q.box[0] > p.box[2] || q.box[2] < p.box[0] || q.box[1] > p.box[3] || q.box[3] < p.box[1]) return false; const qw = q.box[2] - q.box[0]; let n = 0; for (const [x, y] of spots) if (x >= q.box[0] && y >= q.box[1] && x < q.box[2] && y < q.box[3] && q.f[(y - q.box[1]) * qw + x - q.box[0]] > .5) n++; return n > spots.length / 2; });
  }
  return { build, templates, bounds: r => bounds([r]), inside, letter };
})();
