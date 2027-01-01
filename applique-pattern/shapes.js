// The vector drawing. A shape is { id, fab: its fabric, layer, rings: [outline, ...holes] }, in picture pixels, and is never changed in place.
// layer is any number, higher ones lie on top. Traced shapes also have at: one pixel in each colour area they were made from.
// Shapes are listed bottom first and may run underneath each other. Joining and brushing work on a small picture of the shape, which is then traced again.
const Shapes = (() => {
  const { distance, areas } = Trace, { area, inside } = Vector; let count = 0;
  const make = ({ fab, layer }, rings) => ({ id: ++count, fab, layer, rings }), bounds = rings => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const r of rings) for (const [x, y] of r) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
  const together = list => list.map(s => bounds(s.rings)).reduce((p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]);
  const paths = new WeakMap(), path = rings => { let p = paths.get(rings); if (!p) { p = new Path2D(); rings.forEach(r => { Vector.walk(r, (...q) => p.moveTo(...q), (...q) => p.lineTo(...q), (...q) => p.bezierCurveTo(...q)); p.closePath(); }); paths.set(rings, p); } return p; };
  const map = (s, f) => ({ ...s, rings: s.rings.map(r => Vector.flat(Vector.map(r, f).curve)) }), has = (s, p) => s.rings.reduce((c, r) => inside(p, r) !== c, false);

  // ---------- from areas to shapes ----------
  // f holds 0 to 1 for each pixel of a box: how much of that pixel is inside. Every separate outline becomes a list of rings.
  // net: the pixel edges traced so far. Shapes given the same net use one and the same curve wherever their edges meet.
  // from: rings this was made from. Edges that didn't change keep their exact old line, so they still match the shapes beside them.
  function outlines(f, bw, bh, ox, oy, o, minSize = 6, net = null, from = null) {
    const P = 2, W = bw + 2 * P, H = bh + 2 * P, g = new Float32Array(W * H); for (let y = 0; y < bh; y++) g.set(f.subarray(y * bw, y * bw + bw), (y + P) * W + P);
    const all = Vector.rings(g, W, H), place = ([x, y]) => [x - P + ox + .5, y - P + oy + .5], key = ([x, y, down]) => ((y - P + oy + 8) * 65536 + x - P + ox + 8) * 2 + down, done = r => Vector.flat(from ? Vector.reuse(r.map(place), o, from.map(q => q.curve)) : net ? Vector.follow(Object.assign(r.map(place), { on: r.on }), o, net, key) : Vector.map(Object.assign([], { curve: Vector.trace(r, o) }), place).curve);
    const outer = all.filter(r => area(r) < -minSize).sort((a, b) => area(b) - area(a)), out = outer.map(r => [r]); // smallest first, so a hole goes to the outline right around it
    all.filter(r => area(r) > minSize).forEach(h => out.find(r => inside(h[0], r[0]))?.push(h)); return out.reverse().map(r => r.map(done));
  }
  // How much of an edge pixel belongs to its own colour. Pictures blend colours along edges, so the mix shows where in the pixel the edge runs.
  function share(a, raw, src, i, j) {
    const p = src[a[i]], q = src[a[j]]; if (!p || !q) return 1; const x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], l = x * x + y * y + z * z; if (l < 400) return 1;
    return Math.max(.501, Math.min(1, 1 - ((raw[i * 4] - p[0]) * x + (raw[i * 4 + 1] - p[1]) * y + (raw[i * 4 + 2] - p[2]) * z) / l));
  }
  // The outline a string pulled tight around the points would make.
  function hull(pts) {
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const half = l => { const o = []; for (const p of l) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (p[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (p[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
    return [...half(pts), ...half([...pts].reverse())];
  }
  // a: label map, raw: the picture's pixels, list: colours bottom first, bg: background, o: tracing options
  // whole: aim for few, large shapes that lie on each other. Shapes on top leave no holes below, and hidden parts are filled in simply.
  // moves: areas put in another layer by hand, [{ i: a pixel in it, col: its colour, by: a colour, off }], meaning `off` above that colour's own layer
  function fromLabels({ w, h, a, raw, list, bg, o, whole, moves = [] }) {
    const LAP = Math.max(2.5, 1.5 + o.smooth * .5), RIM = Math.max(1.8, Math.min(2.6, 1.2 + o.smooth * .3)), net = new Map(); // how far shapes run under the ones on top, and how far inside them hidden edges stay. Smoother edges wander more
    const N = w * h, live = list.filter(l => l.id !== bg && !l.off), rank = new Int16Array(256).fill(-1), src = {}, out = []; live.forEach((l, i) => rank[l.id] = i); list.forEach(l => src[l.id] = Trace.rgb(l.src));
    const seen = areas(a, w, h, -1), frame = list.find(l => l.off && l.id !== bg), z = seen.list.map(c => !c ? -1 : frame && c.val === frame.id ? -.5 : rank[c.val]), near = (i, x) => [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter(j => j >= 0 && j < N);
    // body: what each colour covers, its own areas plus colours that lie on it
    const bodies = live.map((l, k) => {
      const covers = new Uint8Array(256), add = t => t.under.forEach(id => { if (rank[id] > k && !covers[id]) { covers[id] = 1; add(live[rank[id]]); } }); add(l);
      const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = a[i] === l.id || covers[a[i]] ? 1 : 0; return only(m, i => a[i] === l.id);
    });
    // keeps the parts of m that have a pixel where test is true
    function only(m, test) { const { id, list } = areas(m, w, h, 0), own = new Uint8Array(list.length); for (let i = 0; i < N; i++) if (id[i] && test(i)) own[id[i]] = 1; for (let i = 0; i < N; i++) m[i] = own[id[i]]; return m; }
    const part = new Uint8Array(seen.list.length); // areas that are only a glimpse of a larger base, like the yellow between a bee's stripes
    if (whole) bodies.forEach((m, k) => { const { id } = areas(m, w, h, 0), on = {}; for (let i = 0; i < N; i++) if (a[i] === live[k].id) (on[id[i]] ||= new Set()).add(seen.id[i]); for (const q of Object.values(on)) if (q.size > 1) q.forEach(n => part[n] = 1); });
    // An area of a lower colour that sits inside a shape, like an eye, is lifted on top of it.
    if (whole) bodies.forEach((m, k) => {
      const out = areas(m, w, h, 1), shut = out.list.map(c => c && c.x0 > 0 && c.y0 > 0 && c.x1 < w - 1 && c.y1 < h - 1), touch = new Float64Array(z.length), edge = new Float64Array(z.length), lift = new Uint8Array(z.length); let some = false;
      for (let i = 0; i < N; i++) if (out.id[i]) { if (z[seen.id[i]] < 0) shut[out.id[i]] = false; for (const j of near(i, i % w)) if (seen.id[j] !== seen.id[i]) { edge[seen.id[i]]++; if (m[j]) touch[seen.id[i]]++; } }
      for (let i = 0; i < N; i++) { const n = seen.id[i]; if (out.id[i] && z[n] >= 0 && z[n] < k + .5 && (shut[out.id[i]] || (!part[n] && touch[n] > .8 * edge[n]))) { lift[n] = 1; some = true; } } if (!some) return;
      // Halves of one thing with something across the middle, like an eye behind its pupil, stay under it and become one piece.
      const R = .035 * Math.max(w, h); seen.list.forEach((c, n) => { if (lift[n] && z[n] !== rank[c.val] && seen.list.some((q, m) => q && m !== n && q.val === c.val && q.x0 < c.x1 + R && q.x1 > c.x0 - R && q.y0 < c.y1 + R && q.y1 > c.y0 - R)) lift[n] = 0; });
      // but not when it is a glimpse of a larger shape that carries on close by, like a star seen between toes
      for (const l of live) {
        const t = new Uint8Array(N); let any = false, mine = false; for (let i = 0; i < N; i++) if (a[i] === l.id) { if (lift[seen.id[i]]) mine = true; else { t[i] = 1; any = true; } } if (!any || !mine) continue;
        const { d } = distance(t, w, h), least = {}; for (let i = 0; i < N; i++) { const n = seen.id[i]; if (lift[n] && a[i] === l.id) least[n] = Math.min(least[n] ?? Infinity, d[i]); } for (const n in least) if (least[n] < R) lift[n] = 0;
      }
      for (let i = 0; i < N; i++) if (lift[seen.id[i]]) { m[i] = 1; z[seen.id[i]] = k + .5; }
    });
    const spots = []; { const e = new Uint8Array(N); for (let i = 0; i < N; i++) { const x = i % w; e[i] = !x || x === w - 1 || i < w || i >= N - w || a[i - 1] !== a[i] || a[i + 1] !== a[i] || a[i - w] !== a[i] || a[i + w] !== a[i] ? 1 : 0; } const { d } = distance(e, w, h); for (let i = 0; i < N; i++) { const n = seen.id[i]; if (!(d[spots[n]] >= d[i])) spots[n] = i; } }
    const moved = new Set(); for (const m of moves) { const n = seen.id[m.i], k = rank[m.by]; if (a[m.i] === m.col && k >= 0 && z[n] > -.5) { z[n] = k + m.off; moved.add(n); } }
    if (moved.size) bodies.forEach((m, k) => { // what was moved onto a shape and lies all but inside it leaves no hole
      const touch = {}, edge = {}; for (let i = 0; i < N; i++) { const n = seen.id[i]; if (moved.has(n) && z[n] > k && a[i] !== live[k].id) for (const j of near(i, i % w)) if (seen.id[j] !== n) { edge[n] = (edge[n] || 0) + 1; if (m[j]) touch[n] = (touch[n] || 0) + 1; } }
      for (let i = 0; i < N; i++) if (touch[seen.id[i]] > .8 * edge[seen.id[i]]) m[i] = 1;
    });
    const top = new Float32Array(N); for (let i = 0; i < N; i++) top[i] = z[seen.id[i]];
    const jobs = live.flatMap((l, k) => [...new Set(seen.list.flatMap((c, n) => c && c.val === l.id ? [z[n]] : []))].map(v => ({ l, k, v, m: v === k || seen.list.some((c, n) => c && c.val === l.id && z[n] === v && moved.has(n)) ? only(Uint8Array.from(top, (t, i) => bodies[k][i] && t > v || (t === v && a[i] === l.id) ? 1 : 0), i => a[i] === l.id && top[i] === v) : Uint8Array.from(top, (t, i) => t === v && a[i] === l.id ? 1 : 0) }))).sort((p, q) => p.v - q.v);
    if (frame) jobs.unshift({ l: frame, v: -.5, m: Uint8Array.from(a, q => q === frame.id ? 1 : 0) });
    for (const { l, v, m: kept } of jobs) {
      net.layer = v;
      const { id, list: found } = areas(kept, w, h, 0), body = id.slice(), { d, near: to } = distance(kept, w, h); if (whole && l !== frame) behind(id, found, body, d, to, v, kept);
      for (let i = 0; i < N; i++) if (!body[i] && d[i] <= LAP && top[i] > v) body[i] = body[to[i]];
      const rim = distance(Uint8Array.from(top, (t, i) => t <= v && !kept[i] ? 1 : 0), w, h).d; for (let i = 0; i < N; i++) if (top[i] > v && !kept[i] && rim[i] < RIM) body[i] = 0; // hidden edges stay just inside the shape on top
      const box = [], from = []; for (let i = 0; i < N; i++) { const n = body[i]; if (!n) continue; if (spots[seen.id[i]] === i && a[i] === l.id && top[i] === v) (from[n] ||= []).push(i); const x = i % w, y = (i - x) / w, b = box[n] ||= [x, y, x, y]; if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
      box.forEach((b, n) => {
        const x0 = Math.max(0, b[0] - 4), y0 = Math.max(0, b[1] - 4), x1 = Math.min(w - 1, b[2] + 4), y1 = Math.min(h - 1, b[3] + 4), bw = x1 - x0 + 1, bh = y1 - y0 + 1, f = new Float32Array(bw * bh);
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
          const u = x + x0, i = (y + y0) * w + u, mine = body[i] === n; if (mine && !kept[i]) { f[y * bw + x] = 1; continue; } let t = mine ? 1 : 0;
          for (const j of near(i, u)) if ((body[j] === n) !== mine && (mine || kept[j])) { const s = share(a, raw, src, i, j); t = mine ? Math.min(t, s) : Math.max(t, 1 - s); }
          f[y * bw + x] = t;
        }
        outlines(f, bw, bh, x0, y0, o, 6, net).forEach(r => out.push({ ...make({ fab: l.id, layer: v }, r), at: from[n] || [] }));
      });
    }
    return out;

    // Fills in what shapes on top hide: areas of one shape are joined, and its missing parts drawn as a string pulled tight around it.
    function behind(id, found, body, d, to, v, kept) {
      const group = found.map((c, n) => n), root = n => { while (group[n] !== n) n = group[n]; return n; }, size = found.map(c => c ? Math.sqrt((c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1)) : 0);
      const free = new Uint8Array(N); let hides = false; for (let i = 0; i < N; i++) if (!kept[i]) { if (top[i] > v) hides = true; else free[i] = 1; } if (!hides) return;
      for (let i = 0; i < N - w; i++) if (top[i] > v && !kept[i]) for (const j of [i + 1, i + w]) {
        const p = to[i], q = to[j]; if (p < 0 || q < 0) continue; const n = root(id[p]), m = root(id[q]); if (n === m) continue; const x = p % w, y = (p - x) / w, dx = q % w - x, dy = ((q / w) | 0) - y, len = Math.hypot(dx, dy); if (len > Math.max(.6 * Math.max(size[id[p]], size[id[q]]), 1.2 * Math.min(size[id[p]], size[id[q]]))) continue;
        let on = 0; for (let t = 1; t < len; t++) if (top[Math.round(y + dy * t / len) * w + Math.round(x + dx * t / len)] > v) on++; if (on >= .9 * (Math.ceil(len) - 1)) group[n] = m;
      }
      const pts = {}; for (let y = 0; y < h; y++) for (let x = 0, last = 0; x < w; x++) { const i = y * w + x, n = id[i], next = x < w - 1 ? id[i + 1] : 0; if (n && n !== last) (pts[root(n)] ||= []).push([x, y]); if (n && n !== next) (pts[root(n)] ||= []).push([x, y]); last = n; }
      // The missing part spreads out from the middle of what shows, and stops where the picture shows something else in the way. So the points of a star carry on under what covers them.
      const open = distance(free, w, h).d, gap = Math.max(LAP + 1, .009 * Math.max(w, h)), mid = {}; for (let i = 0; i < N; i++) { body[i] = id[i] ? root(id[i]) : 0; if (body[i] && !(open[mid[body[i]]] >= open[i])) mid[body[i]] = i; }
      for (const g in pts) {
        const n = +g, ring = hull(pts[g]); if (ring.length < 3) continue; const [x0, y0, x1, y1] = bounds([ring]), bw = x1 - x0 + 3, bh = y1 - y0 + 3, at = i => ((i / bw | 0) + y0 - 1) * w + i % bw + x0 - 1, cx = mid[n] % w, cy = (mid[n] / w) | 0;
        const clear = (x, y) => { const l = Math.ceil(Math.hypot(x - cx, y - cy)); for (let t = 1; t < l; t++) if (free[Math.round(cy + (y - cy) * t / l) * w + Math.round(cx + (x - cx) * t / l)]) return false; return true; };
        const spread = seen => {
          const t = new Uint8Array(bw * bh);
          for (let y = y0; y <= y1; y++) { let l = Infinity, r = -Infinity; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; if ((p[1] - y) * (q[1] - y) > 0) return; for (const x of p[1] === q[1] ? [p[0], q[0]] : [p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])]) { l = Math.min(l, x); r = Math.max(r, x); } }); for (let x = Math.ceil(l); x <= r; x++) { const i = y * w + x; if (body[i] === n || (!body[i] && top[i] > v && open[i] > Math.min(gap, RIM + d[i] * .5) && (!seen || clear(x, y)))) t[(y - y0 + 1) * bw + x - x0 + 1] = 1; } }
          // takes thin slivers off the filled part, then keeps what is attached
          const R = gap * .6, inner = distance(t.map(q => 1 - q), bw, bh).d, core = distance(Uint8Array.from(inner, q => q > R ? 1 : 0), bw, bh).d, r = areas(t.map((q, i) => q && (d[at(i)] < R || core[i] <= R) ? 1 : 0), bw, bh, 0), own = new Set(); for (let i = 0; i < t.length; i++) if (r.id[i] && body[at(i)] === n) own.add(r.id[i]);
          return { r, own };
        };
        let got = spread(true); if (got.own.size > 1) { const more = spread(false); if (more.own.size < got.own.size) got = more; }
        for (let i = 0; i < got.r.id.length; i++) if (got.own.has(got.r.id[i])) body[at(i)] = n;
      }
    }
  }

  // ---------- small pictures of shapes ----------
  const pad = document.createElement('canvas'), ink = pad.getContext('2d', { willReadFrequently: true });
  // How much of each pixel in the box is covered. box: [x0, y0, x1, y1] in whole pixels, x1 and y1 not included. extra draws more on top.
  function field(list, box, extra) {
    const w = box[2] - box[0], h = box[3] - box[1], f = new Float32Array(w * h); if (pad.width < w || pad.height < h) { pad.width = Math.max(w, pad.width); pad.height = Math.max(h, pad.height); }
    ink.setTransform(1, 0, 0, 1, 0, 0); ink.globalCompositeOperation = 'source-over'; ink.clearRect(0, 0, w, h); ink.translate(-box[0], -box[1]); ink.fillStyle = ink.strokeStyle = '#000'; list.forEach(s => ink.fill(path(s.rings), 'evenodd')); if (extra) extra(ink);
    const p = ink.getImageData(0, 0, w, h).data; for (let i = 0; i < f.length; i++) f[i] = p[i * 4 + 3] / 255; return f;
  }
  const whole = ([a, b, c, d], m = 2) => [Math.floor(a) - m, Math.floor(b) - m, Math.ceil(c) + m, Math.ceil(d) + m], FINE = { smooth: .5, tol: .3, corner: 50 * Math.PI / 180 };
  const trace = (f, box, like, from = []) => outlines(f, box[2] - box[0], box[3] - box[1], box[0], box[1], FINE, 60, null, from.flatMap(s => s.rings)).map(r => make(like, r));

  // ---------- edit ----------
  // A stroke that adds to or erases from a shape. Returns the shapes it becomes: none, one, or several if it was cut apart.
  function brush(s, pts, r, erase, like = s) {
    const reach = pts.reduce((b, [x, y]) => [Math.min(b[0], x - r), Math.min(b[1], y - r), Math.max(b[2], x + r), Math.max(b[3], y + r)], [Infinity, Infinity, -Infinity, -Infinity]), b = s ? bounds(s.rings) : reach;
    if (erase && (reach[0] > b[2] || reach[2] < b[0] || reach[1] > b[3] || reach[3] < b[1])) return [s];
    const box = whole(erase ? b : [Math.min(b[0], reach[0]), Math.min(b[1], reach[1]), Math.max(b[2], reach[2]), Math.max(b[3], reach[3])]);
    const f = field(s ? [s] : [], box, g => { g.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 2 * r; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineTo(...pts.at(-1)); g.stroke(); });
    return trace(f, box, like, s ? [s] : []);
  }
  // Makes one shape of several. Parts that don't touch are bridged where a shape higher up hides the join. Returns null if they can't be reached.
  function join(list, picked) {
    const box = whole(together(picked), 4), w = box[2] - box[0], h = box[3] - box[1], f = field(picked, box), m = Uint8Array.from(f, v => v > .5 ? 1 : 0), top = Math.max(...picked.map(s => list.indexOf(s))), parts = m => areas(m, w, h, 0).list.length - 1;
    if (parts(m) > 1) {
      const over = field(list.slice(top + 1).filter(s => { const b = bounds(s.rings); return b[2] > box[0] && b[0] < box[2] && b[3] > box[1] && b[1] < box[3]; }), box), out = distance(m, w, h).d; let good = null;
      for (let r = 4; r < Math.max(w, h); r *= 1.6) { const back = distance(Uint8Array.from(out, v => v > r ? 1 : 0), w, h).d, t = m.map((v, i) => v || (back[i] > r && over[i] > .5) ? 1 : 0); if (parts(t) === 1) { good = t; break; } }
      if (!good) return null; good.forEach((v, i) => { if (v && !m[i]) f[i] = 1; }); for (let i = w; i < f.length - w; i++) if (m[i] && [i - 1, i + 1, i - w, i + w].some(j => good[j] && !m[j])) f[i] = 1;
    }
    return trace(f, box, picked.at(-1), picked)[0] || null;
  }
  // Which shape shows at every pixel: its place in the list plus one, or 0 for the background.
  function visible(list, w, h) {
    const top = new Int32Array(w * h); list.forEach((s, n) => { const b = whole(bounds(s.rings), 0), box = [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(w, b[2]), Math.min(h, b[3])]; if (box[2] <= box[0] || box[3] <= box[1]) return; const f = field([s], box), bw = box[2] - box[0]; for (let i = 0; i < f.length; i++) if (f[i] > .5) top[(((i / bw) | 0) + box[1]) * w + i % bw + box[0]] = n + 1; }); return top;
  }
  // Removes a shape and lets the neighbour it touches most grow into its place.
  function blend(list, s, w, h) {
    const n = list.indexOf(s) + 1, top = visible(list, w, h), votes = {}, box = whole(bounds(s.rings), 1), rest = list.filter(t => t !== s);
    for (let y = Math.max(1, box[1]); y < Math.min(h - 1, box[3]); y++) for (let x = Math.max(1, box[0]); x < Math.min(w - 1, box[2]); x++) { const i = y * w + x; if (top[i] === n) for (const j of [i - 1, i + 1, i - w, i + w]) if (top[j] !== n) votes[top[j]] = (votes[top[j]] || 0) + 1; }
    const best = Object.keys(votes).sort((p, q) => votes[q] - votes[p])[0], t = list[best - 1]; if (!t) return rest; const all = whole(together([s, t])), f = field([s, t], all, g => { g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(path(s.rings)); }), grown = trace(f, all, t, [t, s])[0]; // the thin line closes the seam between them
    return grown ? rest.map(q => q === t ? { ...grown, id: t.id } : q) : rest;
  }

  // ---------- pencil and smooth ----------
  // Tidies an outline that crosses itself. Returns the shapes it becomes, the first one with the same id.
  function clean(s) { if (!s.rings.some(Vector.crosses)) return [s]; const box = whole(bounds(s.rings)), got = trace(field([], box, g => g.fill(path(s.rings))), box, s, [s]); return got.length ? got.map((q, i) => i ? q : { ...s, rings: q.rings }) : [s]; }
  // Puts one redrawn stretch into the list. linked: shapes that share the edge follow it.
  function redrawn(list, s, ring, done, linked) {
    const b = bounds([Vector.flat(done.old)]), put = (q, i, c) => ({ ...q, rings: q.rings.map((r, k) => k === i ? Vector.flat(c) : r) });
    return list.flatMap(q => {
      if (q.id === s.id) return clean(put(q, ring, done.curve)); if (!linked) return [q]; const a = bounds(q.rings); if (a[0] > b[2] + 1 || a[2] < b[0] - 1 || a[1] > b[3] + 1 || a[3] < b[1] - 1) return [q];
      let t = q; q.rings.forEach((r, i) => { const c = Vector.tag(r.curve, done); if (c !== r.curve) t = put(t, i, c); }); return t === q ? [q] : clean(t);
    });
  }
  const gap = (r, p) => { let m = Infinity; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); m = Math.min(m, Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t)); } return m; };
  // Redraws part of the outline of s. Returns the new list, or how many ends of the line (0 or 1) were on the outline, within reach.
  function pencil(list, s, pts, o, reach, linked) {
    let ring = -1, least = Infinity, ends = 0; s.rings.forEach((r, i) => { const a = gap(r, pts[0]), b = gap(r, pts.at(-1)); ends = Math.max(ends, (a < reach) + (b < reach)); if (a < reach && b < reach && a + b < least) { least = a + b; ring = i; } });
    return ring < 0 ? Math.min(ends, 1) : redrawn(list, s, ring, Vector.pencil(s.rings[ring].curve, pts, o), linked);
  }
  function smooth(list, ids, pts, r, linked) {
    for (const id of ids) { const s = list.find(q => q.id === id); if (s) s.rings.forEach((ring, i) => { for (const done of Vector.smooth(ring.curve, pts, r)) { const now = list.find(q => q.id === id); if (now && now.rings[i]) list = redrawn(list, now, i, done, linked); } }); } return list;
  }
  // A closed shape from a line drawn freely. Returns none if it is too small.
  function draw(pts, o, like) { const p = area(pts) > 0 ? [...pts].reverse() : pts; if (pts.length < 4 || Math.abs(area(pts)) < 60) return []; return clean(make(like, [Vector.flat(Vector.trace(p, o))])); }

  // ---------- points ----------
  // Each ring's curve ends where it starts, so end k of the list is also the start of piece k + 1.
  function remake(s, ring, change) { const c = s.rings[ring].curve, n = { at: [...c.at], to: c.to.map(q => [...q]) }; change(n); return { ...s, rings: s.rings.map((r, i) => i === ring ? Vector.flat(n) : r) }; }
  const nudge = (s, ring, k, dx, dy) => remake(s, ring, c => { // moves point k and the handles beside it
    const n = c.to.length, a = c.to[k], b = c.to[(k + 1) % n], l = a.length; a[l - 2] += dx; a[l - 1] += dy; if (l === 6) { a[2] += dx; a[3] += dy; } if (b.length === 6) { b[0] += dx; b[1] += dy; } if (k === n - 1) c.at = [c.at[0] + dx, c.at[1] + dy];
  });
  function bend(s, ring, k, side, x, y) { // moves one handle of point k; a smooth point stays smooth
    return remake(s, ring, c => {
      const n = c.to.length, a = c.to[k], b = c.to[(k + 1) % n], [px, py] = a.slice(-2), h = side ? b : a, o = side ? a : b, i = side ? 0 : 2, j = side ? 2 : 0, both = o.length === 6; if (h.length !== 6) return;
      const p = [h[i] - px, h[i + 1] - py], q = both ? [o[j] - px, o[j + 1] - py] : null, lp = Math.hypot(...p), lq = q && Math.hypot(...q), smooth = q && lp && lq && (p[0] * q[0] + p[1] * q[1]) / lp / lq < -.98; h[i] = x; h[i + 1] = y;
      const l = Math.hypot(x - px, y - py); if (smooth && l) { o[j] = px - (x - px) / l * lq; o[j + 1] = py - (y - py) / l * lq; }
    });
  }
  function drop(s, ring, k) { // removes point k, keeping the outer handles
    const n = s.rings[ring].curve.to.length; if (n < 3) return s; return remake(s, ring, c => {
      const a = c.to[k], b = c.to[(k + 1) % n], from = k ? c.to[k - 1].slice(-2) : c.at, end = b.slice(-2), one = a.length === 2 && b.length === 2 ? end : [...(a.length === 6 ? a.slice(0, 2) : from), ...(b.length === 6 ? b.slice(2, 4) : end), ...end];
      if (k === n - 1) { c.to.pop(); c.to.shift(); c.at = end; c.to.push(one); } else c.to.splice(k, 2, one);
    });
  }
  function split(s, x, y) { // adds a point on the outline, at the spot nearest to x, y. Returns [shape, ring, k]
    let best = Infinity, at = null; s.rings.forEach((r, ring) => { let a = r.curve.at; r.curve.to.forEach((q, k) => { for (let i = 1; i < 40; i++) { const p = where(a, q, i / 40), d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; at = [ring, k, i / 40, a]; } } a = q.slice(-2); }); });
    const [ring, k, t, a] = at, mix = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; return [remake(s, ring, c => { const q = c.to[k]; if (q.length === 2) return c.to.splice(k, 1, mix(a, q), q); const p1 = q.slice(0, 2), p2 = q.slice(2, 4), p3 = q.slice(4), u = mix(a, p1), v = mix(p1, p2), z = mix(p2, p3), m = mix(u, v), n = mix(v, z), o = mix(m, n); c.to.splice(k, 1, [...u, ...m, ...o], [...n, ...z, ...p3]); }), ring, k, best];
  }
  const where = (a, q, t) => { if (q.length === 2) return [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t]; const s = 1 - t, b = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; return [0, 1].map(i => b[0] * a[i] + b[1] * q[i] + b[2] * q[2 + i] + b[3] * q[4 + i]); };

  // ---------- keeping a drawing ----------
  // Only the exact curves are kept. The points along them are worked out again, and new shapes never reuse a number.
  const pack = list => list.map(s => ({ ...s, rings: s.rings.map(r => r.curve ? { at: r.curve.at, to: r.curve.to } : { points: [...r] }) }));
  const unpack = list => { count = Math.max(count, ...list.map(s => s.id)); return list.map(s => ({ ...s, rings: s.rings.map(r => r.points || Vector.flat(r)) })); };

  // ---------- plain SVG ----------
  const n2 = v => +v.toFixed(2), d = (r, dx = 0, dy = 0) => { let s = ''; const add = c => (...p) => { s += c + p.map((v, i) => n2(v + (i % 2 ? dy : dx))).join(' '); }; Vector.walk(r, add('M'), add('L'), add('C')); return s + 'Z'; };
  const markup = (w, h, back, fabs, list) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n<rect width="${w}" height="${h}" fill="${back}"/>\n${list.map(s => `<path fill="${fabs.find(f => f.id === s.fab).hex}" fill-rule="evenodd" d="${s.rings.map(r => d(r)).join('')}"/>`).join('\n')}\n</svg>\n`, svg = (...q) => new Blob([markup(...q)], { type: 'image/svg+xml' });
  return { fromLabels, outlines, field, whole, bounds, together, path, map, has, brush, pencil, smooth, draw, join, blend, visible, nudge, bend, drop, split, pack, unpack, svg, markup, d, copy: s => ({ ...s, id: ++count }) };
})();
