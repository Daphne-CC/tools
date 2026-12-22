// Pixel art -> stitch chart. Finds the pixel grid, reads one colour per cell, groups colours into yarns.
window.Grid = (() => {
  const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const enc = c => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)));
  const toLab = ([r, g, b]) => {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b),
      m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b),
      s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  };
  const fromLab = ([L, a, b]) => {
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(enc);
  };
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Any image source -> ImageData, transparent areas flattened onto white.
  function read(img) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const k = Math.min(1, 1600 / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return x.getImageData(0, 0, c.width, c.height);
  }

  // How much colour changes across each column (or row) boundary.
  function edges({ data, width: w, height: h }, vertical) {
    const n = vertical ? h : w, m = vertical ? w : h, sn = vertical ? w * 4 : 4, sm = vertical ? 4 : w * 4;
    const e = new Float64Array(n);
    for (let i = 1; i < n; i++) for (let j = 0; j < m; j++) {
      const p = i * sn + j * sm, q = p - sn;
      const d = Math.abs(data[p] - data[q]) + Math.abs(data[p + 1] - data[q + 1]) + Math.abs(data[p + 2] - data[q + 2]);
      if (d > 24) e[i] += Math.min(d, 200);
    }
    return e;
  }
  function wave(e, f) {
    let re = 0, im = 0, sum = 0, mean = 0;
    for (const v of e) mean += v; mean /= e.length;
    for (let i = 0; i < e.length; i++) { const a = 2 * Math.PI * f * i; re += (e[i] - mean) * Math.cos(a); im += (e[i] - mean) * Math.sin(a); sum += e[i]; }
    return { mag: sum ? Math.hypot(re, im) / sum : 0, ang: Math.atan2(im, re) };
  }

  // Pixel edges repeat at a fixed spacing, so they show up as a peak at that frequency and its multiples.
  // The lowest strong peak is the pixel size.
  // Clean pixel art (hard edges, few colours) needs no guessing: every square is one flat colour, so read it exactly.
  const MOST = 16;
  function flat({ data, width: w, height: h }) {
    const px = new Uint32Array(data.buffer, data.byteOffset, w * h), seen = new Set();
    for (const v of px) if (!seen.has(v)) { seen.add(v); if (seen.size > MOST) return 0; }
    if (seen.size < 2) return 0;
    const gcd = (a, b) => b ? gcd(b, a % b) : a; let g = gcd(w, h);
    for (let x = 1; x < w && g > 1; x++) if (x % g) for (let y = 0; y < h; y++) if (px[y * w + x] !== px[y * w + x - 1]) { g = gcd(g, x); break; }
    for (let y = 1; y < h && g > 1; y++) if (y % g) for (let x = 0; x < w; x++) if (px[y * w + x] !== px[(y - 1) * w + x]) { g = gcd(g, y); break; }
    return Math.max(w, h) / g <= 200 ? g : 0;
  }

  function detect(im) {
    const one = flat(im); if (one) return { size: one, ox: 0, oy: 0, sure: true, flat: true };
    const { width: w, height: h } = im, ex = edges(im, false), ey = edges(im, true), L = Math.max(w, h);
    const df = .12 / L, f0 = 7 / L, mags = [];
    for (let f = f0; f <= .5; f += df) mags.push((wave(ex, f).mag + wave(ey, f).mag) / 2);
    const top = Math.max(0, ...mags);
    let at = -1;
    for (let i = 1; i < mags.length - 1; i++)
      if (mags[i] > .62 * top && mags[i] >= mags[i - 1] && mags[i] >= mags[i + 1]) { at = i; break; }
    if (at < 0 || top < .28) return L <= 200 ? { size: 1, ox: 0, oy: 0, sure: true } : { size: L / 60, ox: 0, oy: 0, sure: false };
    const f = f0 + at * df, size = 1 / f, off = e => ((wave(e, f).ang / (2 * Math.PI * f)) % size + size) % size;
    return { size, ox: off(ex), oy: off(ey), sure: true };
  }

  function cells(im, g) {
    const { data, width: w, height: h } = im, { size } = g;
    const span = (o, n) => { let a = o; while (a > size * .5) a -= size; if (a < -size * .5) a += size; return [a, Math.max(1, Math.round((n - a) / size - .02))]; };
    const [x0, cols] = span(g.ox, w), [y0, rows] = span(g.oy, h), out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const ch = [[], [], []], n = Math.min(5, Math.max(1, Math.round(size * .5)));
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const u = .25 + .5 * (i + .5) / n, v = .25 + .5 * (j + .5) / n;
        const x = Math.min(w - 1, Math.max(0, Math.floor(x0 + (c + u) * size))), y = Math.min(h - 1, Math.max(0, Math.floor(y0 + (r + v) * size)));
        for (let k = 0; k < 3; k++) ch[k].push(data[(y * w + x) * 4 + k]);
      }
      out.push(ch.map(a => a.sort((p, q) => p - q)[a.length >> 1]));
    }
    return { cols, rows, colours: out };
  }

  // Keep the colours of clean pixel art just as they are, most used first.
  function exact({ cols, rows, colours }) {
    const n = new Map(), keys = colours.map(hex); for (const k of keys) n.set(k, (n.get(k) || 0) + 1);
    const palette = [...n.keys()].sort((a, b) => n.get(b) - n.get(a)); return { cols, rows, palette, idx: keys.map(k => palette.indexOf(k)) };
  }

  // Merge similar colours until `want` yarns remain (0 = decide automatically).
  function yarns({ cols, rows, colours }, want) {
    let g = [];
    const labs = colours.map(toLab);
    for (const l of labs) {
      let b = null, bd = .035;
      for (const q of g) { const d = dist(q.c, l); if (d < bd) { bd = d; b = q; } }
      if (b) { b.n++; for (let k = 0; k < 3; k++) b.c[k] += (l[k] - b.c[k]) / b.n; } else g.push({ c: [...l], n: 1 });
    }
    if (g.length > 160) g = g.sort((a, b) => b.n - a.n).slice(0, 160);
    const min = labs.length * .0012;
    while (g.length > 1) {
      let bi = 0, bj = 1, bc = 1e9;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
        const a = g[i], b = g[j], d = dist(a.c, b.c);
        const c = want ? d * d * a.n * b.n / (a.n + b.n) : (Math.min(a.n, b.n) < min ? d * .1 : d);
        if (c < bc) { bc = c; bi = i; bj = j; }
      }
      if (want ? g.length <= want : (bc > .075 && g.length <= 12)) break;
      const a = g[bi], b = g[bj], n = a.n + b.n;
      a.c = a.c.map((v, k) => (v * a.n + b.c[k] * b.n) / n); a.n = n; g.splice(bj, 1);
    }
    g.sort((a, b) => b.n - a.n);
    return { cols, rows, palette: g.map(q => hex(fromLab(q.c))), idx: labs.map(l => { let b = 0, bd = 9; g.forEach((q, i) => { const d = dist(q.c, l); if (d < bd) { bd = d; b = i; } }); return b; }) };
  }
  return { read, detect, cells, yarns, exact, hex, rgb, lin };
})();
