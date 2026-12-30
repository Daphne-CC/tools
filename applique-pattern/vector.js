// Turns the edge of a pixel area into a few smooth curves with true corners.
// 1. Follow the edge between pixels, using how far each edge pixel blends into its neighbour (rings).
// 2. Find real corners, and put each one back where its two sides would meet.
// 3. Between corners, fit as few cubic curves as the tolerance allows (Schneider, Graphics Gems, 1990).
// Where two shapes share an edge it is only fitted once, for the lower one. The other uses that same curve (follow).
// A finished ring is a list of [x, y] points close enough together to look smooth, and ring.curve holds the exact version:
// { at: [x, y], to: [[x, y] for a straight line, or [c1x, c1y, c2x, c2y, x, y] for a curve, ...] }.
const Vector = (() => {
  const { hypot, max, min, ceil, PI } = Math, dist = (p, q) => hypot(p[0] - q[0], p[1] - q[1]);
  const area = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };
  const inside = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

  // ---------- follow the edge ----------
  // Marching squares with the inside always on the left. f runs from 0 outside to 1 inside, and the edge is at a half.
  // ring.on says which pixel edge each point lies on: its number, and whether the pixel it is numbered after is inside.
  const TURNS = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [2, 0], [0, 1, 2, 3], [2, 1], [1, 3], [1, 0], [0, 3], []];
  function rings(f, W, H) {
    // edge 2i runs right from pixel i, edge 2i + 1 runs down from it
    const next = new Int32Array(2 * W * H).fill(-1), out = [];
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const i = y * W + x, c = (f[i] > .5 ? 1 : 0) | (f[i + 1] > .5 ? 2 : 0) | (f[i + W + 1] > .5 ? 4 : 0) | (f[i + W] > .5 ? 8 : 0); if (!c || c === 15) continue;
      const e = [2 * i, 2 * (i + 1) + 1, 2 * (i + W), 2 * i + 1], s = TURNS[c]; for (let k = 0; k < s.length; k += 2) next[e[s[k]]] = e[s[k + 1]];
    }
    for (let s = 0; s < next.length; s++) {
      if (next[s] < 0) continue; const pts = []; pts.on = [];
      for (let e = s; next[e] >= 0;) { const i = e >> 1, down = e & 1, a = f[i], u = (.5 - a) / (f[i + (down ? W : 1)] - a), x = i % W, y = (i - x) / W; pts.push([x + (down ? 0 : u), y + (down ? u : 0)]); pts.on.push([x, y, down, a > .5]); const n = next[e]; next[e] = -1; e = n; }
      if (pts.length > 5) out.push(pts);
    }
    return out;
  }

  // ---------- even out ----------
  // Points one step apart along the line. closed joins the end to the start.
  function space(p, step, closed) {
    const q = closed ? [...p, p[0]] : p, at = [0]; for (let i = 1; i < q.length; i++) at.push(at[i - 1] + dist(q[i], q[i - 1]));
    const L = at.at(-1), n = max(closed ? 8 : 1, Math.round(L / step)), out = []; for (let i = 0, j = 0; i < n + (closed ? 0 : 1); i++) { const s = L * i / n; while (j < q.length - 2 && at[j + 1] < s) j++; const t = min(1, (s - at[j]) / (at[j + 1] - at[j] || 1)); out.push([q[j][0] + (q[j + 1][0] - q[j][0]) * t, q[j][1] + (q[j + 1][1] - q[j][1]) * t]); }
    return out;
  }
  // Gaussian average along the line. Open lines are mirrored through their ends, so the ends stay put.
  function calm(p, sigma, closed) {
    if (sigma < .25 || p.length < 4) return p; const n = p.length, R = min(ceil(3 * sigma), closed ? n >> 1 : n - 1), k = []; let sum = 0; for (let j = -R; j <= R; j++) { const v = Math.exp(-.5 * (j / sigma) ** 2); k.push(v); sum += v; }
    const get = i => closed ? p[(i + n) % n] : i < 0 ? [2 * p[0][0] - p[-i][0], 2 * p[0][1] - p[-i][1]] : i >= n ? [2 * p[n - 1][0] - p[2 * n - 2 - i][0], 2 * p[n - 1][1] - p[2 * n - 2 - i][1]] : p[i];
    return p.map((_, i) => { let x = 0, y = 0; for (let j = -R; j <= R; j++) { const q = get(i + j), w = k[j + R]; x += q[0] * w; y += q[1] * w; } return [x / sum, y / sum]; });
  }

  // ---------- corners ----------
  // p has points 1 apart. Returns [index, position]. A corner turns by more than `limit` within a short arm on either side.
  function corners(p, limit, arm, sigma, closed = true) {
    const n = p.length, q = calm(p, sigma, closed), A = min(ceil(arm), n / 5 | 0); if (A < 2 || limit >= PI) return []; const turn = new Float64Array(n), at = i => q[(i + n) % n];
    const from = closed ? 0 : A, to = n - from; for (let i = from; i < to; i++) { const a = at(i - A), b = at(i), c = at(i + A); let t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); while (t > PI) t -= 2 * PI; while (t < -PI) t += 2 * PI; turn[i] = Math.abs(t); }
    const out = [];
    for (let i = from; i < to; i++) {
      if (turn[i] < limit) continue; let top = true; for (let j = 1; j <= A && top; j++) if (turn[(i + j) % n] > turn[i] || turn[(i - j + n) % n] >= turn[i]) top = false; if (!top) continue;
      // each side's straight run, starting clear of the blurred tip
      const side = s => line(Array.from({ length: A + 1 }, (_, j) => p[closed ? ((i + s * (j + ceil(A * .4) + 1)) % n + n) % n : max(0, min(n - 1, i + s * (j + ceil(A * .4) + 1)))])), a = side(-1), b = side(1), d = a[2] * b[3] - a[3] * b[2]; let c = p[i];
      if (Math.abs(d) > .15) { const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d, m = [a[0] + a[2] * t, a[1] + a[3] * t]; if (dist(m, c) < 1.5 + A * .3) c = m; }
      out.push([i, c]);
    }
    return out;
  }
  function line(p) { // best straight line: a point on it and its direction
    let x = 0, y = 0, xx = 0, xy = 0, yy = 0; for (const q of p) { x += q[0]; y += q[1]; } x /= p.length; y /= p.length; for (const q of p) { const u = q[0] - x, v = q[1] - y; xx += u * u; xy += u * v; yy += v * v; }
    const t = Math.atan2(2 * xy, xx - yy) / 2; return [x, y, Math.cos(t), Math.sin(t)];
  }

  // ---------- fit curves ----------
  const unit = (a, b) => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const point = (c, t) => { const s = 1 - t, a = s * s * s, b = 3 * s * s * t, d = 3 * s * t * t, e = t * t * t; return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]]; };
  // p: points, i..j: the part to fit, u and v: directions leaving each end
  function fit(p, i, j, u, v, tol, out) {
    const a = p[i], b = p[j], L = dist(a, b); let far = 0; if (j - i < 2) return out.push([a[0] + u[0] * L / 3, a[1] + u[1] * L / 3, b[0] + v[0] * L / 3, b[1] + v[1] * L / 3, ...b]);
    const t = [0]; for (let k = i + 1; k <= j; k++) t.push(t.at(-1) + dist(p[k], p[k - 1])); const all = t.at(-1); for (let k = 0; k < t.length; k++) t[k] /= all;
    let c, at = 0;
    for (let go = 0; go < 6; go++) {
      let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
      for (let k = 0; k < t.length; k++) { const s = 1 - t[k], b0 = s * s * s, b1 = 3 * s * s * t[k], b2 = 3 * s * t[k] * t[k], b3 = t[k] ** 3, q = p[i + k], dx = q[0] - a[0] * (b0 + b1) - b[0] * (b2 + b3), dy = q[1] - a[1] * (b0 + b1) - b[1] * (b2 + b3); c00 += b1 * b1; c01 += b1 * b2 * (u[0] * v[0] + u[1] * v[1]); c11 += b2 * b2; x0 += b1 * (u[0] * dx + u[1] * dy); x1 += b2 * (v[0] * dx + v[1] * dy); }
      const D = c00 * c11 - c01 * c01; let m = D ? (x0 * c11 - x1 * c01) / D : 0, n = D ? (c00 * x1 - c01 * x0) / D : 0; if (m < all * .02 || n < all * .02 || m > all * 1.2 || n > all * 1.2) m = n = all / 3;
      c = [...a, a[0] + u[0] * m, a[1] + u[1] * m, b[0] + v[0] * n, b[1] + v[1] * n, ...b]; far = 0;
      for (let k = 1; k < t.length - 1; k++) { const d = dist(point(c, t[k]), p[i + k]); if (d > far) { far = d; at = k; } }
      if (far <= tol) return out.push(c.slice(2)); if (far > tol * 6) break;
      for (let k = 1; k < t.length - 1; k++) { // slide each point to the nearest place on the curve
        const z = t[k], s = 1 - z, q = point(c, z), dx = q[0] - p[i + k][0], dy = q[1] - p[i + k][1], d = [0, 1].map(o => 3 * (s * s * (c[2 + o] - c[o]) + 2 * s * z * (c[4 + o] - c[2 + o]) + z * z * (c[6 + o] - c[4 + o]))), e = [0, 1].map(o => 6 * (s * (c[4 + o] - 2 * c[2 + o] + c[o]) + z * (c[6 + o] - 2 * c[4 + o] + c[2 + o])));
        const w = d[0] ** 2 + d[1] ** 2 + dx * e[0] + dy * e[1]; if (w > 1e-9) t[k] = max(0, min(1, z - (dx * d[0] + dy * d[1]) / w));
      }
    }
    const k = i + max(1, min(j - i - 1, at)), w = unit(p[min(j, k + 2)], p[max(i, k - 2)]); fit(p, i, k, u, w, tol, out); fit(p, k, j, [-w[0], -w[1]], v, tol, out);
  }
  function section(p, tol, out) { // an open run between two corners
    const a = p[0], b = p.at(-1), L = dist(a, b) || 1; let far = 0; for (const q of p) far = max(far, Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L); if (p.length < 3 || (far < max(.5, tol * .8) && dist(p[p.length >> 1], a) < L)) return out.push([...b]);
    const n = min(4, p.length - 1); fit(p, 0, p.length - 1, unit(a, p[n]), unit(b, p[p.length - 1 - n]), tol, out);
  }
  // r: a raw ring in pixels. o: { smooth, tol (both in pixels), corner (radians) }
  function trace(r, o) {
    const p = space(r, 1, true), n = p.length, sigma = min(o.smooth, n / 14), arm = min(5 + sigma * 1.5, n / 8), found = corners(p, o.corner, arm, max(.8, sigma * .7)), to = []; let at;
    if (!found.length) {
      const q = calm(p, max(.7, sigma), true), w = unit(q[n - 2], q[2]); at = q[0]; fit([...q, q[0]], 0, n, w, [-w[0], -w[1]], o.tol, to);
    } else {
      at = found[0][1]; const skip = Math.round(arm * .4);
      found.forEach(([i, c], k) => { const [j, d] = found[(k + 1) % found.length], len = (j - i + n) % n || n, mid = []; for (let m = skip; m <= len - skip; m++) mid.push(p[(i + m) % n]); section(calm(space([c, ...mid, d], 1, false), max(.5, min(sigma, len / 8)), false), o.tol, to); });
    }
    return { at, to };
  }

  // ---------- share edges ----------
  // An open run with fixed ends a and b. Its points are eased over to meet them.
  function run(r, a, b, o, to) {
    const p = space(r, 1, false), n = p.length, sigma = min(o.smooth, n / 14), arm = min(5 + sigma * 1.5, n / 8), ease = min(4 + 3 * sigma, n / 2), da = [a[0] - p[0][0], a[1] - p[0][1]], db = [b[0] - p[n - 1][0], b[1] - p[n - 1][1]];
    p.forEach((q, i) => { const s = max(0, 1 - i / ease), t = max(0, 1 - (n - 1 - i) / ease); q[0] += da[0] * s + db[0] * t; q[1] += da[1] * s + db[1] * t; });
    const stops = [[0, a, 0], ...corners(p, o.corner, arm, max(.8, sigma * .7), false).map(c => [...c, Math.round(arm * .4)]), [n - 1, b, 0]];
    for (let k = 1; k < stops.length; k++) { const [i, c, s] = stops[k - 1], [j, d, t] = stops[k]; section(calm(space([c, ...p.slice(i + max(1, s), j - max(1, t) + 1), d], 1, false), max(.5, min(sigma, (j - i) / 8)), false), o.tol, to); }
  }
  const back = c => { const ends = [c.at, ...c.to.map(s => s.slice(-2))]; return { at: ends.at(-1), to: c.to.map((s, i) => s.length === 2 ? ends[i] : [s[2], s[3], s[0], s[1], ...ends[i]]).reverse() }; };
  // Where on a closed curve the point p is: piece number plus how far along it. dir is the way the edge runs there.
  function find(curve, p, dir) {
    if (!curve.spots) { const l = []; let a = curve.at; curve.to.forEach((s, k) => { const e = s.slice(-2), c = s.length === 2 ? [...a, a[0] + (e[0] - a[0]) / 3, a[1] + (e[1] - a[1]) / 3, a[0] + (e[0] - a[0]) * 2 / 3, a[1] + (e[1] - a[1]) * 2 / 3, ...e] : [...a, ...s], n = max(4, ceil(dist(a, e) * 1.5)); for (let i = 0; i < n; i++) { const q = point(c, i / n), z = point(c, (i + 1) / n); l.push([...q, k + i / n, z[0] - q[0], z[1] - q[1]]); } a = e; }); Object.defineProperty(curve, 'spots', { value: l }); }
    let best = Infinity, at = 0; for (const s of curve.spots) { const d = (s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2; if (d < best && s[3] * dir[0] + s[4] * dir[1] >= 0) { best = d; at = s[2]; } } return at;
  }
  // The part of a closed curve from place a on to place b.
  function part(curve, a, b) {
    const n = curve.to.length, ends = [curve.at, ...curve.to.map(s => s.slice(-2))], out = { at: null, to: [] }; if (b <= a) b += n;
    for (let k = Math.floor(a); k < b; k++) {
      const s = curve.to[k % n], p = ends[k % n], u = max(0, a - k), v = min(1, b - k); if (v - u < 1e-6) continue;
      if (s.length === 2) { const on = t => [p[0] + (s[0] - p[0]) * t, p[1] + (s[1] - p[1]) * t]; out.at ||= on(u); out.to.push(on(v)); continue; }
      const c = [...p, ...s], tip = (u, v, w) => [0, 1].map(o => { const m = (x, y, t) => x + (y - x) * t, a = [c[o], c[2 + o], c[4 + o], c[6 + o]], l = [u, v, w].reduce((l, t) => l.slice(1).map((y, i) => m(l[i], y, t)), a); return l[0]; }); // blossom
      out.at ||= tip(u, u, u); out.to.push([...tip(u, u, v), ...tip(u, v, v), ...tip(v, v, v)]);
    }
    return out;
  }
  // Traces a ring, taking over the curve of an earlier one wherever both run along the same edge. net remembers which curve owns each pixel edge.
  // Shapes lying side by side in one layer (net.layer) share the edge between them too, each following it the other way round.
  function follow(r, o, net, key) {
    const keys = r.on.map(key), hit = keys.map((k, i) => { const e = net.get(k); return e && (e.first === r.on[i][3] || e.own.layer === net.layer) ? { ...e, rev: e.first !== r.on[i][3] } : null; });
    const curve = compose(r, o, hit, 1), own = { curve, n: r.length, layer: net.layer }; keys.forEach((k, i) => { if (!net.has(k)) net.set(k, { own, i, first: r.on[i][3] }); }); return curve;
  }
  // Traces a ring that was made by changing older ones. Wherever it still runs along an old curve, that curve is kept exactly.
  function reuse(r, o, curves) {
    const G = 4, grid = new Map(), cell = (x, y) => Math.floor(y / G) * 100003 + Math.floor(x / G), n = r.length, own = curves.map(c => { find(c, c.at, [0, 0]); const own = { curve: c, n: c.spots.length }; c.spots.forEach((s, i) => { const k = cell(s[0], s[1]); (grid.get(k) || grid.set(k, []).get(k)).push([s, i, own]); }); return own; }); if (!own.length) return trace(r, o);
    return compose(r, o, r.map(([x, y], i) => {
      const a = r[(i - 2 + n) % n], b = r[(i + 2) % n]; let best = 1, hit = null;
      for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) for (const [s, i, own] of grid.get(cell(x + u * G, y + v * G)) || []) { const d = hypot(s[0] - x, s[1] - y); if (d < best && s[3] * (b[0] - a[0]) + s[4] * (b[1] - a[1]) >= 0) { best = d; hit = { own, i, rev: false }; } }
      return hit;
    }), 2.5);
  }
  // hit: for each point of the ring, the older curve it lies on and its place in that one's list of points, or null. pace: how fast those places go by.
  function compose(r, o, hit, pace) {
    const n = r.length, GAP = 3, LEAST = 5, next = (p, q, step) => p.own === q.own && p.rev === q.rev && (d => d >= 0 && d <= (step + GAP + 2) * pace)((((q.i - p.i) * (p.rev ? -1 : 1)) % p.own.n + p.own.n) % p.own.n);
    // runs of points on the same earlier curve; a slip of a few points in between is let go
    let runs = [], cur = null; for (let i = 0; i < n; i++) { const h = hit[i]; if (!h) continue; if (cur && i - cur.b <= GAP + 1 && next(hit[cur.b], h, i - cur.b)) cur.b = i; else runs.push(cur = { a: i, b: i }); }
    if (runs.length > 1) { const f = runs[0], l = runs.at(-1); if (f.a + n - l.b <= GAP + 1 && next(hit[l.b], hit[f.a], f.a + n - l.b)) { l.b = f.b + n; runs.shift(); } }
    const whole = runs.length === 1 && n - (runs[0].b - runs[0].a) <= GAP + 1 && next(hit[runs[0].b % n], hit[runs[0].a], n - runs[0].b + runs[0].a); const lead = runs[0]?.a; runs = runs.filter(q => q.b - q.a >= LEAST); let curve;
    if (whole) { const h = hit[lead]; curve = h.rev ? back(h.own.curve) : h.own.curve; }
    else {
      const long = p => { let a = p.at, l = 0; for (const s of p.to) { l += dist(a, s.slice(-2)); a = s.slice(-2); } return l; };
      let parts = runs.map(q => { const h = hit[q.a % n], e = hit[q.b % n], c = h.own.curve, spot = i => { const a = r[(i - 2 + n) % n], b = r[(i + 2) % n], s = h.rev ? -1 : 1; return find(c, r[i % n], [(b[0] - a[0]) * s, (b[1] - a[1]) * s]); }; return h.rev ? back(part(c, spot(q.b), spot(q.a))) : part(c, spot(q.a), spot(q.b)); });
      const fine = runs.map((q, k) => parts[k].at && long(parts[k]) < 1.5 * (q.b - q.a) + 8); runs = runs.filter((q, k) => fine[k]); parts = parts.filter((p, k) => fine[k]);
      if (!runs.length) curve = trace(r, o); else curve = { at: parts[0].at, to: [] }; runs.forEach((q, k) => { const z = (k + 1) % runs.length, end = runs[z].a + (z ? 0 : n), mine = []; for (let i = q.b; i <= end; i++) mine.push(r[i % n]); curve.to.push(...parts[k].to); const a = parts[k].to.at(-1).slice(-2), b = parts[z].at; if (mine.length < 4) { if (dist(a, b) > 1e-3) curve.to.push([...b]); } else run(mine, a, b, o, curve.to); });
    }
    return curve;
  }

  // ---------- use ----------
  function flat(curve) { // curve -> points, with .curve attached
    const out = [curve.at]; let a = curve.at;
    for (const s of curve.to) { if (s.length === 2) out.push(s); else { const c = [...a, ...s], l = dist(a, [s[0], s[1]]) + hypot(s[2] - s[0], s[3] - s[1]) + hypot(s[4] - s[2], s[5] - s[3]), n = max(2, min(40, ceil(l / 1.5))); for (let k = 1; k <= n; k++) out.push(point(c, k / n)); } a = s.slice(-2); }
    if (out.length > 1 && dist(out[0], out.at(-1)) < 1e-6) out.pop(); out.curve = curve; return out;
  }
  // Moves a ring. f must keep straight lines straight.
  function map(r, f) { const out = r.map(f), c = r.curve; if (c) out.curve = { at: f(c.at), to: c.to.map(s => { const q = []; for (let i = 0; i < s.length; i += 2) q.push(...f([s[i], s[i + 1]])); return q; }) }; return out; }
  // Calls move(x, y), line(x, y) and curve(...) in order.
  function walk(r, move, line, curve) { const c = r.curve; if (c) { move(...c.at); for (const s of c.to) s.length === 2 ? line(...s) : curve(...s); } else r.forEach((p, i) => i ? line(...p) : move(...p)); }
  return { rings, trace, follow, reuse, flat, map, walk, area, inside };
})();
