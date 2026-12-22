// Photo -> pixel art. One colour per square, limited to a small set of colours that suit yarn.
window.Pixelate = (() => {
  const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const enc = c => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)));
  // OKLab: distances match how different two colours look
  const toLab = (r, g, b) => {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  };
  const fromLab = ([L, a, b]) => {
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(enc);
  };
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  // Shrink in halves so fine detail is averaged, not skipped. See-through areas become white.
  function shrink(src, w, h) {
    let c = document.createElement('canvas'), W = src.width, H = src.height, from = src;
    do {
      W = Math.max(w, Math.ceil(W / 2)); H = Math.max(h, Math.ceil(H / 2));
      c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: W === w && H === h });
      x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(from, 0, 0, W, H); from = c;
    } while (W > w || H > h);
    return c.getContext('2d').getImageData(0, 0, w, h).data;
  }

  // One colour per square. Where a square straddles an edge, take the larger side rather than a muddy mix.
  const Q = 4;
  function squares(src, cols, rows) {
    const w = cols * Q, px = shrink(src, w, rows * Q), out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const p = []; for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const k = ((r * Q + j) * w + c * Q + i) * 4; p.push(toLab(px[k], px[k + 1], px[k + 2])); }
      const mean = a => [0, 1, 2].map(k => a.reduce((s, q) => s + q[k], 0) / a.length), m = mean(p);
      let a = p.reduce((x, q) => d2(q, m) > d2(x, m) ? q : x), b = p.reduce((x, q) => d2(q, a) > d2(x, a) ? q : x), A = p, B = [];
      if (d2(a, b) > .012) for (let t = 0; t < 3; t++) { A = p.filter(q => d2(q, a) <= d2(q, b)); B = p.filter(q => d2(q, a) > d2(q, b)); if (!A.length || !B.length) break; a = mean(A); b = mean(B); }
      out.push(B.length ? (A.length >= B.length ? a : b) : m);
    }
    return out;
  }

  // Choose the colours: start with the ones that differ most, then settle each on the squares it covers.
  function palette(labs, k) {
    const bins = new Map();
    for (const l of labs) { const key = l.map(v => Math.round(v / .025)).join(), b = bins.get(key); if (b) { b.n++; for (let i = 0; i < 3; i++) b.s[i] += l[i]; } else bins.set(key, { n: 1, s: [...l] }); }
    // damped counts, so a small bright detail still earns a colour next to a big background
    const pts = [...bins.values()].map(b => ({ c: b.s.map(v => v / b.n), w: b.n ** .6 })), near = pts.map(() => 1e9), pal = [];
    let next = pts.reduce((a, b) => b.w > a.w ? b : a);
    while (pal.length < Math.min(k, pts.length)) { pal.push([...next.c]); let best = -1; pts.forEach((p, i) => { near[i] = Math.min(near[i], d2(p.c, next.c)); }); const from = near.map((d, i) => d * pts[i].w); from.forEach((v, i) => { if (v > best) { best = v; next = pts[i]; } }); if (best <= 0) break; }
    for (let t = 0; t < 24; t++) {
      const s = pal.map(() => [0, 0, 0, 0]);
      for (const p of pts) { let b = 0, bd = 1e9; pal.forEach((c, i) => { const d = d2(c, p.c); if (d < bd) { bd = d; b = i; } }); for (let i = 0; i < 3; i++) s[b][i] += p.c[i] * p.w; s[b][3] += p.w; }
      let moved = 0; s.forEach((q, i) => { if (q[3]) { const c = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; moved += d2(c, pal[i]); pal[i] = c; } }); if (moved < 1e-8) break;
    }
    return pal;
  }

  // src: anything drawable with width and height. size: squares along the longer side.
  function make(src, size, colours) {
    const k = size / Math.max(src.width, src.height), cols = Math.max(1, Math.round(src.width * k)), rows = Math.max(1, Math.round(src.height * k));
    const labs = squares(src, cols, rows), pal = palette(labs, colours);
    const idx = labs.map(l => { let b = 0, bd = 1e9; pal.forEach((c, i) => { const d = d2(c, l); if (d < bd) { bd = d; b = i; } }); return b; });
    // tidy lone squares that hardly differ from what surrounds them; clear dots such as eyes stay
    const was = [...idx];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const me = was[r * cols + c], n = {}; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && r + j >= 0 && r + j < rows && c + i >= 0 && c + i < cols) { const q = was[(r + j) * cols + c + i]; n[q] = (n[q] || 0) + 1; }
      if (n[me]) continue; const top = +(Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [me])[0]; if (d2(pal[top], pal[me]) < .02) idx[r * cols + c] = top;
    }
    // final yarn colours: the true average of the squares, leaning to the vivid ones so averaging doesn't dull bright colours
    const vivid = l => Math.hypot(l[1], l[2]);
    const out = pal.map((c, i) => {
      const own = labs.filter((_, k) => idx[k] === i); if (!own.length) return c; const s = [0, 0, 0, 0], strong = vivid(c) > .06;
      for (const l of own) { const w = strong ? vivid(l) ** 3 : 1; for (let k = 0; k < 3; k++) s[k] += l[k] * w; s[3] += w; }
      return s.slice(0, 3).map(v => v / s[3]);
    });
    return { cols, rows, idx, palette: out.map(fromLab) };
  }

  // Draw with every square z pixels wide, hard edges.
  function draw(art, canvas, z) {
    const s = document.createElement('canvas'); s.width = art.cols; s.height = art.rows; const x = s.getContext('2d'), im = x.createImageData(art.cols, art.rows);
    art.idx.forEach((p, i) => { im.data.set(art.palette[p], i * 4); im.data[i * 4 + 3] = 255; }); x.putImageData(im, 0, 0);
    canvas.width = art.cols * z; canvas.height = art.rows * z; const y = canvas.getContext('2d'); y.imageSmoothingEnabled = false; y.drawImage(s, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  return { make, draw };
})();
