{
  const $ = i => document.getElementById(i), view = $('view'), g = view.getContext('2d');
  // original is the opened picture, photo is the part of it in use after cropping.
  // layout[place] = which piece sits there and how it is turned (see shuffle.js). Pieces and places are numbered left to right, top to bottom.
  let original = null, crop = null, photo = null, name = 'picture', opened = 0, rows = 12, cols = 16, layout = [], past = [];

  let msgT; const say = (t, hold) => { $('msg').textContent = t; $('msg').hidden = !t; clearTimeout(msgT); if (t && !hold) msgT = setTimeout(() => $('msg').hidden = true, 7000); };

  // ---------- open ----------
  // Safari opens HEIC by itself. Elsewhere a decoder is fetched the first time one is needed. Photos never leave the device.
  let decoder = null;
  const heicReader = () => decoder ||= new Promise((ok, no) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js', integrity: 'sha256-meTRImkV21rIcLNwu9CGo0fx8BHQItSPz2vDRccmNLM=', crossOrigin: 'anonymous' });
    s.onload = () => ok(window.HeicTo); s.onerror = () => { decoder = null; no(new Error('offline')); }; document.head.append(s);
  });
  async function decode(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
      const head = new TextDecoder('latin1').decode(await file.slice(4, 32).arrayBuffer());
      if (!/^ftyp.*(hei[cxms]|hev[cxms]|mif1|msf1)/s.test(head)) throw e;
      say('Opening the HEIC photo…', true); const to = await heicReader(); return to({ blob: file, type: 'bitmap' });
    }
  }
  async function take(file, saved) { // saved: a project being opened again
    if (!file) return; const mine = ++opened; say(''); if (!saved) Projects.leave();
    try {
      const im = await decode(file); if (mine !== opened) return;
      Crop.close(); stop(); original = photo = im; crop = null; name = (file.name || 'picture').replace(/\.[^.]+$/, ''); say(''); $('empty').hidden = true; view.hidden = false;
      if ($('square').checked) { const wide = im.width >= im.height, few = Math.min($('rows').value, $('cols').value); $(wide ? 'rows' : 'cols').value = few; match(wide ? 'rows' : 'cols'); }
      if (saved) { UI.controls(saved.controls); if (saved.crop) { crop = saved.crop; trim(); } }
      cut(); UI.base('rows', 'cols'); if (!saved) return void Projects.begin(file);
      if (saved.layout.length === layout.length) { layout = saved.layout; mask = saved.mask; labels(); buttons(); draw(); }
    } catch (e) {
      if (mine !== opened) return; console.warn(e);
      say(e.message === 'offline' ? 'Opening HEIC photos needs an internet connection the first time. Connect and try again.' : 'That file didn’t open as an image. Try a PNG, JPG or HEIC.');
    }
  }
  $('open').onclick = $('empty').onclick = () => $('file').click();
  $('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => { e.preventDefault(); $('drop').hidden = false; });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  addEventListener('drop', e => { e.preventDefault(); $('drop').hidden = true; take(e.dataTransfer.files[0]); });
  addEventListener('paste', e => take([...e.clipboardData.files][0]));

  // ---------- crop ----------
  function trim() { const r = crop; photo = document.createElement('canvas'); photo.width = r.w; photo.height = r.h; photo.getContext('2d').drawImage(original, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); }
  $('cropButton').onclick = () => {
    stop(); halt(); clearHint(); drag = null; say(''); draw(); view.hidden = true;
    Crop.open(original, crop, r => {
      view.hidden = false; $('cropButton').focus({ preventScroll: true }); const c = crop || { x: 0, y: 0, w: original.width, h: original.height };
      if (!r || ['x', 'y', 'w', 'h'].every(k => r[k] === c[k])) return fit(); // nothing changed, so keep the arrangement
      crop = r; trim();
      if ($('square').checked) match('rows'); cut();
    });
  };

  // ---------- cut ----------
  // The picture keeps its size. Rows and columns only change the pieces, whose edges sit on whole pixels.
  const small = document.createElement('canvas'), tone = { light: [], hue: [] }; let mask = [];
  const line = (k, n, size) => Math.round(k * size / n);
  const cell = (i, W, H) => { const c = i % cols, r = Math.floor(i / cols), x = line(c, cols, W), y = line(r, rows, H); return [x, y, line(c + 1, cols, W) - x, line(r + 1, rows, H) - y]; };
  // with square pieces on, one slider sets the other
  function match(from) {
    const k = photo.width / photo.height, R = $('rows'), C = $('cols');
    if (from === 'rows') { C.value = Math.round(R.value * k); if (R.value * k > C.max) R.value = Math.round(C.value / k); }
    else { R.value = Math.round(C.value / k); if (C.value / k > R.max) C.value = Math.round(R.value * k); }
  }
  const whole = () => Array.from({ length: rows * cols }, (_, i) => i * 8), tidy = (l = layout) => l.every((v, i) => v === i * 8);
  function cut() {
    const r = rows, c = cols, old = mask; rows = +$('rows').value; cols = +$('cols').value; layout = whole(); past = [];
    mask = layout.map((_, i) => old[Math.floor((Math.floor(i / cols) + .5) / rows * r) * c + Math.floor((i % cols + .5) / cols * c)] || false);
    const m = document.createElement('canvas'); m.width = cols; m.height = rows; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(photo, 0, 0, cols, rows); const d = x.getImageData(0, 0, cols, rows).data;
    for (let i = 0; i < layout.length; i++) {
      const [R, G, B] = d.subarray(i * 4), hi = Math.max(R, G, B), n = hi - Math.min(R, G, B);
      tone.light[i] = .3 * R + .59 * G + .11 * B; tone.hue[i] = !n ? -1 : hi === R ? ((G - B) / n + 6) % 6 : hi === G ? (B - R) / n + 2 : (R - G) / n + 4;
    }
    halt(); drag = null; picked = -1; at = 0; labels(); fit(); buttons();
  }
  function fit() {
    if (!photo) return;
    const css = getComputedStyle($('stage')), dpr = devicePixelRatio || 1, room = (a, b, c) => Math.max(1, (a - parseFloat(b) - parseFloat(c)) * dpr);
    const k = Math.min(room($('stage').clientWidth, css.paddingLeft, css.paddingRight) / photo.width, room($('stage').clientHeight, css.paddingTop, css.paddingBottom) / photo.height);
    const W = Math.max(1, Math.round(photo.width * k)), H = Math.max(1, Math.round(photo.height * k));
    if (view.width !== W || view.height !== H || small.of !== photo) {
      small.width = view.width = W; small.height = view.height = H; small.of = photo; view.style.width = W / dpr + 'px'; view.style.height = H / dpr + 'px';
      const s = small.getContext('2d'); s.imageSmoothingQuality = 'high'; s.drawImage(photo, 0, 0, W, H);
    }
    draw();
  }
  let next = 0; for (const k of ['rows', 'cols']) $(k).addEventListener('input', () => { if (photo && $('square').checked) match(k); labels(); if (photo) { cancelAnimationFrame(next); next = requestAnimationFrame(cut); } });
  $('square').onchange = () => { if (photo && $('square').checked) { match('cols'); labels(); cut(); } };
  new ResizeObserver(() => { if (photo) { drag = null; fit(); } }).observe($('stage'));

  // ---------- draw ----------
  let picked = -1, at = 0, keys = false, drag = null, moving = null, hint = 0; // picked = place waiting for its swap, at = keyboard position
  // draws a piece into a box. angle is in quarter turns, side is 1, or -1 when mirrored
  function piece(o, from, v, [x, y, w, h], angle = v & 3, side = v & 4 ? -1 : 1) {
    const [sx, sy, sw, sh] = cell(v >> 3, from.width, from.height);
    if (!angle && side === 1) return o.drawImage(from, sx, sy, sw, sh, x, y, w, h);
    const a = angle * Math.PI / 2, s = Math.abs(Math.sin(a)), W = w + (h - w) * s, H = h + (w - h) * s;
    o.save(); o.translate(x + w / 2, y + h / 2); o.rotate(a); o.scale(side || .001, 1); o.drawImage(from, sx, sy, sw, sh, -W / 2, -H / 2, W, H); o.restore();
  }
  const box = i => cell(i, view.width, view.height);
  function frame([x, y, w, h]) {
    const l = Math.max(2, Math.min(w, h, 60 * devicePixelRatio) * .08);
    for (const [c, d] of [['#000', l * 1.6], ['#cbabff', l]]) { g.strokeStyle = c; g.lineWidth = d; g.strokeRect(x + l / 2, y + l / 2, w - l, h - l); }
  }
  // The lines are drawn solid on their own sheet, then laid over the picture see-through, so crossings don't come out stronger.
  const net = document.createElement('canvas');
  function grid() {
    const W = view.width, H = view.height, kind = $('lines').value, dpr = devicePixelRatio || 1, l = Math.max(1, Math.round($('lineWidth').value * dpr)), dash = $('dash').value * dpr, color = $('lineColor').value;
    const key = [W, H, rows, cols, kind, l, dash, color].join(); if (net.key === key) return net;
    net.key = key; net.width = W; net.height = H; const o = net.getContext('2d'); o.strokeStyle = color; o.lineWidth = l; o.lineCap = kind === 'dotted' ? 'round' : 'butt';
    // a whole number of dashes fits each piece, so every crossing looks the same
    const pattern = size => {
      if (kind === 'solid') return; const step = size / Math.max(1, Math.round(size / (kind === 'dotted' ? l * 2.4 : dash * 1.8))), on = kind === 'dotted' ? .01 : step * .55;
      o.setLineDash([on, step - on]); o.lineDashOffset = on / 2;
    };
    const at = (k, n, size) => line(k, n, size) - (l >> 1) + l / 2;
    pattern(H / rows); o.beginPath(); for (let c = 1; c < cols; c++) { const x = at(c, cols, W); o.moveTo(x, 0); o.lineTo(x, H); } o.stroke();
    pattern(W / cols); o.beginPath(); for (let r = 1; r < rows; r++) { const y = at(r, rows, H); o.moveTo(0, y); o.lineTo(W, y); } o.stroke();
    return net;
  }
  const painting = () => $('area').value === 'paint' && brush !== 'move';
  function draw() {
    if (!photo) return; g.clearRect(0, 0, view.width, view.height);
    if (moving) moving.paint(moving.t); else layout.forEach((v, i) => piece(g, small, v, box(i)));
    if ($('lines').value !== 'off') { g.globalAlpha = $('lineAlpha').value / 100; g.drawImage(grid(), 0, 0); g.globalAlpha = 1; }
    if (hint || painting() && !playing && !moving) shade();
    if (picked >= 0) frame(box(picked));
    if (keys && document.activeElement === view) frame(box(at));
    if (drag?.far) {
      const b = box(drag.i); g.fillStyle = '#000000b8'; g.fillRect(...b); if (drag.over >= 0 && drag.over !== drag.i) frame(box(drag.over));
      const to = [drag.x - drag.dx, drag.y - drag.dy, b[2], b[3]]; piece(g, small, layout[drag.i], to); frame(to);
    }
  }
  // darkens what the shuffle will leave alone
  function shade() {
    const a = $('area').value, inside = a === 'paint' ? null : Shuffle.areas[a](+$('size').value / 100); g.fillStyle = '#000000b8';
    for (let i = 0; i < layout.length; i++) { const r = Math.floor(i / cols), c = i % cols; if (!(inside ? inside((c + .5) / cols, (r + .5) / rows, photo.width / photo.height, r, c) : mask[i])) g.fillRect(...box(i)); }
  }

  // ---------- move ----------
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const halt = () => { if (moving) cancelAnimationFrame(moving.id); moving = null; };
  function animate(ms, paint, done) {
    halt(); const t0 = performance.now(), me = moving = { t: 0, paint };
    const step = now => { me.t = Math.min(1, Math.max(0, now - t0) / ms); if (me.t < 1) me.id = requestAnimationFrame(step); else moving = null; draw(); if (me.t === 1) done?.(); };
    me.id = requestAnimationFrame(step);
  }
  function glide(old, ms = 450) {
    const from = []; old.forEach((v, i) => from[v >> 3] = i); const now = layout;
    const go = now.map((v, i) => i).filter(i => now[i] !== old[i]), stay = now.map((v, i) => i).filter(i => now[i] === old[i]);
    animate(ms, t => {
      const e = 1 - (1 - t) ** 3; for (const i of stay) piece(g, small, now[i], box(i));
      for (const i of go) {
        const v = now[i], w = old[from[v >> 3]], a = box(from[v >> 3]), b = box(i), side = k => k & 4 ? -1 : 1; let turn = (v & 3) - (w & 3); if (turn === 3) turn = -1; if (turn === -3) turn = 1;
        piece(g, small, v, [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, b[2], b[3]], (w & 3) + turn * e, side(w) + (side(v) - side(w)) * e);
      }
    });
  }
  // every column is a reel: it rolls down through random pieces and lands on the new layout, left to right
  function reels(old, ms, done) {
    const now = layout, strips = Array.from({ length: cols }, (_, c) => {
      const n = rows + Math.max(6, Math.round(rows * (.5 + 2 * c / cols))), s = [];
      for (let k = 0; k < n + rows; k++) s[k] = k < rows ? now[k * cols + c] : k < n ? now[Shuffle.rnd(now.length)] : old[(k - n) * cols + c];
      return { s, n };
    });
    animate(ms, t => strips.forEach(({ s, n }, c) => {
      const end = .5 + .5 * (c + 1) / cols, p = Math.min(1, t / end), pos = n * (1 - p) ** 2, first = Math.floor(pos);
      const x = line(c, cols, view.width), w = line(c + 1, cols, view.width) - x, h = view.height / rows;
      if (p === 1) for (let r = 0; r < rows; r++) piece(g, small, s[r], box(r * cols + c));
      else for (let k = first; k <= first + rows; k++) if (s[k] !== undefined) { const y = Math.round((k - pos) * h); piece(g, small, s[k], [x, y, w, Math.round((k + 1 - pos) * h) - y]); }
    }), done);
  }
  const pace = () => $('move').value * 1000; // how long a shuffle takes to move
  function show(old, how = $('motion').value, ms, done) {
    if (still.matches || how === 'cut') { halt(); draw(); done?.(); } else if (how === 'reels') reels(old, ms || pace(), done); else glide(old, ms);
  }

  // ---------- rearrange ----------
  function buttons() { for (const k of ['shuffle', 'play', 'spin']) $(k).disabled = !photo || layout.length < 2; $('surprise').disabled = $('shuffle').disabled; $('save').disabled = $('cropButton').disabled = !photo; $('undo').disabled = !past.length; $('reset').disabled = !photo || tidy() && !playing; }
  const remember = () => { past.push(layout); if (past.length > 200) past.shift(); };
  function arrange(to, motion, ms, done) { const old = layout; layout = to; picked = -1; drag = null; clearHint(); buttons(); show(old, motion, ms, done); }
  function swap(a, b, motion) { const to = [...layout]; [to[a], to[b]] = [to[b], to[a]]; remember(); arrange(to, motion); }
  const same = (a, b) => a.every((v, i) => v === b[i]);
  const options = () => ({ style: $('style').value, area: $('area').value, size: $('size').value / 100, amount: $('amount').value / 100, chunk: $('chunk').value, turn: $('turn').value });
  function mixed(o = options()) { const from = $('fresh').checked ? whole() : layout; return Shuffle.run(from, { rows, cols, ratio: photo.width / photo.height, light: tone.light, hue: tone.hue, mask }, o); }
  function shuffle() {
    stop(); const to = mixed(); if (same(to, layout)) return say($('area').value === 'paint' && !mask.includes(true) ? 'Paint over the pieces you want to shuffle first.' : 'Nothing moved. Try a bigger area, more pieces or another style.');
    remember(); arrange(to, undefined, pace());
  }
  $('shuffle').onclick = shuffle;
  $('surprise').onclick = () => { const s = Shuffle.surprise(); for (const k of ['style', 'area', 'chunk']) $(k).value = s[k]; $('size').value = s.size * 100; $('amount').value = s.amount * 100; labels(); shuffle(); };
  $('reset').onclick = () => { stop(); if (!tidy()) { remember(); arrange(whole(), 'glide'); } };
  const undo = () => { if (Crop.on) return; stop(); if (past.length) arrange(past.pop(), 'glide'); };
  $('undo').onclick = undo;
  addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } });

  // ---------- loop ----------
  let playing = false, timer = 0, last = 0, misses = 0;
  // now and then the picture comes back together, and never much later than the slider promises
  function lucky() {
    const p = $('back').value / 100; if (!p || tidy()) return false;
    if (Math.random() < p || ++misses >= 2 / p) { misses = 0; return true; } return false;
  }
  function another() { // a new layout that always differs from this one
    let to = mixed($('vary').checked ? { ...options(), ...Shuffle.surprise() } : options());
    for (let n = 0; n < 5 && (same(to, layout) || tidy(to)); n++) to = mixed({ ...options(), style: 'any', area: 'all', chunk: '1' });
    return to;
  }
  function beat() {
    const gap = $('speed').value * 1000; last = performance.now();
    arrange(lucky() ? whole() : another(), undefined, Math.min(pace(), gap * .9)); // a move always lands before the next one starts
    timer = setTimeout(beat, gap);
  }
  function stop() { if (!playing) return; playing = false; clearTimeout(timer); $('play').textContent = 'Play loop'; $('play').dataset.icon = 'play'; buttons(); draw(); }
  $('play').onclick = () => { if (playing) return stop(); remember(); playing = true; $('play').textContent = 'Stop loop'; $('play').dataset.icon = 'stop'; beat(); };

  // ---------- slot machine ----------
  $('spin').onclick = () => {
    if (moving?.spin) return; stop(); remember(); $('stage').classList.remove('win'); say(''); const win = lucky();
    arrange(win ? whole() : another(), 'reels', $('spinTime').value * 1000, () => { if (win) { say('Jackpot! The whole picture.'); void $('stage').offsetWidth; $('stage').classList.add('win'); } });
    if (moving) moving.spin = true; // hands off until it lands
  };

  // ---------- options ----------
  let brush = 'add';
  function labels() {
    $('rowsOut').textContent = $('rows').value; $('colsOut').textContent = $('cols').value;
    $('sizeOut').textContent = $('size').value + '%'; $('amountOut').textContent = $('amount').value + '%';
    for (const k of ['speed', 'move', 'spinTime']) $(k + 'Out').textContent = (+$(k).value).toFixed(1) + ' s'; $('backOut').textContent = +$('back').value ? $('back').value + '%' : 'Never';
    $('lineAlphaOut').textContent = $('lineAlpha').value + '%'; $('lineWidthOut').textContent = $('lineWidth').value + ' px'; $('dashOut').textContent = $('dash').value + ' px';
    $('lineRows').hidden = $('lines').value === 'off'; $('dashRow').hidden = $('lines').value !== 'dashed'; $('moveRow').hidden = $('motion').value === 'cut';
    $('sizeRow').hidden = ['all', 'checks', 'paint'].includes($('area').value); $('paintRow').hidden = $('area').value !== 'paint'; view.classList.toggle('paint', painting());
  }
  let hintT; const clearHint = () => { clearTimeout(hintT); hint = 0; };
  function peek() { labels(); if (!photo || playing || moving) return; clearHint(); if (!['all', 'patch', 'paint'].includes($('area').value)) { hint = 1; hintT = setTimeout(() => { hint = 0; draw(); }, 1400); } draw(); }
  $('area').onchange = $('size').oninput = peek; $('amount').oninput = $('spinTime').oninput = $('back').oninput = labels;
  for (const k of ['lines', 'lineColor', 'lineAlpha', 'lineWidth', 'dash']) $(k).oninput = () => { labels(); draw(); };
  // a new pace counts from the last shuffle, so the loop follows the slider at once
  $('speed').oninput = () => { labels(); if (playing) { clearTimeout(timer); timer = setTimeout(beat, Math.max(0, last + $('speed').value * 1000 - performance.now())); } };
  // reels need longer than a glide to read as rolling, until you set a time yourself
  let timed = false; $('move').oninput = () => { timed = true; labels(); };
  $('motion').onchange = () => { if (!timed) $('move').value = $('motion').value === 'reels' ? 1.6 : .6; labels(); if (!timed) UI.base('move'); };
  for (const b of $('brush').children) b.onclick = () => { brush = b.dataset.b; for (const o of $('brush').children) o.setAttribute('aria-pressed', o === b); labels(); draw(); };

  // ---------- by hand ----------
  function choose(i) { if (painting()) mask[i] = brush === 'add'; else if (picked < 0) picked = i; else if (picked === i) picked = -1; else return swap(picked, i, 'glide'); draw(); }
  function spot(e) {
    const b = view.getBoundingClientRect(), x = (e.clientX - b.left) * view.width / b.width, y = (e.clientY - b.top) * view.height / b.height; let i = -1;
    if (x >= 0 && y >= 0 && x < view.width && y < view.height) i = Math.floor(y / view.height * rows) * cols + Math.floor(x / view.width * cols);
    return { x, y, i };
  }
  view.onpointerdown = e => {
    if (e.button || drag || moving?.spin) return; const s = spot(e); if (s.i < 0) return; stop(); halt(); clearHint(); keys = false; at = s.i;
    view.setPointerCapture(e.pointerId); const b = box(s.i); drag = { id: e.pointerId, i: s.i, over: s.i, x: s.x, y: s.y, dx: s.x - b[0], dy: s.y - b[1], sx: e.clientX, sy: e.clientY, far: false, paint: painting() };
    if (drag.paint) mask[s.i] = brush === 'add'; draw();
  };
  view.onpointermove = e => {
    if (drag?.id !== e.pointerId) return; const s = spot(e);
    if (drag.paint) { // fill in between, so quick strokes leave no gaps
      const n = Math.ceil(Math.hypot((s.x - drag.x) / view.width * cols, (s.y - drag.y) / view.height * rows) * 2) || 1;
      for (let k = 1; k <= n; k++) { const c = Math.floor((drag.x + (s.x - drag.x) * k / n) / view.width * cols), r = Math.floor((drag.y + (s.y - drag.y) * k / n) / view.height * rows); if (c >= 0 && r >= 0 && c < cols && r < rows) mask[r * cols + c] = brush === 'add'; }
      drag.x = s.x; drag.y = s.y; return draw();
    }
    Object.assign(drag, { x: s.x, y: s.y, over: s.i });
    if (!drag.far && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) { drag.far = true; picked = -1; view.classList.add('held'); }
    if (drag.far) draw();
  };
  view.onpointerup = e => {
    if (drag?.id !== e.pointerId) return; const d = drag; drag = null; view.classList.remove('held'); if (d.paint) return draw();
    if (!d.far) choose(d.i); else if (d.over >= 0 && d.over !== d.i) swap(d.i, d.over, 'cut'); else draw();
  };
  view.onpointercancel = () => { drag = null; view.classList.remove('held'); draw(); };
  view.onkeydown = e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const c = at % cols, r = Math.floor(at / cols);
    if (e.key === 'ArrowLeft') at -= c > 0; else if (e.key === 'ArrowRight') at += c < cols - 1; else if (e.key === 'ArrowUp') at -= r > 0 ? cols : 0; else if (e.key === 'ArrowDown') at += r < rows - 1 ? cols : 0;
    else if (e.key === 'Escape') picked = -1; else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (moving?.spin) return; stop(); keys = true; return choose(at); } else return;
    e.preventDefault(); keys = true; draw();
  };
  view.onfocus = () => { keys = view.matches(':focus-visible'); draw(); }; view.onblur = () => draw();

  // ---------- save ----------
  // built from the original photo at full size, without grid lines
  function full() {
    const c = document.createElement('canvas'); c.width = photo.width; c.height = photo.height; const o = c.getContext('2d');
    layout.forEach((v, i) => piece(o, photo, v, cell(i, c.width, c.height))); return c;
  }
  $('save').onclick = () => full().toBlob(b => {
    if (!b) return say('This picture is too large for the browser to save. Try a smaller copy.');
    Projects.output(b, `${name}-shuffled.png`);
  }, 'image/png');
  // The arcade button on Spin, drawn up and pressed: a red dome on a grey base, one letter per pixel.
  const button = down => Array.from({ length: 16 }, (_, y) => Array.from({ length: 24 }, (_, x) => {
    const u = (x - 11.5) / 9, v = (y - (down ? 9 : 6)) / (down ? 3.5 : 5.5), side = Math.abs(x - 11.5);
    if (u * u + v * v < 1) return v < -.35 && u < -.1 && u > -.7 && v > -.8 ? '1' : v > .45 ? '3' : '2';
    if (!down && y > 6 && y < 13 && side < 9) return '4'; return y > 11 && side < (y === 12 || y === 15 ? 11 : 12) ? 'd' : '.';
  }).join(''));
  $('spin').style.setProperty('--up', UI.art(button())); $('spin').style.setProperty('--down', UI.art(button(true)));
  labels();
  Projects.tool({ state: () => photo && { controls: UI.controls(), crop, layout, mask }, restore: (s, file) => take(file, s), thumb: () => view });
  window.APP = { take, full, options, get layout() { return layout; }, get playing() { return playing; }, get moving() { return !!moving; }, get mask() { return mask; }, get crop() { return crop; } };
}
