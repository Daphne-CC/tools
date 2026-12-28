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
  // Estimated outlines are blurry ramps that sit a little beside the real ones. Turn each into a clean step, placed where
  // the colours in the picture change: every point near an outline joins the side whose colours it matches best.
  function crisp(q, W, H, r, px) {
    const pickMin = (a, b) => a < b ? a : b, pickMax = (a, b) => a > b ? a : b, lo = reach(q, W, H, r, pickMin), hi = reach(q, W, H, r, pickMax);
    const o = q.slice(), top = new Uint8Array(q.length), side = new Float32Array(q.length).fill(-1), A = new Float32Array(q.length), B = new Float32Array(q.length), R = Math.round(r * 2.2), st = Math.max(1, Math.round(R / 5)), ks = -1 / (R * R * .7);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, d = hi[p] - lo[p]; if (d < .05 * (.4 + hi[p])) continue;
      let wa = 1e-6, wb = 1e-6, ca = 1e-4, cb = 1e-4, qa = hi[p] * 1e-6, qb = lo[p] * 1e-6; const P = p * 4;
      for (let j = -R; j <= R; j += st) { const Y = y + j; if (Y < 0 || Y >= H) continue; for (let i = -R; i <= R; i += st) { const X = x + i; if (X < 0 || X >= W) continue;
        const t = Y * W + X, k = (q[t] - lo[p]) / d, near = k > .8 && k < 1.3; if (!near && !(k < .2 && k > -.3)) continue; const s = Math.exp((i * i + j * j) * ks);
        let c = 1; if (px) { const T = t * 4, e = (px[T] - px[P]) ** 2 + (px[T + 1] - px[P + 1]) ** 2 + (px[T + 2] - px[P + 2]) ** 2; c = Math.exp(-e / 900); }
        if (near) { wa += s; ca += s * c; qa += s * q[t]; } else { wb += s; cb += s * c; qb += s * q[t]; } } }
      A[p] = qa / wa; B[p] = qb / wb; side[p] = 1 / (1 + Math.exp(-(Math.log(ca / wa * wb / cb) * .9 + 5 * ((q[p] - lo[p]) / d - .5)))); }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (side[p] < 0) continue; let a = 0, n = 0; // tidy up single stray points
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const v = side[Y * W + X]; if (v >= 0) { a += v; n++; } }
      top[p] = a > n / 2 ? 2 : 1; }
    // a piece that isn't joined to the surface it was given to is a mistake: a hole in a sleeve, a crumb on a wall
    const sure = new Uint8Array(q.length), todo = []; for (let p = 0; p < q.length; p++) if (top[p]) for (const t of [p - 1, p + 1, p - W, p + W]) if (t >= 0 && t < q.length && !top[t] && Math.abs(q[t] - (top[p] > 1 ? A[p] : B[p])) < .3 * (A[p] - B[p])) { sure[p] = 1; todo.push(p); break; }
    while (todo.length) { const p = todo.pop(); for (const t of [p - 1, p + 1, p - W, p + W]) if (t >= 0 && t < q.length && top[t] === top[p] && !sure[t]) { sure[t] = 1; todo.push(t); } }
    for (let p = 0; p < q.length; p++) if (top[p]) o[p] = top[p] > 1 === !!sure[p] ? A[p] : B[p];
    if (!px) return o;
    // blend the re-made strip into the rest of its surface, or the seam would catch the light
    const strip = reach(Float32Array.from(top, v => v ? 1 : 0), W, H, r, pickMax), list = []; for (let p = 4 * W; p < q.length - 4 * W; p++) if (strip[p]) list.push(p);
    for (const s of [1, 2, 3, 4, 4, 3, 2, 1]) for (const v of [s, s * W]) { const was = o.slice(); for (const p of list) { const c = was[p], l = was[p - v], r = was[p + v], t = .06 * (.4 + c); if (Math.abs(l - c) < t && Math.abs(r - c) < t) o[p] = (2 * c + l + r) / 4; } }
    return o;
  }
  // For every point: how far is the nearest outline where something else lies behind, and in which direction?
  function rims(q, W, H) {
    const N = W * H, ex = new Float32Array(N).fill(1e4), ey = new Float32Array(N).fill(1e4), drop = (p, t) => q[p] - q[t] > .035 * (.4 + q[p]);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (drop(p, p - 1) || drop(p, p + 1) || drop(p, p - W) || drop(p, p + W)) ex[p] = ey[p] = 0; }
    const look = (p, x, y, i, j) => { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) return; const t = Y * W + X, a = ex[t] + i, b = ey[t] + j; if (Math.abs(q[t] - q[p]) < .05 * (.4 + q[p]) && a * a + b * b < ex[p] ** 2 + ey[p] ** 2) { ex[p] = a; ey[p] = b; } };
    for (let k = 0; k < 2; k++) {
      for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) { const p = y * W + x; look(p, x, y, -1, 0); look(p, x, y, 0, -1); look(p, x, y, -1, -1); look(p, x, y, 1, -1); } for (let x = W - 1; x >= 0; x--) look(y * W + x, x, y, 1, 0); }
      for (let y = H - 1; y >= 0; y--) { for (let x = W - 1; x >= 0; x--) { const p = y * W + x; look(p, x, y, 1, 0); look(p, x, y, 0, 1); look(p, x, y, 1, 1); look(p, x, y, -1, 1); } for (let x = 0; x < W; x++) look(y * W + x, x, y, -1, 0); }
    }
    // direction and distance, evened out so the pixel steps of an outline don't show up as ripples
    let far = new Float32Array(N), dx = new Float32Array(N), dy = new Float32Array(N); for (let p = 0; p < N; p++) { const l = far[p] = Math.min(9e3, Math.hypot(ex[p], ey[p])); if (l && l < 200) { dx[p] = ex[p] / l; dy[p] = ey[p] / l; } }
    for (const s of [1, 2, 4, 6, 3, 1]) for (const v of [s, s * W]) { const F = far.slice(), X = dx.slice(), Y = dy.slice(); for (let p = v; p < N - v; p++) { if (far[p] > 200) continue; let n = 2, a = far[p] * 2, b = dx[p] * 2, c = dy[p] * 2; for (const t of [p - v, p + v]) if (Math.abs(q[t] - q[p]) < .05 * (.4 + q[p]) && far[t] < 200) { a += far[t]; b += dx[t]; c += dy[t]; n++; } F[p] = a / n; X[p] = b / n; Y[p] = c / n; } far = F; dx = X; dy = Y; }
    return [far, dx, dy];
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

  // est: { w, h, d }, larger = nearer. W, H: size of the map. far: how many times further the back is than the front. px: the picture's colours at W x H.
  function build(est, W, H, far = 2.8, px = null) {
    const m = Math.max(W, H), ax = 2 * TAN * W / m, ay = 2 * TAN * H / m;
    const sorted = Float32Array.from(est.d).sort(), lo = sorted[Math.floor(sorted.length * .002)], hi = sorted[Math.floor(sorted.length * .998)], k = 1 / far;
    let q = resize(est.d, est.w, est.h, W, H).map(v => k + (1 - k) * Math.max(-.02, Math.min(1.02, (v - lo) / (hi - lo || 1))));
    q = crisp(q, W, H, Math.max(1, Math.min(8, Math.ceil(2.4 * W / est.w))), px); q = calm(q, W, H, 1.2e-4, [1, 2, 4]);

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
    // ---------- bodies: a picture only shows fronts. Guess how thick things are, and let them curve away at their outlines ----------
    const [rim, ex, ey] = rims(q, W, H), body = new Float32Array(W * H * 2), f4 = 4, w4 = Math.ceil(W / f4), h4 = Math.ceil(H / f4); let half = new Float32Array(w4 * h4);
    for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) { const p = Math.min(H - 1, y * f4 + 2) * W + Math.min(W - 1, x * f4 + 2); half[y * w4 + x] = Math.min(m * .12, rim[p]); }
    half = resize(reach(half, w4, h4, Math.round(m * .05 / f4), (a, b) => a > b ? a : b), w4, h4, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, P = p * 4, z = 1 / q[p], one = ax / W * z, dist = rim[p], s = dist * one, R = Math.max(s, Math.max(3, half[p]) * one);
      body[p * 2] = q[p]; body[p * 2 + 1] = Math.min(4, .012 + 2 * Math.sqrt(Math.max(0, 2 * R * s - s * s)));
      const r = Math.min(m * .045, Math.max(3, half[p])); if (!px || dist >= r || label[p] === SKY) continue; // without a picture to go by, the shapes are exact already
      const l = Math.hypot(ex[p], ey[p]); if (l < .2) continue; const X = ex[p] / l, Y = -ey[p] / l, t = 1 - dist / r, tilt = Math.min(.92, t), more = tilt - (data[P + 1] * X + data[P + 2] * Y); if (more <= 0) continue; // already turned far enough
      const k = Math.min(1, more * 3) * t * t * (3 - 2 * t) * .85 * (1 - hold[p] * .8) * Math.min(1, l * 1.6), n = [data[P + 1] * (1 - k) + X * tilt * k, data[P + 2] * (1 - k) + Y * tilt * k, data[P + 3] * (1 - k) - Math.sqrt(1 - tilt * tilt) * k], L = Math.hypot(...n) || 1; for (let i = 0; i < 3; i++) data[P + 1 + i] = n[i] / L; }
    // what you can see faces you, at least a little
    if (px) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const P = (y * W + x) * 4, a = ((x + .5) / W - .5) * ax, b = (.5 - (y + .5) / H) * ay, l = Math.hypot(a, b, 1), t = .15 + (data[P + 1] * a + data[P + 2] * b + data[P + 3]) / l; if (t > 0) { data[P + 1] -= a / l * t; data[P + 2] -= b / l * t; data[P + 3] -= t / l; const L = Math.hypot(data[P + 1], data[P + 2], data[P + 3]); for (let i = 1; i < 4; i++) data[P + i] /= L; } }
    return { W, H, ax, ay, data, body, label, planes, shapes,
      // the 3D point under a spot in the picture (0..1, from the top left)
      at(u, v) { const x = Math.max(0, Math.min(W - 1, Math.floor(u * W))), y = Math.max(0, Math.min(H - 1, Math.floor(v * H))), p = (y * W + x) * 4, z = 1 / data[p]; return { p: [(u - .5) * ax * z, (.5 - v) * ay * z, z], n: [data[p + 1], data[p + 2], data[p + 3]] }; } };
  }
  return { build, TAN };
})();
