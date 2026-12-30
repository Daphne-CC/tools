// Picture -> flat colour areas. A label map holds one number per pixel: which fabric that pixel belongs to.
const Trace = (() => {
  // ---------- pixel helpers, also used by pieces.js ----------
  // Distance from every pixel to the nearest pixel where src is set, and which pixel that is (Felzenszwalb and Huttenlocher).
  function distance(src, w, h) {
    const near = new Int32Array(w * h), d = new Float32Array(w * h), row = new Int32Array(w * h).fill(-1), v = new Int32Array(w), z = new Float64Array(w + 1), f = new Float64Array(w);
    for (let i = 0; i < w * h; i++) row[i] = src[i] ? (i / w) | 0 : i >= w ? row[i - w] : -1;
    for (let y = h - 2; y >= 0; y--) for (let x = 0, i = y * w; x < w; x++, i++) { const b = row[i + w]; if (b >= 0 && (row[i] < 0 || b - y < y - row[i])) row[i] = b; }
    for (let y = 0; y < h; y++) {
      const o = y * w; let k = -1;
      for (let x = 0; x < w; x++) {
        if (row[o + x] < 0) continue; f[x] = (y - row[o + x]) ** 2; let s = -Infinity;
        while (k >= 0) { const q = v[k]; s = (f[x] + x * x - f[q] - q * q) / (2 * (x - q)); if (s <= z[k]) k--; else break; }
        k++; v[k] = x; z[k] = k ? s : -Infinity; z[k + 1] = Infinity;
      }
      if (k < 0) { for (let x = 0; x < w; x++) { d[o + x] = Infinity; near[o + x] = -1; } continue; }
      for (let x = 0, j = 0; x < w; x++) { while (z[j + 1] < x) j++; const q = v[j]; d[o + x] = Math.sqrt(f[q] + (x - q) ** 2); near[o + x] = row[o + q] * w + q; }
    }
    return { d, near };
  }
  // Connected areas of equal value. Value `skip` is left as 0.
  function areas(a, w, h, skip) {
    const id = new Int32Array(w * h), stack = new Int32Array(w * h), list = [null]; let n = 0;
    for (let s = 0; s < w * h; s++) {
      if (id[s] || a[s] === skip) continue;
      const val = a[s], c = { val, size: 0, x0: w, y0: h, x1: 0, y1: 0 }; let top = 0; stack[top++] = s; id[s] = ++n;
      while (top) {
        const i = stack[--top], x = i % w, y = (i - x) / w; c.size++;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x && !id[i - 1] && a[i - 1] === val) { id[i - 1] = n; stack[top++] = i - 1; }
        if (x < w - 1 && !id[i + 1] && a[i + 1] === val) { id[i + 1] = n; stack[top++] = i + 1; }
        if (y && !id[i - w] && a[i - w] === val) { id[i - w] = n; stack[top++] = i - w; }
        if (y < h - 1 && !id[i + w] && a[i + w] === val) { id[i + w] = n; stack[top++] = i + w; }
      }
      list.push(c);
    }
    return { id, list };
  }

  // ---------- colour ----------
  const lin = Float32Array.from({ length: 256 }, (_, i) => (i /= 255) <= .04045 ? i / 12.92 : ((i + .055) / 1.055) ** 2.4);
  const cube = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  function lab(r, g, b) {
    r = lin[r]; g = lin[g]; b = lin[b];
    const x = cube((.4124 * r + .3576 * g + .1805 * b) / .9505), y = cube(.2126 * r + .7152 * g + .0722 * b), z = cube((.0193 * r + .1192 * g + .9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const gap = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  function colourName(h) {
    const [r, g, b] = rgb(h), [L, A, B] = lab(r, g, b), c = Math.hypot(A, B), a = (Math.atan2(B, A) * 180 / Math.PI + 360) % 360;
    if (L < 17 && c < 18) return 'Black'; if (c < 9) return L > 90 ? 'White' : L > 65 ? 'Light grey' : L > 35 ? 'Grey' : 'Dark grey';
    if (a > 40 && a < 95 && L < 55) return 'Brown'; if (a > 60 && a < 110 && L > 82 && c < 32) return 'Cream';
    const base = a < 20 || a >= 345 ? (L > 62 ? 'Pink' : 'Red') : a < 45 ? (L > 72 ? 'Peach' : 'Red') : a < 75 ? 'Orange' : a < 102 ? 'Yellow' : a < 122 ? 'Lime' : a < 170 ? 'Green' : a < 225 ? 'Teal' : a < 300 ? 'Blue' : a < 330 ? 'Purple' : 'Pink';
    return L < 28 ? 'Dark ' + base.toLowerCase() : L > 78 && !/Yellow|Lime|Peach|Pink/.test(base) ? 'Light ' + base.toLowerCase() : base;
  }

  // ---------- read ----------
  // Shrinks the picture and calms its texture without softening edges: each pixel becomes the mean of nearby pixels that look like it.
  const SIDE = 1100;
  function read(im) {
    const k = Math.min(1, SIDE / Math.max(im.width, im.height)), w = Math.max(8, Math.round(im.width * k)), h = Math.max(8, Math.round(im.height * k));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const g = canvas.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h);
    const raw = g.getImageData(0, 0, w, h).data; return { w, h, canvas, raw, px: calm(calm(raw, w, h), w, h) };
  }
  function calm(p, w, h) {
    const out = new Uint8ClampedArray(p.length), near = 34 * 34 * 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, r = p[i], g = p[i + 1], b = p[i + 2]; let R = 0, G = 0, B = 0, n = 0;
      for (let v = Math.max(0, y - 2), V = Math.min(h - 1, y + 2); v <= V; v++) for (let u = Math.max(0, x - 2), U = Math.min(w - 1, x + 2); u <= U; u++) {
        const j = (v * w + u) * 4, a = p[j], c = p[j + 1], e = p[j + 2];
        if ((a - r) * (a - r) + (c - g) * (c - g) + (e - b) * (e - b) < near) { R += a; G += c; B += e; n++; }
      }
      out[i] = R / n; out[i + 1] = G / n; out[i + 2] = B / n; out[i + 3] = 255;
    }
    return out;
  }

  // ---------- find the colours ----------
  function sample(im) {
    if (im.sample) return im.sample; const s = [], step = Math.max(1, Math.round(Math.sqrt(im.w * im.h / 16000)));
    for (let y = step >> 1; y < im.h; y += step) for (let x = step >> 1; x < im.w; x += step) { const i = (y * im.w + x) * 4, c = [im.px[i], im.px[i + 1], im.px[i + 2]]; s.push({ c, l: lab(...c) }); }
    return im.sample = s;
  }
  function cluster(s, k) {
    let seed = 7, best = null; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let go = 0; go < 4; go++) {
      const cen = [s[Math.floor(rnd() * s.length)].l]; const d = new Float64Array(s.length).fill(Infinity);
      while (cen.length < k) { let sum = 0; s.forEach((p, i) => { d[i] = Math.min(d[i], gap(p.l, cen.at(-1))); sum += d[i]; }); if (!sum) break; let t = rnd() * sum, i = 0; while (i < s.length - 1 && (t -= d[i]) > 0) i++; cen.push(s[i].l); }
      const own = new Uint8Array(s.length); let err = 0;
      for (let turn = 0; turn < 14; turn++) {
        const sum = cen.map(() => [0, 0, 0, 0]); err = 0;
        s.forEach((p, i) => { let b = 0, e = Infinity; for (let j = 0; j < cen.length; j++) { const q = gap(p.l, cen[j]); if (q < e) { e = q; b = j; } } own[i] = b; err += e; const m = sum[b]; m[0] += p.l[0]; m[1] += p.l[1]; m[2] += p.l[2]; m[3]++; });
        sum.forEach((m, j) => { if (m[3]) cen[j] = [m[0] / m[3], m[1] / m[3], m[2] / m[3]]; });
      }
      if (!best || err < best.err) best = { err, cen, own };
    }
    return best;
  }
  // k = 0 picks the number: keep adding colours until another one hardly helps.
  function palette(im, k) {
    const s = sample(im); let r = null;
    if (k) r = cluster(s, k); else for (let n = 2; n <= 8; n++) { const t = cluster(s, n); if (r && t.err > r.err * .8 && r.err / s.length < 250) break; r = t; if (t.err / s.length < 22) break; }
    const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
    return r.cen.map((c, j) => { const mine = s.filter((_, i) => r.own[i] === j).map(p => p.c); return mine.length ? hex([0, 1, 2].map(ch => mid(mine.map(m => m[ch])))) : null; }).filter((h, i, all) => h && all.indexOf(h) === i);
  }

  // ---------- label ----------
  function label(im, colours, simplify, minPx) {
    const { w, h, px, raw } = im, n = colours.length, pal = colours.map(c => lab(...rgb(c))), solid = colours.map(rgb), far = new Float32Array(n << 18), seen = new Uint8Array(1 << 18), key = new Uint32Array(w * h); let a = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < w * h; i++, j += 4) {
      const c = key[i] = (px[j] >> 2) << 12 | (px[j + 1] >> 2) << 6 | px[j + 2] >> 2; if (!seen[c]) { seen[c] = 1; const l = lab(px[j], px[j + 1], px[j + 2]); for (let k = 0; k < n; k++) far[c * n + k] = Math.sqrt(gap(l, pal[k])); }
      let b = 0; for (let k = 1; k < n; k++) if (far[c * n + k] < far[c * n + b]) b = k; a[i] = b;
    }
    a = agree(a, w, h, n, key, far, 1 + simplify * .6); a = unmix(a, w, h, raw, solid);
    if (simplify > 0) a = open(a, w, h, simplify);
    return blend(a, w, h, minPx);
  }
  // Pixels that could go either way side with their neighbours, which clears speckle and ragged edges in photos. Clear colours aren't affected.
  function agree(a, w, h, n, key, far, pull) {
    const near = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1], votes = new Uint8Array(n);
    for (let turn = 0; turn < 5; turn++) {
      let moved = 0; for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const o = a[i]; if (a[i - 1] === o && a[i + 1] === o && a[i - w] === o && a[i + w] === o) continue; votes.fill(0); for (const d of near) votes[a[i + d]]++;
        let b = o, e = far[key[i] * n + o] - pull * votes[o]; for (let k = 0; k < n; k++) if (votes[k]) { const t = far[key[i] * n + k] - pull * votes[k]; if (t < e - 1e-4) { e = t; b = k; } } if (b !== o) { a[i] = b; moved++; }
      }
      if (moved < 20) break;
    }
    return a;
  }
  // A blurred edge between red and white looks pink. Where a thin strip is better explained as a mix of the two solid areas beside it, share it between them.
  function unmix(a, w, h, raw, solid) {
    const e = distance(edges(a, w, h), w, h).d, out = a.slice(), R = 4;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (e[i] >= 2) continue; let set = 0; for (let v = Math.max(0, y - R), V = Math.min(h - 1, y + R); v <= V; v++) for (let u = Math.max(0, x - R), U = Math.min(w - 1, x + R); u <= U; u++) if (e[v * w + u] >= 2) set |= 1 << a[v * w + u];
      const c = [raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2]]; let best = Math.sqrt(gap(c, solid[a[i]])) * .6 - 4, to = a[i]; if (set & 1 << a[i]) best = Math.min(best, 24);
      for (let p = 0; p < solid.length; p++) if (set & 1 << p) for (let q = p + 1; q < solid.length; q++) if (set & 1 << q) {
        const P = solid[p], Q = solid[q], l = gap(P, Q); if (!l) continue; const t = Math.max(0, Math.min(1, ((c[0] - P[0]) * (Q[0] - P[0]) + (c[1] - P[1]) * (Q[1] - P[1]) + (c[2] - P[2]) * (Q[2] - P[2])) / l)), d = Math.sqrt(gap(c, P.map((v, k) => v + (Q[k] - v) * t))); if (d < best) { best = d; to = t < .5 ? p : q; }
      }
      out[i] = to;
    }
    return out;
  }
  function edges(a, w, h) { const e = new Uint8Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) e[i] = (x && a[i - 1] !== a[i]) || (x < w - 1 && a[i + 1] !== a[i]) || (y && a[i - w] !== a[i]) || (y < h - 1 && a[i + w] !== a[i]) ? 1 : 0; return e; }
  // Removes anything thinner than about twice r, such as blurred halos along edges. Those pixels go to the nearest solid area.
  function open(a, w, h, r) {
    const core = new Uint8Array(w * h); let some = false;
    const e = distance(edges(a, w, h), w, h).d; for (let i = 0; i < core.length; i++) if (e[i] >= r) core[i] = some = 1;
    if (!some) return a; const { near } = distance(core, w, h); return a.map((_, i) => a[near[i]]);
  }
  // Areas smaller than min pixels take the colour of the neighbour they touch most.
  function blend(a, w, h, min) {
    for (let turn = 0; turn < 8; turn++) {
      const { id, list } = areas(a, w, h, -1), touch = new Map(); list.forEach((c, i) => { if (c && c.size < min) touch.set(i, new Map()); });
      if (!touch.size || list.length < 3) break;
      const meet = (p, q) => { if (p === q) return; for (const [m, n] of [[p, q], [q, p]]) { const t = touch.get(m); if (t) t.set(n, (t.get(n) || 0) + (list[n].size < min ? 1 : 1000)); } };
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x < w - 1) meet(id[i], id[i + 1]); if (y < h - 1) meet(id[i], id[i + w]); }
      const val = list.map(c => c && c.val);
      for (const [i, t] of [...touch].sort((p, q) => list[p[0]].size - list[q[0]].size)) { let b = 0, m = -1; for (const [n, c] of t) if (c > m) { m = c; b = n; } if (b) val[i] = val[b]; }
      a = a.map((_, i) => val[id[i]]);
    }
    return a;
  }

  // ---------- first guess at the layers ----------
  // How long the shared edge between every two labels is.
  function contact(a, w, h) {
    const t = {}, add = (p, q) => { if (p !== q) { (t[p] ||= {})[q] = (t[p][q] || 0) + 1; (t[q] ||= {})[p] = (t[q][p] || 0) + 1; } };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x < w - 1) add(a[i], a[i + 1]); if (y < h - 1) add(a[i], a[i + w]); }
    return (p, q) => { const r = t[p] || {}, all = Object.values(r).reduce((m, v) => m + v, 0); return all ? (r[q] || 0) / all : 0; };
  }
  function layers(a, w, h, colours) {
    const info = colours.map((c, id) => ({ id, size: 0, n: 0, rim: 0, near: 0 })), mx = w * .08, my = h * .08;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const s = info[a[i]]; s.size++; if (!x || !y || x === w - 1 || y === h - 1) s.rim++; if (x < mx || y < my || x > w - mx || y > h - my) s.near++; }
    areas(a, w, h, -1).list.forEach(c => { if (c) info[c.val].n++; });
    const live = info.filter(s => s.size).sort((p, q) => q.size - p.size);
    const frame = live.length > 2 ? live.find(s => s.rim > .9 * 2 * (w + h - 2) && s.near > .85 * s.size) : null;
    const bg = live.find(s => s !== frame).id, used = {};
    // big whole shapes go at the bottom, scattered small ones on top
    const list = live.sort((p, q) => q.size / q.n - p.size / p.n).map(s => { const n = colourName(colours[s.id]); used[n] = (used[n] || 0) + 1; return { id: s.id, hex: colours[s.id], src: colours[s.id], name: used[n] > 1 ? `${n} ${used[n]}` : n, under: [], off: s === frame }; });
    // Two colours that share most of their edges make one thing, like spots on a frog. The lighter one goes underneath: dark fabric shows through light.
    const c = contact(a, w, h), light = l => lab(...rgb(l.src))[0];
    for (let n = 0; n < list.length; n++) for (let i = 0; i < list.length - 1; i++) { const p = list[i], q = list[i + 1]; if (p.id !== bg && q.id !== bg && !p.off && !q.off && c(p.id, q.id) > .35 && c(q.id, p.id) > .35 && info[p.id].size < 4 * info[q.id].size && light(q) > light(p) + 5) [list[i], list[i + 1]] = [q, p]; }
    return { list: rest(a, w, h, list, bg), bg };
  }
  // Works out which colours each one runs underneath, going by how much of their edges touch. list is bottom first.
  function rest(a, w, h, list, bg) { const c = contact(a, w, h); return list.map((l, i) => ({ ...l, under: l.id === bg || l.off ? [] : list.slice(i + 1).filter(t => t.id !== bg && !t.off && c(t.id, l.id) > .35).map(t => t.id) })); }
  return { distance, areas, read, palette, label, blend, layers, rest, colourName, rgb, hex };
})();
