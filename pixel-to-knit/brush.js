// The brushing layer: a small map over the chart. Each spot stores which way the fibres were pulled,
// how much they were brushed out, and how long they are. Kept in chart pixels, so it survives stitch and size changes.
window.Brush = (() => {
  const R = 3, PAD = 8; // spots per pixel, and room for the widest border
  const make = (cols, rows) => { const w = (cols + 2 * PAD) * R, h = (rows + 2 * PAD) * R; return { w, h, cols, rows, d: new Float32Array(w * h * 4) }; }; // dir x, dir y, amount, length
  // one touch of the brush. x, y, rad in chart pixels (0,0 = top left of the art); dir is unit length, y up
  function dab(F, x, y, rad, dir, force, len, smooth, sy = 1) {
    const cx = (x + PAD) * R, cy = (y + PAD) * R, r = rad * R, ry = r / sy;
    for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(F.h - 1, cy + ry); j++) for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(F.w - 1, cx + r); i++) {
      const q = Math.hypot((i + .5 - cx) / r, (j + .5 - cy) / ry); if (q >= 1) continue;
      const k = (1 - q * q) ** 1.5 * force, p = (j * F.w + i) * 4, d = F.d;
      if (smooth) { d[p + 2] *= 1 - k; if (d[p + 2] < .03) d[p] = d[p + 1] = d[p + 2] = 0; continue; }
      const turn = Math.min(1, k * 2.2), fresh = d[p + 2] < .03;
      if (dir) { d[p] += (dir[0] - d[p]) * turn; d[p + 1] += (dir[1] - d[p + 1]) * turn; }
      d[p + 3] = fresh ? len : d[p + 3] + (len - d[p + 3]) * turn; d[p + 2] += (1 - d[p + 2]) * k;
    }
  }
  const pack = F => { const o = new Uint8Array(F.d.length); for (let i = 0; i < o.length; i++) o[i] = Math.round((i % 4 < 2 ? F.d[i] * .5 + .5 : F.d[i]) * 255); return o; };
  const unpack = (F, b) => { if (!b) F.d.fill(0); else for (let i = 0; i < b.length; i++) F.d[i] = i % 4 < 2 ? (Math.abs(b[i] - 127.5) < 1 ? 0 : b[i] / 127.5 - 1) : b[i] / 255; };
  const toText = b => { if (!b) return null; let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  const fromText = t => t ? Uint8Array.from(atob(t), c => c.charCodeAt(0)) : null;
  return { R, PAD, make, dab, pack, unpack, toText, fromText };
})();
