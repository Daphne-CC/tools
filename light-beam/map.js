// Nearness -> a 3D scene: a position and facing for every point, sorted into flat planes and rounded shapes.
// Works with q = 1 / distance, because a flat plane in space is also exactly flat in q across the picture.
window.Scene3D = (() => {
  const TAN = Math.tan(25 * Math.PI / 180); // assumes a 50 degree view across the longer side

  function resize(s, w, h, W, H) {
    const o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { const v = Math.max(0, Math.min(h - 1.001, (y + .5) / H * h - .5)), j = v | 0, b = v - j;
      for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(w - 1.001, (x + .5) / W * w - .5)), i = u | 0, a = u - i, p = j * w + i; o[y * W + x] = (s[p] * (1 - a) + s[p + 1] * a) * (1 - b) + (s[p + w] * (1 - a) + s[p + w + 1] * a) * b; } }
    return o;
  }
  // smallest or largest value nearby
  function reach(s, W, H, r, pick) {
    const run = (src, n, m, sn, sm) => { const o = new Float32Array(src.length); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { let v = src[j * sm + i * sn]; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) v = pick(v, src[j * sm + k * sn]); o[j * sm + i * sn] = v; } return o; };
    return run(run(s, W, H, 1, W), H, W, W, 1);
  }
  // Estimated outlines are blurry ramps. Turn each into a clean step so shadows don't smear.
  function crisp(q, W, H, r) {
    const pickMin = (a, b) => a < b ? a : b, pickMax = (a, b) => a > b ? a : b;
    const lo = reach(q, W, H, r, pickMin), hi = reach(q, W, H, r, pickMax), o = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) { const d = hi[i] - lo[i], k = Math.max(0, Math.min(1, (d - .035) / .03)); o[i] = q[i] + ((q[i] - lo[i] > d / 2 ? hi[i] : lo[i]) - q[i]) * k; }
    return o;
  }
  // smooth, but never across an outline
  function calm(q, W, H, sigma, steps) {
    for (const s of steps) for (const [dx, dy] of [[s, 0], [0, s]]) { const o = new Float32Array(q.length);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, c = q[p]; let a = c * 2, n = 2;
        const x0 = x - dx, x1 = x + dx, y0 = y - dy, y1 = y + dy;
        if (x0 >= 0 && x1 < W && y0 >= 0 && y1 < H) { const l = q[y0 * W + x0], r = q[y1 * W + x1], w = Math.exp(-(((l - c) ** 2 + (r - c) ** 2)) / sigma); a += (l + r) * w; n += 2 * w; }
        o[p] = a / n; } q = o; }
    return q;
  }
  // slope of q along x and y; at an outline, use the side that belongs to the same surface
  function slopes(q, W, H, ax, ay, s) {
    const gx = new Float32Array(q.length), gy = new Float32Array(q.length), kx = W / ax / s, ky = -H / ay / s;
    const one = (l, c, r) => { const a = c - l, b = r - c; return Math.abs(a - b) < .012 ? (a + b) / 2 : Math.abs(a) < Math.abs(b) ? a : b; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, c = q[p];
      const l = x >= s ? q[p - s] : NaN, r = x < W - s ? q[p + s] : NaN, u = y >= s ? q[p - s * W] : NaN, d = y < H - s ? q[p + s * W] : NaN;
      gx[p] = one(isNaN(l) ? 2 * c - r : l, c, isNaN(r) ? 2 * c - l : r) * kx; gy[p] = one(isNaN(u) ? 2 * c - d : u, c, isNaN(d) ? 2 * c - u : d) * ky; }
    return [gx, gy];
  }
  // least squares plane q = a X + b Y + c
  function fit(list, X, Y, q) {
    let n = 0, sx = 0, sy = 0, sq = 0; for (const i of list) { n++; sx += X[i]; sy += Y[i]; sq += q[i]; } sx /= n; sy /= n; sq /= n;
    let xx = 0, xy = 0, yy = 0, xq = 0, yq = 0; for (const i of list) { const a = X[i] - sx, b = Y[i] - sy, c = q[i] - sq; xx += a * a; xy += a * b; yy += b * b; xq += a * c; yq += b * c; }
    const D = xx * yy - xy * xy; if (n < 3 || Math.abs(D) < 1e-12) return null; const a = (xq * yy - yq * xy) / D, b = (yq * xx - xq * xy) / D; return [a, b, sq - a * sx - b * sy];
  }
  const unit = (a, b, c) => { const l = Math.hypot(a, b, c) || 1; return [-a / l, -b / l, -c / l]; }; // faces the viewer
  function blobs(on, W, H, joined) {
    const id = new Int32Array(W * H), out = [];
    for (let s = 0; s < id.length; s++) if (on(s) && !id[s]) { const list = [s]; id[s] = out.length + 1; for (let k = 0; k < list.length; k++) { const p = list[k], x = p % W; for (const t of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (t >= 0 && t < id.length && !id[t] && on(t) && joined(p, t)) { id[t] = id[s]; list.push(t); } } out.push(list); }
    return out;
  }

  // est: { w, h, d }, larger = nearer. W, H: size of the map. far: how many times further the back is than the front.
  function build(est, W, H, far = 3.4) {
    const m = Math.max(W, H), ax = 2 * TAN * W / m, ay = 2 * TAN * H / m;
    const sorted = Float32Array.from(est.d).sort(), lo = sorted[Math.floor(sorted.length * .002)], hi = sorted[Math.floor(sorted.length * .998)], k = 1 / far;
    let q = resize(est.d, est.w, est.h, W, H).map(v => k + (1 - k) * Math.max(-.02, Math.min(1.02, (v - lo) / (hi - lo || 1))));
    q = crisp(q, W, H, Math.max(1, Math.min(5, Math.ceil(1.6 * W / est.w)))); q = calm(q, W, H, 1.2e-4, [1, 2, 4]);

    // open sky: the model answers exactly zero there. It has no surface, so no light can land on it.
    const SKY = 98, open = resize(Float32Array.from(est.d, v => v <= hi * 1e-3 ? 1 : 0), est.w, est.h, W, H);

    // ---------- planes, found on a small copy ----------
    const f = Math.max(1, m / 144), w = Math.round(W / f), h = Math.round(H / f), N = w * h, sq = new Float32Array(N), X = new Float32Array(N), Y = new Float32Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; sq[i] = q[Math.min(H - 1, Math.floor((y + .5) * H / h)) * W + Math.min(W - 1, Math.floor((x + .5) * W / w))]; X[i] = ((x + .5) / w - .5) * ax; Y[i] = (.5 - (y + .5) / h) * ay; }
    const [gx, gy] = slopes(sq, w, h, ax, ay, 1), nor = Array.from(sq, (v, i) => unit(gx[i], gy[i], v - gx[i] * X[i] - gy[i] * Y[i]));
    const lab = Int32Array.from(sq, (_, i) => open[Math.min(H - 1, Math.floor((Math.floor(i / w) + .5) * H / h)) * W + Math.min(W - 1, Math.floor((i % w + .5) * W / w))] > .5 ? SKY : 0), planes = []; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, spent = new Uint8Array(N);
    const TOL = .014, near = (p, i, t = 1) => Math.abs(p[0] * X[i] + p[1] * Y[i] + p[2] - sq[i]) < TOL * t * (.4 + sq[i]);
    for (let round = 0; round < 16 && planes.length < 10; round++) {
      const free = []; for (let i = 0; i < N; i++) if (!lab[i] && !spent[i]) free.push(i); if (free.length < N * .012) break;
      let best = null, most = 0;
      for (let t = 0; t < 140; t++) {
        const s = free[Math.floor(rnd() * free.length)], sx = s % w, sy = (s - sx) / w, part = []; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const x = sx + i, y = sy + j, p = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && Math.abs(sq[p] - sq[s]) < .06) part.push(p); }
        const p = part.length > 30 && fit(part, X, Y, sq); if (!p) continue; const n = unit(...p); let c = 0; for (const i of free) if (near(p, i) && nor[i][0] * n[0] + nor[i][1] * n[1] + nor[i][2] * n[2] > .88) c++; if (c > most) { most = c; best = p; }
      }
      if (!best || most < N * .012) break;
      let area = []; for (let t = 0; t < 3; t++) { const n = unit(...best), ok = blobs(i => !lab[i] && near(best, i) && nor[i][0] * n[0] + nor[i][1] * n[1] + nor[i][2] * n[2] > .84, w, h, () => true); area = ok.reduce((a, b) => b.length > a.length ? b : a, []); if (area.length < 12) break; best = fit(area, X, Y, sq) || best; }
      // a patch of a ball also looks flat for a while, but its facing keeps turning
      const n = unit(...best); let turn = 0; for (const i of area) turn += Math.acos(Math.min(1, nor[i][0] * n[0] + nor[i][1] * n[1] + nor[i][2] * n[2])); turn /= area.length || 1;
      if (area.length < N * .012 || turn > .17) { for (const i of area) spent[i] = 1; if (!area.length) break; continue; }
      planes.push({ p: best, n, size: area.length / N }); for (const i of area) lab[i] = planes.length;
    }
    // fill gaps: leftover points that fit a neighbouring plane join it
    for (let t = 0; t < 6; t++) { const was = lab.slice(); for (let i = 0; i < N; i++) if (!was[i]) { const x = i % w; for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (was[j] > 0 && was[j] < SKY && near(planes[was[j] - 1].p, i, 1.1)) { lab[i] = was[j]; break; } } }
    // everything else is a rounded shape; one shape ends where the distance jumps
    let shapes = 0; for (const b of blobs(i => !lab[i], w, h, (a, c) => Math.abs(sq[a] - sq[c]) < .035).sort((a, b) => b.length - a.length)) { const id = b.length >= N * .004 && shapes < 150 ? 100 + ++shapes : 99; for (const i of b) lab[i] = id; }

    // ---------- full size: flatten the planes, then work out which way every point faces ----------
    const label = new Uint8Array(W * H), hold = new Float32Array(W * H), step = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, cx = Math.min(w - 1, Math.floor((x + .5) * w / W)), cy = Math.min(h - 1, Math.floor((y + .5) * h / H)), PX = ((x + .5) / W - .5) * ax, PY = (.5 - (y + .5) / H) * ay; if (open[p] > .5) { label[p] = SKY; continue; } let id = lab[cy * w + cx], bd = 1e9, flat = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = cx + i, b = cy + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; const l = lab[b * w + a]; if (l > 0 && l < SKY) { const c = planes[l - 1].p, v = c[0] * PX + c[1] * PY + c[2], e = Math.abs(v - q[p]); if (e < TOL * 2 && e < bd) { bd = e; id = l; flat = v; } } }
      if (id <= SKY && bd > 1) { id = 99; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = cx + i, b = cy + j; if (a >= 0 && b >= 0 && a < w && b < h && lab[b * w + a] > 99) id = lab[b * w + a]; } }
      label[p] = id; if (bd < 1) { hold[p] = .92 * step(2 - bd / TOL); q[p] += (flat - q[p]) * hold[p]; } }
    const [dx, dy] = slopes(q, W, H, ax, ay, 2), data = new Float32Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, PX = ((x + .5) / W - .5) * ax, PY = (.5 - (y + .5) / H) * ay; let n = unit(dx[p], dy[p], q[p] - dx[p] * PX - dy[p] * PY); const l = label[p]; if (l < SKY) { const m = planes[l - 1].n, k = hold[p]; n = [0, 1, 2].map(i => n[i] * (1 - k) + m[i] * k); } data[p * 4] = q[p]; data.set(n, p * 4 + 1); }
    // even out the facing on rounded shapes, stopping at creases and outlines
    for (const s of [1, 2, 3]) { const src = data.slice(); for (let y = s; y < H - s; y++) for (let x = s; x < W - s; x++) { const p = y * W + x; if (label[p] < 99 && hold[p] > .5) continue; const P = p * 4; let a = src[P + 1] * 2, b = src[P + 2] * 2, c = src[P + 3] * 2;
      for (const t of [p - s, p + s, p - s * W, p + s * W]) { const T = t * 4, dot = src[T + 1] * src[P + 1] + src[T + 2] * src[P + 2] + src[T + 3] * src[P + 3]; if (Math.abs(src[T] - src[P]) > .02 || dot < .7) continue; a += src[T + 1]; b += src[T + 2]; c += src[T + 3]; }
      const L = Math.hypot(a, b, c); data[P + 1] = a / L; data[P + 2] = b / L; data[P + 3] = c / L; } }
    return { W, H, ax, ay, data, label, planes, shapes,
      // the 3D point under a spot in the picture (0..1, from the top left)
      at(u, v) { const x = Math.max(0, Math.min(W - 1, Math.floor(u * W))), y = Math.max(0, Math.min(H - 1, Math.floor(v * H))), p = (y * W + x) * 4, z = 1 / data[p]; return { p: [(u - .5) * ax * z, (.5 - v) * ay * z, z], n: [data[p + 1], data[p + 2], data[p + 3]] }; } };
  }
  return { build, TAN };
})();
