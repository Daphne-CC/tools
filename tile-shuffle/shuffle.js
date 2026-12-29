// The ways to rearrange pieces. No drawing here.
// A layout is a list: layout[place] = piece * 8 + turn. Turn is 0 to 3 quarter turns, plus 4 when mirrored.
window.Shuffle = (() => {
  const rnd = n => Math.floor(Math.random() * n), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const some = (list, part, least) => mix(list).slice(0, clamp(Math.round(list.length * part), least, list.length));
  // everyone moves on by n places in the list
  const pass = (src, list, n = 1) => list.forEach((p, i) => src[p] = list[(i + n) % list.length]);
  const slide = (src, list) => list.length > 1 && pass(src, list, 1 + rnd(list.length - 1));

  // Each style fills src: src[place] = the place its new content comes from. all = places in the area, part = how many of them, 0 to 1.
  const rowsOf = q => q.lines(p => Math.floor(p / q.C)), colsOf = q => q.lines(p => p % q.C);
  const whole = (q, line, cross) => { // whole rows or columns trade places
    const keep = some([...new Set(q.all.map(line))], q.part, 2), lists = {};
    for (const p of q.all) if (keep.includes(line(p))) (lists[cross(p)] ||= []).push(p);
    for (const l of Object.values(lists)) pass(q.src, l.sort((a, b) => keep.indexOf(line(a)) - keep.indexOf(line(b))));
  };
  const sorted = (q, value) => { const to = some(q.all, q.part, 2).sort((a, b) => a - b), from = [...to].sort((a, b) => value(a) - value(b)); to.forEach((p, i) => q.src[p] = from[i]); };
  const styles = {
    any: q => pass(q.src, some(q.all, q.part, 2)),
    near: q => {
      const free = new Set(q.all); let left = Math.max(2, Math.round(q.all.length * q.part));
      for (const p of mix(q.all)) {
        if (left < 2) break; if (!free.has(p)) continue; const c = p % q.C;
        const n = mix([c > 0 ? p - 1 : -1, c < q.C - 1 ? p + 1 : -1, p - q.C, p + q.C].filter(k => free.has(k)))[0]; if (n === undefined) continue;
        q.src[p] = n; q.src[n] = p; free.delete(p); free.delete(n); left -= 2;
      }
    },
    inRows: q => rowsOf(q).forEach(l => pass(q.src, some(l, q.part, 2))),
    inCols: q => colsOf(q).forEach(l => pass(q.src, some(l, q.part, 2))),
    swapRows: q => whole(q, p => Math.floor(p / q.C), p => p % q.C),
    swapCols: q => whole(q, p => p % q.C, p => Math.floor(p / q.C)),
    slideRows: q => some(rowsOf(q), q.part, 1).forEach(l => slide(q.src, l)),
    slideCols: q => some(colsOf(q), q.part, 1).forEach(l => slide(q.src, l)),
    swirl: q => {
      const at = p => [Math.floor(p / q.C), p % q.C], ang = p => { const [r, c] = at(p); return Math.atan2((r + .5) / q.R - .5, (c + .5) / q.C - .5); };
      some(q.lines(p => { const [r, c] = at(p); return Math.min(r, c, q.R - 1 - r, q.C - 1 - c); }), q.part, 1).forEach(l => slide(q.src, l.sort((a, b) => ang(a) - ang(b))));
    },
    mirror: q => some(rowsOf(q), q.part, 1).forEach(l => l.forEach((p, i) => q.src[p] = l[l.length - 1 - i])),
    flip: q => some(colsOf(q), q.part, 1).forEach(l => l.forEach((p, i) => q.src[p] = l[l.length - 1 - i])),
    light: q => sorted(q, q.light),
    hue: q => sorted(q, q.hue)
  };

  // Each area says whether a spot is inside. u and v run 0 to 1 across and down, s is the area size, 0 to 1.
  const areas = {
    all: () => () => true,
    centre: s => (u, v) => Math.max(Math.abs(u - .5), Math.abs(v - .5)) <= s / 2,
    edges: s => (u, v) => Math.min(u, v, 1 - u, 1 - v) <= s / 2,
    circle: s => (u, v, k) => Math.hypot((u - .5) * Math.max(1, k), (v - .5) * Math.max(1, 1 / k)) <= s / 2,
    left: s => u => u <= s, right: s => u => u >= 1 - s, top: s => (u, v) => v <= s, bottom: s => (u, v) => v >= 1 - s,
    diagonal: s => (u, v) => Math.abs(u - v) <= s / 2,
    checks: () => (u, v, k, r, c) => (r + c) % 2 === 0,
    patch: s => { const a = Math.random() * (1 - s), b = Math.random() * (1 - s); return (u, v) => u >= a && u <= a + s && v >= b && v <= b + s; }
  };

  // g = { rows, cols, ratio (width / height), light, hue (one value per piece), mask (painted places) }
  function run(layout, g, o) {
    const inside = o.area === 'paint' ? (u, v) => g.mask[Math.floor(v * g.rows) * g.cols + Math.floor(u * g.cols)] : areas[o.area](o.size);
    let out = [...layout];
    const most = Math.max(1, Math.floor(Math.max(g.rows, g.cols) / 2)), passes = o.chunk === 'mixed' ? [[4, 1], [2, .5], [1, .2]] : [[+o.chunk, 1]];
    for (let [b, share] of passes) {
      b = Math.min(b, most, g.rows, g.cols); const R = Math.floor(g.rows / b), C = Math.floor(g.cols / b), r0 = rnd(g.rows % b + 1), c0 = rnd(g.cols % b + 1);
      const cells = p => { const l = [], r = r0 + Math.floor(p / C) * b, c = c0 + p % C * b; for (let y = 0; y < b; y++) for (let x = 0; x < b; x++) l.push((r + y) * g.cols + c + x); return l; };
      const all = []; for (let p = 0; p < R * C; p++) { const r = Math.floor(p / C), c = p % C; if (inside((c0 + (c + .5) * b) / g.cols, (r0 + (r + .5) * b) / g.rows, g.ratio, r, c)) all.push(p); }
      if (all.length < 2) continue;
      const now = out, mean = v => p => cells(p).reduce((a, i) => a + v[now[i] >> 3], 0) / (b * b);
      const q = { R, C, all, part: o.amount * share, src: Array.from({ length: R * C }, (_, i) => i), light: mean(g.light), hue: mean(g.hue), lines: f => { const m = {}; for (const p of all) (m[f(p)] ||= []).push(p); return Object.values(m); } };
      styles[o.style](q); out = [...now];
      q.src.forEach((s, p) => { if (s !== p) { const a = cells(p), z = cells(s); a.forEach((i, k) => out[i] = now[z[k]]); } });
    }
    if (o.turn !== 'none') out = out.map((v, i) => v === layout[i] ? v : (v >> 3) * 8 + (o.turn === 'quarter' ? rnd(4) : o.turn === 'half' ? rnd(2) * 2 : o.turn === 'mirror' ? rnd(2) * 4 : rnd(8)));
    return out;
  }
  const one = a => a[rnd(a.length)];
  const surprise = () => ({ style: one(Object.keys(styles)), area: one(['all', 'all', ...Object.keys(areas)]), size: .3 + rnd(6) / 10, amount: one([.2, .4, .6, .8, 1, 1]), chunk: one(['1', '1', '2', '3', '4', 'mixed']) });
  return { run, surprise, areas, styles, rnd };
})();
