// What the finished applique should look like: fabric with a weave, pieces with thickness, thread that lies on top and pulls the fabric down, all lit from one side.
const Sew = (() => {
  // yarn: width of a thread of the fabric, rough: how much it stands out, fuzz: uneven surface, thick: height of a layer. All in mm, larger than life so they can be seen.
  const CLOTH = { cotton: { name: 'Cotton', yarn: .4, rough: .045, fuzz: .025, thick: .3 }, linen: { name: 'Linen', yarn: .75, rough: .1, fuzz: .06, thick: .38 }, felt: { name: 'Felt', yarn: 0, rough: 0, fuzz: .16, thick: .85 } }, STEP = 20;
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  // A square of soft noise that repeats, about 0 on average.
  const N = 256; let noise = null; function speckle() {
    if (noise) return noise; noise = new Float32Array(N * N); let sum = 0;
    for (const [c, a] of [[2, .4], [4, .35], [16, .25]]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const m = N / c, i = x / c | 0, j = y / c | 0, u = x % c / c, v = y % c / c, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), h = (p, q) => hash(p % m + c * 991, q % m); noise[y * N + x] += a * ((h(i, j) * (1 - s) + h(i + 1, j) * s) * (1 - t) + (h(i, j + 1) * (1 - s) + h(i + 1, j + 1) * s) * t); }
    for (const v of noise) sum += v; for (let i = 0; i < noise.length; i++) noise[i] = (noise[i] - sum / noise.length) * 2; return noise;
  }
  // Two box blurs in each direction.
  function blur(src, w, h, r) {
    r = Math.round(r); if (r < 1) return src; let a = src, b = new Float32Array(src.length); const k = 1 / (2 * r + 1);
    const pass = (n, m, dn, dm) => { for (let j = 0; j < m; j++) { const o = j * dm, at = i => a[o + (i < 0 ? 0 : i >= n ? n - 1 : i) * dn]; let s = 0; for (let i = -r; i <= r; i++) s += at(i); for (let i = 0; i < n; i++) { b[o + i * dn] = s * k; s += at(i + r + 1) - at(i - r); } } if (a === src) a = new Float32Array(src.length); [a, b] = [b, a]; };
    pass(w, h, 1, w); pass(w, h, 1, w); pass(h, w, w, 1); pass(h, w, w, 1); return a;
  }
  // x, y: top left corner in mm, s: pixels per mm, w, h: size in pixels.
  // o: { cloth, turned, pad: 0 to 1, light: degrees, pieces: bottom first, thread: piece -> { hex, kind }, seam: (piece, kind) -> path }
  function bake(D, { x, y, s, w, h }, o) {
    const C = CLOTH[o.cloth], sheet = () => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); g.lineJoin = g.lineCap = 'round'; g.setTransform(s, 0, 0, s, -x * s, -y * s); return g; };
    const colour = sheet(), high = sheet(), thread = sheet(), cord = sheet(), pull = sheet(), read = g => g.getImageData(0, 0, w, h).data; colour.fillStyle = D.back; colour.fillRect(0, 0, D.W, D.H); high.globalCompositeOperation = 'lighter'; high.fillStyle = `rgb(${STEP},0,0)`;
    for (const p of o.pieces) {
      const q = Shapes.path(p.rings); colour.fillStyle = p.layer.hex; colour.fill(q, 'evenodd'); high.fill(q, 'evenodd');
      for (const g of [thread, cord, pull]) { g.globalCompositeOperation = 'destination-out'; g.fill(q, 'evenodd'); g.globalCompositeOperation = 'source-over'; }
      const { hex, kind } = o.thread(p); if (kind === 'none') continue; const l = o.seam(p, kind), t = Math.max(kind === 'satin' ? .8 : Stitch.WIDE, 1 / s);
      thread.lineWidth = t; thread.strokeStyle = hex; thread.stroke(l); pull.lineWidth = 1; pull.stroke(l); for (const [k, v] of [[1, 110], [.7, 190], [.35, 255]]) { cord.lineWidth = t * k; cord.strokeStyle = `rgb(${v},${v},${v})`; cord.stroke(l); }
    }
    const c = read(colour), hi = read(high), th = read(thread), co = read(cord), pu = read(pull), n = w * h, H = new Float32Array(n), P = new Float32Array(n), Z = new Float32Array(n); for (let i = 0; i < n; i++) { H[i] = hi[4 * i] / STEP; P[i] = pu[4 * i + 3] / 255; }
    const body = blur(H, w, h, (o.turned ? .38 : C.yarn ? .12 : .3) * s), soft = blur(H, w, h, .7 * s), near = blur(P, w, h, .5 * s), far = o.pad ? blur(P, w, h, 3.2 * s) : null, grain = speckle(), res = C.yarn ? Math.max(0, Math.min(1, (C.yarn * s - 1.6) / 2)) : 0;
    // the weave, worked out once for every column and row
    const yarn = (m, from, seed) => Array.from({ length: m }, (_, i) => { const v = (from + i / s) / (C.yarn || 1), k = Math.floor(v); return [k & 1, Math.sin(Math.PI * (v - k)), hash(k, seed) - .5]; }), U = yarn(w, x, 7), V = yarn(h, y, 13), G = 5, wear = new Float32Array(n);
    for (let j = 0, i = 0; j < h; j++) { const [a, sv, rv] = V[j], gy = (Math.floor((y + j / s) * G) & (N - 1)) * N, ly = (Math.floor((y + j / s) * .6) & (N - 1)) * N; for (let k = 0; k < w; k++, i++) {
      const [b, su, ru] = U[k], fuzz = grain[gy + (Math.floor((x + k / s) * G) & (N - 1))], on = th[4 * i + 3] / 255, up = (a ^ b) ? su * (.45 + .55 * sv) : sv * (.45 + .55 * su), cloth = res * C.rough * up + C.fuzz * fuzz;
      Z[i] = body[i] * C.thick + cloth * (1 - on) - .22 * near[i] + on * co[4 * i] / 255 * .28 - (far ? far[i] * 5 * o.pad : 0); wear[i] = 1 + ((a ^ b) ? ru : rv) * (C.yarn ? .1 : 0) * (.35 + .65 * res) + fuzz * C.fuzz * 1.2 - res * (1 - up) * C.rough * 1.6;
    } }
    const A = o.light * Math.PI / 180, lx = Math.cos(A) * .62, ly = Math.sin(A) * .62, lz = .78, out = new ImageData(w, h), px = out.data, sx = Math.round(Math.cos(A) * .9 * s), sy = Math.round(Math.sin(A) * .9 * s);
    for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) {
      const l = k ? i - 1 : i, r = k < w - 1 ? i + 1 : i, u = j ? i - w : i, d = j < h - 1 ? i + w : i, gx = (Z[r] - Z[l]) * s / 2, gy = (Z[d] - Z[u]) * s / 2, len = 1 / Math.sqrt(1 + gx * gx + gy * gy), lit = (lz - gx * lx - gy * ly) * len / lz, on = th[4 * i + 3] / 255;
      const q = Math.max(0, Math.min(h - 1, j + sy)) * w + Math.max(0, Math.min(w - 1, k + sx)), cast = Math.max(0, Math.min(1, soft[q] - soft[i])) * Math.min(1, C.thick * 1.3) * (1 - on * .6), under = near[i] * (1 - on) * .22;
      const m = Math.max(.25, .3 + .7 * lit) * (1 - .5 * cast) * (1 - under) * (1 - on + on * (.72 + .32 * co[4 * i] / 255)) * (wear[i] * (1 - on) + on), shine = on * Math.max(0, lit - .98) * 90 + Math.max(0, lit - 1.05) * 26;
      for (let e = 0; e < 3; e++) px[4 * i + e] = (c[4 * i + e] * (1 - on) + on * th[4 * i + e]) * m + shine; px[4 * i + 3] = 255;
    }
    colour.putImageData(out, 0, 0); return colour.canvas;
  }
  return { bake, CLOTH };
})();
