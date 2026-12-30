// A small PDF writer (paths, dashes and Helvetica), and the pattern laid out for home printing, a print shop or a cutting machine.
const Pattern = (() => {
  const K = 72 / 25.4, PINK = '#c01060', PAPER = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4] }, n2 = v => +v.toFixed(2);
  const tint = (hex, t = .75) => Trace.hex(Trace.rgb(hex).map(v => v + (255 - v) * t));
  const ruler = document.createElement('canvas').getContext('2d'), wide = (s, size, bold) => { ruler.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`; return ruler.measureText(s).width * size / 100 / K; }; // in mm

  // ---------- writer ----------
  // Millimetres from the top left, like everything else here.
  class Sheet {
    constructor(w, h) { this.w = w; this.h = h; this.o = []; }
    ink(hex, op) { this.o.push(Trace.rgb(hex).map(v => n2(v / 255)).join(' ') + ' ' + op); }
    path(rings, dx, dy, close) { const at = p => { let s = ''; for (let i = 0; i < p.length; i += 2) s += `${n2((p[i] + dx) * K)} ${n2((this.h - p[i + 1] - dy) * K)} `; return s; }; for (const r of rings) { const s = []; Vector.walk(r, (...p) => s.push(at(p) + 'm'), (...p) => s.push(at(p) + 'l'), (...p) => s.push(at(p) + 'c')); this.o.push(s.join(' ') + (close ? ' h' : '')); } }
    shape(rings, { fill, stroke = '#000000', lw = .8, dx = 0, dy = 0 } = {}) { if (fill) this.ink(fill, 'rg'); if (stroke) { this.ink(stroke, 'RG'); this.o.push(`${lw} w`); } this.path(rings, dx, dy, true); this.o.push(fill && stroke ? 'B*' : fill ? 'f*' : 'S'); }
    box(x, y, w, h, o) { this.shape([[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], o); }
    lines(runs, { stroke = PINK, lw = .6, dash = [2, 2], dx = 0, dy = 0 } = {}) { if (!runs.length) return; this.ink(stroke, 'RG'); this.o.push(`${n2(lw)} w 1 j [${dash.join(' ')}] 0 d`); this.path(runs, dx, dy, false); this.o.push('S [] 0 d 0 j'); }
    text(x, y, s, size = 10, { bold, centre, color = '#000000' } = {}) {
      s = [...s].map(c => c.charCodeAt(0) < 256 ? c : '’‘'.includes(c) ? "'" : '–—'.includes(c) ? '-' : '?').join(''); if (centre) { x -= wide(s, size, bold) / 2; y += size * .35 / K; }
      this.ink(color, 'rg'); this.o.push(`BT /${bold ? 'B' : 'F'} ${n2(size)} Tf ${n2(x * K)} ${n2((this.h - y) * K)} Td (${s.replace(/[\\()]/g, '\\$&')}) Tj ET`);
    }
    // shows part of a shared drawing through a window
    use(part, x, y, win) { this.o.push(`q ${win.map((v, i) => n2((i === 1 ? this.h - v - win[3] : v) * K)).join(' ')} re W n 1 0 0 1 ${n2(x * K)} ${n2((this.h - y - part.h) * K)} cm /X${part.n} Do Q`); }
  }
  async function write(title, pages, shared = []) {
    const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0)), out = [], at = []; let len = 0;
    const put = b => { if (typeof b === 'string') b = bytes(b); out.push(b); len += b.length; }, obj = (n, head, body) => { at[n] = len; put(`${n} 0 obj\n${head}`); if (body) { put('\nstream\n'); put(body); put('\nendstream'); } put('\nendobj\n'); };
    const pack = async s => new Uint8Array(await new Response(new Blob([bytes(s)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    put('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n'); const F = 6, P = F + shared.length, size = s => `[0 0 ${n2(s.w * K)} ${n2(s.h * K)}]`;
    shared.forEach((s, i) => s.n = i); const res = `<< /Font << /F 3 0 R /B 4 0 R >> /XObject << ${shared.map((s, i) => `/X${i} ${F + i} 0 R`).join(' ')} >> >>`;
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${P + 2 * i} 0 R`).join(' ')}] >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    obj(5, `<< /Title <FEFF${[...Array(title.length)].map((_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('')}> /Creator (Applique pattern) >>`);
    for (const s of shared) { const b = await pack(s.o.join('\n')); obj(F + s.n, `<< /Type /XObject /Subtype /Form /BBox ${size(s)} /Resources << /Font << /F 3 0 R /B 4 0 R >> >> /Filter /FlateDecode /Length ${b.length} >>`, b); }
    for (const [i, s] of pages.entries()) { const b = await pack(s.o.join('\n')); obj(P + 2 * i, `<< /Type /Page /Parent 2 0 R /MediaBox ${size(s)} /Resources ${res} /Contents ${P + 2 * i + 1} 0 R >>`); obj(P + 2 * i + 1, `<< /Filter /FlateDecode /Length ${b.length} >>`, b); }
    const start = len; put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${at.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF`);
    return new Blob(out, { type: 'application/pdf' });
  }

  // ---------- layout ----------
  const turn = t => { const f = ([x, y]) => [t.h - y, x]; return { ...t, w: t.h, h: t.w, rings: t.rings.map(r => Vector.map(r, f)), trim: t.trim.map(r => r.map(f)), tag: f(t.tag) }; };
  // Packs pieces onto shelves, tallest first. Returns pages of [piece, x, y], each with the height it uses.
  function shelves(items, W, H, gap = 5) {
    const pages = [];
    for (const t of [...items].sort((a, b) => b.h - a.h)) {
      let hit = null, page = null;
      for (page of pages) {
        hit = page.rows.find(r => t.h <= r.h + .01 && r.x + t.w <= W); if (hit) break;
        const l = page.rows.at(-1), y = l.y + l.h + gap; if (y + t.h <= H) { page.rows.push(hit = { y, h: t.h, x: 0 }); break; }
      }
      if (!hit) { hit = { y: 0, h: t.h, x: 0 }; pages.push(page = { rows: [hit], put: [] }); }
      page.put.push([t, hit.x, hit.y]); hit.x += t.w + gap; const l = page.rows.at(-1); page.used = l.y + l.h;
    }
    return pages;
  }
  function template(s, t, dx, dy) { s.shape(t.rings, { fill: tint(t.layer.hex), dx, dy }); s.lines(t.trim, { dx, dy }); s.text(t.tag[0] + dx, t.tag[1] + dy, t.id, Math.max(4.5, Math.min(18, t.r * 1.7)), { bold: true, centre: true }); }
  function guide(s, D, dx, dy) {
    s.box(dx, dy, D.W, D.H, { lw: .6 }); [...D.pieces].sort((p, q) => p.n - q.n).forEach(p => s.shape(p.rings, { fill: tint(p.layer.hex), dx, dy }));
    [...D.pieces].sort((p, q) => p.n - q.n).forEach(p => s.lines(p.hidden, { stroke: '#666666', lw: .5, dash: [3, 3], dx, dy })); [...D.pieces].sort((p, q) => p.n - q.n).forEach(p => s.text(p.x + dx, p.y + dy, p.id, Math.max(4.5, Math.min(16, p.r * 1.7)), { bold: true, centre: true }));
  }
  const five = v => Math.ceil((v + 20) / 50) * 5; // mm to cm, with a margin, in steps of 5
  // How much of each fabric to get, all its layers together and the background first. roll: width of the fabric in the shop, in cm.
  // Pieces are laid out the way they are sewn, 1 cm apart, so the weave runs the same way in all of them. off: cm to buy from the roll.
  function fabric(D, items, roll) {
    const usable = roll * 10 - 20, rect = (w, h) => { const a = five(w), b = five(h), fit = [[a, b], [b, a]].filter(q => q[0] <= roll).map(q => q[1]); return { w: a, h: b, off: fit.length ? Math.min(...fit) : 0 }; };
    return [{ name: D.ground, hex: D.back, ground: true, n: 0, letters: [], ...rect(D.W, D.H) }, ...[...new Set(items.map(t => t.layer.fab))].map(fab => {
      const its = items.filter(t => t.layer.fab === fab), least = Math.max(...its.map(t => t.w)), lay = W => { const [p] = shelves(its, W, Infinity, 10), w = five(Math.max(...p.put.map(([t, x]) => x + t.w))), h = five(p.used); return { w, h }; };
      const cost = q => q.w * q.h * (1 + .15 * Math.max(q.w / q.h, q.h / q.w)); // small, but not a long thin strip
      let best = null; for (let i = 0; i <= 12; i++) { const q = lay(least + Math.max(0, usable - least) * i / 12); if (!best || cost(q) < cost(best)) best = q; }
      return { id: fab.id, name: fab.name, hex: fab.hex, n: its.length, letters: [...new Set(its.map(t => t.layer.letter))], ...best, off: least <= usable ? lay(usable).h : 0 };
    })];
  }
  const amount = (f, roll) => `${f.w} x ${f.h} cm` + (f.off ? `, or ${f.off} cm off a ${roll} cm roll` : `. Wider than a ${roll} cm roll`);
  // Writes the list and returns where it ends.
  function shopping(s, x, y, list, { roll, threads }) {
    s.text(x, y, 'Fabric needed', 11, { bold: true }); for (const f of list) { y += 5.6; s.box(x, y - 3, 6, 7, { fill: f.hex, lw: .3 }); s.text(x + 8.5, y, f.ground ? `Background: ${f.name}` : `${f.name}: ${f.n} piece${f.n === 1 ? '' : 's'}, layer${f.letters.length > 1 ? 's' : ''} ${f.letters.join(', ')}`, 9.5, { bold: true }); s.text(x + 8.5, y += 4.2, amount(f, roll), 9.5); const t = threads && threads[f.id]; if (t && t.kind !== 'none') { y += 4.4; s.box(x + 8.5, y - 2.6, 7, 2.8, { fill: t.hex, lw: .3 }); s.text(x + 17, y, `${Trace.colourName(t.hex)} thread (${t.hex}), ${Stitch.NAMES[t.kind].toLowerCase()} stitch`, 9.5); } }
    s.text(x, y += 6.5, 'Rounded up, with 1 cm between pieces.', 8.5, { color: '#333333' }); return y;
  }
  const STEPS = {
    fusible: ['Print one page and measure the test square. If it is wrong, turn off "fit to page".', 'Tape tiled pages so the crosses line up (1 cm overlap). Blank pages are left out.', 'Trace each template onto the PAPER side of fusible web. They are already mirrored.', 'Cut the web roughly, iron it to the WRONG side of the fabric, then cut on the solid line.', 'Put the placement guide under a see-through non-stick pressing sheet and build from layer A up.', 'Pink dashes show the edge of the shape below. After fusing, trim the extra fabric flush there.', 'Fuse to the background, add stabiliser behind it, then stitch every edge.'],
    turned: ['Print one page and measure the test square. If it is wrong, turn off "fit to page".', 'Tape tiled pages so the crosses line up (1 cm overlap). Blank pages are left out.', 'Templates are face up, NOT mirrored. Trace onto the RIGHT side of the fabric.', 'Cut on the solid line. The pink dashes are the fold line.', 'Clip inner curves almost to the fold line. Turn the edges under, except where a higher piece covers them.', 'Position with the placement guide, layer A first, and stitch down each folded edge.'],
    laser: ['Use the cut file (SVG). It has one group per fabric, in real millimetres. Test on scrap fabric first.', 'Pieces are face up, NOT mirrored. Fuse web to the back of the fabric before cutting, right side up.', 'The width of the cut is not compensated. Add an offset in the machine software if pieces come out small.', 'Paper templates are included for checking sizes and labelling pieces.', 'Position with the placement guide, layer A first, then fuse and stitch.'],
  };
  const NAMES = { fusible: 'iron-on', turned: 'turned edge', laser: 'cutting machine' };

  function home(D, o, items) {
    const [A, B] = PAPER[o.paper], M = 10, uw = A - 2 * M, uh = B - 2 * M, pages = [], shared = [], face = o.method === 'fusible' ? 'mirrored' : 'face up';
    const page = foot => { const s = new Sheet(A, B); pages.push(s); s.text(A / 2, B - 5, `${foot}   |   page ${pages.length}   |   print at 100%, no scaling`, 7.5, { centre: true, color: '#333333' }); return s; };
    // cover
    const c = page('Overview'), k = Math.min(85 / D.W, 112 / D.H), small = r => Vector.map(r, ([x, y]) => [x * k + 12, y * k + 12]);
    c.box(12, 12, D.W * k, D.H * k, { fill: D.back, lw: .4 }); [...D.pieces].sort((p, q) => p.n - q.n).forEach(p => { c.shape(p.rings.map(small), { fill: p.layer.hex, stroke: null }); const t = o.threads && o.threads[p.layer.fab.id]; if (t) c.lines(Stitch.marks(D, p, t.kind, o.wide).map(small), { stroke: t.hex, lw: Math.max(.15, Stitch.WIDE * k * K), dash: [] }); });
    let y = 20; const x = 104; c.text(x, y, o.title, Math.min(20, 20 * (A - x - 12) / wide(o.title, 20, true)), { bold: true }); c.text(x, y += 9, `Finished size ${(D.W / 10).toFixed(1)} x ${(D.H / 10).toFixed(1)} cm`, 11); c.text(x, y += 6, `Method: ${NAMES[o.method]}, ${items.length} piece${items.length === 1 ? '' : 's'}`, 11);
    y = shopping(c, x, y + 11, fabric(D, items, o.roll), o);
    y = Math.max(y + 6, 92); c.box(x, y, 30, 30); c.text(x + 15, y + 15, '3 x 3 cm', 9, { bold: true, centre: true }); y = Math.max(138, y + 42); c.text(12, y, 'How to use it', 14, { bold: true });
    STEPS[o.method].forEach((t, i) => { c.text(12, y += 8, `${i + 1}.`, 10, { bold: true }); let l = ''; for (const w of t.split(' ')) { if (wide(`${l} ${w}`, 10) > A - 34) { c.text(19, y, l, 10); y += 5; l = w; } else l = l ? `${l} ${w}` : w; } c.text(19, y, l, 10); });
    // big drawings run over several sheets with a 1 cm overlap
    const cross = (s, x, y) => s.lines([[[x - 3, y], [x + 3, y]], [[x, y - 3], [x, y + 3]]], { dash: [] });
    function tiles(name, w, h, part, busy) {
      shared.push(part); const sx = uw - 10, sy = uh - 10, nc = Math.max(1, Math.ceil((w - 10) / sx)), nr = Math.max(1, Math.ceil((h - 10) / sy));
      for (let r = 0; r < nr; r++) for (let q = 0; q < nc; q++) {
        if (!busy(q * sx, r * sy, uw, uh)) continue; const s = page(`${name}: row ${r + 1} of ${nr}, column ${q + 1} of ${nc}`); s.uses = [part, M - q * sx, M - r * sy, [M, M, uw, uh]];
        s.after = () => { s.box(M, M, uw, uh, { stroke: '#aaaaaa', lw: .3 }); for (const f of [.2, .5, .8]) { if (q) cross(s, M + 5, M + uh * f); if (q < nc - 1) cross(s, M + uw - 5, M + uh * f); if (r) cross(s, M + uw * f, M + 5); if (r < nr - 1) cross(s, M + uw * f, M + uh - 5); } };
      }
    }
    const fits = t => t.w <= uw && t.h <= uh, big = [];
    for (const layer of new Set(items.map(t => t.layer))) {
      const few = []; for (let t of items.filter(t => t.layer === layer)) { if (!fits(t) && fits(turn(t))) t = turn(t); (fits(t) ? few : big).push(t); }
      for (const p of shelves(few, uw, uh)) { const s = page(`${layer.letter} ${layer.name}: templates, ${face}`); p.put.forEach(([t, x, y]) => template(s, t, M + x, M + y)); }
    }
    for (const t of big) { const s = new Sheet(t.w + 1, t.h + 1); template(s, t, .5, .5); tiles(`${t.id} (${t.layer.name}), ${face}`, t.w + 1, t.h + 1, s, (x, y, w, h) => Pieces.inside([x + w / 2, y + h / 2], t.rings[0]) || t.rings[0].some(([a, b]) => a >= x && a <= x + w && b >= y && b <= y + h)); }
    const g = new Sheet(D.W + 1, D.H + 1); guide(g, D, .5, .5);
    tiles('Placement guide, face up', D.W + 1, D.H + 1, g, (x, y, w, h) => { const m = D.mm; for (let v = Math.max(0, Math.floor(y / m)); v < Math.min(D.h, (y + h) / m); v++) for (let u = Math.max(0, Math.floor(x / m)); u < Math.min(D.w, (x + w) / m); u++) if (D.top[v * D.w + u]) return true; return false; });
    shared.forEach((s, i) => s.n = i); pages.forEach(s => { if (s.uses) { s.use(...s.uses); s.after(); } });
    return write(o.title, pages, shared);
  }
  function shop(D, o, items) {
    const a = new Sheet(Math.max(D.W + 40, 260), D.H + 60); guide(a, D, 20, 40); a.text(20, 20, 'Placement guide, full size, face up', 18, { bold: true }); a.text(20, 29, `Print at 100%. Outer line = ${(D.W / 10).toFixed(1)} x ${(D.H / 10).toFixed(1)} cm. Grey dashes = hidden under a higher piece.`, 11);
    const W = Math.max(860, 260, ...items.map(t => t.w)), [p] = shelves(items, W, Infinity), list = fabric(D, items, o.roll), b = new Sheet(W + 40, p.used + 90 + 15 * list.length); p.put.forEach(([t, x, y]) => template(b, t, 20 + x, 50 + y));
    b.text(20, 20, `Templates, full size, ${o.method === 'fusible' ? 'mirrored for fusible web' : 'face up'}`, 18, { bold: true }); b.text(20, 29, 'Cut on solid lines. See page 1 of the home PDF for the steps.', 11); b.box(W - 80, 34, 100, 10); b.text(W - 30, 39, 'this box is 10 x 1 cm', 11, { bold: true, centre: true });
    shopping(b, 20, p.used + 66, list, o);
    return write(`${o.title}, full size`, [a, b]);
  }
  // One group per fabric, laid out one under the other, in real millimetres.
  function cut(D, o, items) {
    const esc = s => s.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`), W = Math.max(600, ...items.map(t => t.w)); let y = 0, body = '';
    for (const layer of new Set(items.map(t => t.layer))) {
      const [p] = shelves(items.filter(t => t.layer === layer), W, Infinity, 4), L = layer.letter;
      body += `<g id="layer-${layer.key}" inkscape:groupmode="layer" inkscape:label="${esc(`${L} ${layer.name}`)}">\n` + p.put.map(([t, dx, dy]) => `<path id="${t.id}" d="${t.rings.map(r => Shapes.d(r, dx, dy + y)).join('')}"/>`).join('\n') + '\n</g>\n'; y += p.used + 20;
    }
    y -= 20; return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${n2(W)}mm" height="${n2(y)}mm" viewBox="0 0 ${n2(W)} ${n2(y)}" fill="none" stroke="#f00" stroke-width=".1">\n${body}</svg>\n`], { type: 'image/svg+xml' });
  }
  return { home, shop, cut, fabric, tint, PAPER };
})();
