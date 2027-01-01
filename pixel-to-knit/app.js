{
  const $ = i => document.getElementById(i);
  const LOOK = {
    knit: { height: .88, thick: 1, ply: .32, fuzz: .65, hand: .45 },
    crochet: { height: .95, thick: 1, ply: .7, fuzz: .55, hand: .55 }
  };
  if (window.claude) $('photo').hidden = true; // the copy on claude.ai stands alone, without the menu
  let S = { stitch: 'knit', scale: 1, border: 2, edge: 0, angle: 125, lift: .45, soft: .3, floor: '#2b2a2c', size: 7, force: .7, len: .5, ...LOOK.knit };
  let image = null, grid = null, raw = null, chart = null, yarn = 0, wantK = 0, name = 'knit', undo = [], redo = [], view = 'tilt';

  let msgT; const say = (t, hold) => { $('msg').textContent = t; $('msg').hidden = !t; clearTimeout(msgT); if (t && !hold) msgT = setTimeout(() => $('msg').hidden = true, 6000); };
  // Light draws less on screen. It turns itself on for slow devices, unless you picked a setting yourself.
  let chosen = null; try { chosen = localStorage.getItem('knit-speed'); } catch {}
  function setSpeed(light, byHand) {
    if (byHand) { chosen = light ? 'light' : 'full'; try { localStorage.setItem('knit-speed', chosen); } catch {} }
    for (const b of $('speed').children) b.setAttribute('aria-pressed', (b.dataset.q === 'light') === light); K?.quality(light);
  }
  $('speed').addEventListener('click', e => { if (e.target.dataset.q) setSpeed(e.target.dataset.q === 'light', true); });
  let K = null;
  try { K = Knit.create($('view'), p => { $('bar').style.width = (p >= 1 ? 0 : p * 100) + '%'; }, () => { if (!chosen) { setSpeed(true); say('This device was working hard, so I switched to Light. Saved images stay at full quality.'); } }); } catch (e) { console.error(e); }
  if (!K) say('This browser can’t draw the 3D view. Try a recent Chrome, Edge, Safari or Firefox with graphics acceleration on.', true);

  setSpeed(chosen === 'light');

  // ---------- controls drawn from lists ----------
  const pct = v => Math.round(v * 100) + '%';
  const SL = [['thick', 'Yarn thickness', .75, 1.3, .01, pct], ['ply', 'Yarn twist', 0, 1, .01, pct], ['fuzz', 'Fuzz', 0, 1, .01, pct], ['hand', 'Handmade wobble', 0, 1, .01, pct],
    ['height', 'Stitch height', .7, 1.2, .01, pct, 1], ['scale', 'Stitches per pixel', 1, 3, 1, v => `${v} × ${v}`, 1], ['border', 'Border', 0, 8, 1, v => v ? `${v} px` : 'None', 1]];
  const LI = [['angle', 'Light direction', 0, 360, 1, v => v + '°'], ['lift', 'Light height', 0, 1, .01, pct], ['soft', 'Shadow softness', .02, .8, .01, pct]];
  const BR = [['size', 'Brush size', 1, 25, .5, v => `${v} px`], ['force', 'Strength', .05, 1, .01, pct], ['len', 'Fibre length', 0, 1, .01, pct]];
  const slider = ([k, t, a, b, s]) => `<label>${t}<output id="${k}Out"></output><input type="range" id="${k}" min="${a}" max="${b}" step="${s}"></label>`;
  $('sliders').innerHTML = SL.map(slider).join(''); $('lights').innerHTML = LI.map(slider).join(''); $('brushes').innerHTML = BR.map(slider).join('');
  for (const [k] of BR) $(k).addEventListener('input', e => { S[k] = +e.target.value; sync(); });
  let buildT; const rebuild = () => { cancelAnimationFrame(buildT); buildT = requestAnimationFrame(() => { if (K && chart) K.build(chart, S); }); };
  for (const [k, , , , , , geo] of [...SL, ...LI]) $(k).addEventListener('input', e => { S[k] = +e.target.value; sync(); if (geo) { rebuild(); if (k !== 'height') requestAnimationFrame(() => setView(view)); } else K?.set(S); });
  function sync() {
    for (const [k, , , , , f] of [...SL, ...LI, ...BR]) { $(k).value = S[k]; $(k + 'Out').textContent = f(S[k]); }
    for (const b of $('stitch').children) b.setAttribute('aria-pressed', b.dataset.k === S.stitch);
    for (const b of $('floors').children) b.setAttribute('aria-pressed', b.dataset.c === S.floor);
  }
  $('stitch').addEventListener('click', e => { const k = e.target.dataset.k; if (!k) return; S = { ...S, ...LOOK[k], stitch: k }; sync(); rebuild(); UI.base(...Object.keys(LOOK[k])); });
  const FL = [['#2b2a2c', 'Black'], ['#e9e4dc', 'Linen white'], ['#ffffff', 'White'], ['#b98a5e', 'Wood'], ['#8fa9bd', 'Blue'], ['#d98b8b', 'Pink']];
  $('floors').innerHTML = FL.map(([c, t]) => `<button data-c="${c}" title="${t}" aria-label="${t} table" style="background:${c}"></button>`).join('');
  $('floors').addEventListener('click', e => { if (e.target.dataset.c) { S.floor = e.target.dataset.c; sync(); K?.set(S); } });

  // ---------- chart ----------
  const X = $('chart').getContext('2d');
  function drawChart() {
    const { cols, rows, idx, palette } = chart, z = Math.max(4, Math.floor(900 / Math.max(cols, rows)));
    $('chart').width = cols * z; $('chart').height = rows * z;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { X.fillStyle = palette[idx[r * cols + c]]; X.fillRect(c * z, r * z, z, z); }
    X.fillStyle = '#8886'; for (let c = 1; c < cols; c++) X.fillRect(c * z, 0, 1, rows * z); for (let r = 1; r < rows; r++) X.fillRect(0, r * z, cols * z, 1);
  }
  function drawYarns() {
    yarn = Math.min(yarn, chart.palette.length - 1);
    $('yarns').innerHTML = chart.palette.map((c, i) => `<button data-i="${i}" aria-pressed="${i === yarn}" aria-label="Yarn ${i + 1}, ${c}" style="background:${c}"></button>`).join('');
    $('colour').value = chart.palette[yarn]; $('k').value = chart.palette.length; $('kOut').textContent = chart.palette.length;
  }
  // the brushing layer lives in `fur`; chart.fur is its saved copy, so undo covers brushing too
  let fur = null;
  function loadFur() { if (!fur || fur.cols !== chart.cols || fur.rows !== chart.rows) fur = Brush.make(chart.cols, chart.rows); Brush.unpack(fur, chart.fur); K?.setFur(fur); }
  const buttons = () => { $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; $('unbrush').disabled = !chart.fur; };
  function refresh() { drawChart(); drawYarns(); loadFur(); buttons(); rebuild(); }
  const snap = () => ({ ...chart, idx: [...chart.idx], palette: [...chart.palette] });
  const mark = () => { undo.push(snap()); if (undo.length > 60) undo.shift(); redo = []; };
  const step = (a, b) => { if (!a.length) return; b.push(snap()); chart = a.pop(); refresh(); };
  $('undo').onclick = () => step(undo, redo); $('redo').onclick = () => step(redo, undo);
  $('unbrush').onclick = () => { mark(); chart.fur = null; refresh(); };
  addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } });
  $('yarns').addEventListener('click', e => { if (e.target.dataset.i) { yarn = +e.target.dataset.i; drawYarns(); } });
  let picking = false;
  $('colour').addEventListener('input', e => { if (!picking) { mark(); picking = true; } chart.palette[yarn] = e.target.value; drawChart(); $('yarns').children[yarn].style.background = e.target.value; buttons(); rebuild(); });
  $('colour').addEventListener('change', () => { picking = false; });
  let painting = false;
  const paint = e => { const b = $('chart').getBoundingClientRect(), c = Math.floor((e.clientX - b.left) / b.width * chart.cols), r = Math.floor((e.clientY - b.top) / b.height * chart.rows), i = r * chart.cols + c;
    if (c < 0 || r < 0 || c >= chart.cols || r >= chart.rows || chart.idx[i] === yarn) return; chart.idx[i] = yarn; drawChart(); rebuild(); };
  $('chart').addEventListener('pointerdown', e => { painting = true; $('chart').setPointerCapture(e.pointerId); mark(); paint(e); buttons(); });
  $('chart').addEventListener('pointermove', e => { if (painting) paint(e); });
  for (const t of ['pointerup', 'pointercancel']) $('chart').addEventListener(t, () => { painting = false; });

  // ---------- image -> chart ----------
  function remake(refit) {
    raw = Grid.cells(image, grid);
    if (raw.cols * raw.rows > 30000) { const k = Math.sqrt(raw.cols * raw.rows / 30000); grid = { size: grid.size * k, ox: 0, oy: 0 }; raw = Grid.cells(image, grid); }
    if (Math.max(raw.cols, raw.rows) * S.scale > 170) S.scale = 1;
    const old = !refit && chart; chart = grid.flat && !wantK ? Grid.exact(raw) : Grid.yarns(raw, wantK); undo = []; redo = [];
    if (old && old.cols === chart.cols && old.rows === chart.rows) chart.fur = old.fur;
    const rim = {}; for (let c = 0; c < chart.cols; c++) for (const r of [0, chart.rows - 1]) { const q = chart.idx[r * chart.cols + c]; rim[q] = (rim[q] || 0) + 1; }
    for (let r = 0; r < chart.rows; r++) for (const c of [0, chart.cols - 1]) { const q = chart.idx[r * chart.cols + c]; rim[q] = (rim[q] || 0) + 1; }
    S.edge = +Object.entries(rim).sort((a, b) => b[1] - a[1])[0][0];
    $('cols').max = Math.max(160, chart.cols); $('cols').value = chart.cols; $('colsOut').textContent = chart.cols;
    $('info').textContent = `${chart.cols} × ${chart.rows} stitches. Pick a yarn, then paint on the chart to fix or change stitches.`;
    sync(); refresh(); if (refit) requestAnimationFrame(() => setView(view));
  }
  function find() { grid = Grid.detect(image); if (!grid.sure) say('I couldn’t find a clear pixel grid, so I guessed. Set “Stitches across” if it looks off.'); }
  function load(src, label) {
    return new Promise(done => {
      const im = new Image();
      im.onload = () => { image = Grid.read(im); wantK = 0; yarn = 0; name = (label || 'knit').replace(/\.[^.]+$/, ''); find(); remake(true); UI.base('k', 'cols', 'scale'); done(true); };
      im.onerror = () => { say('That file didn’t open as an image. Try a PNG, JPG, GIF or WebP.'); done(false); };
      im.src = src;
    });
  }
  const open = async f => { const u = URL.createObjectURL(f), ok = await load(u, f.name); URL.revokeObjectURL(u); return ok; };
  const take = async f => { if (!f) return; say(''); Projects.leave(); if (await open(f)) Projects.begin(f); };
  $('open').onclick = () => $('file').click();
  $('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => { e.preventDefault(); $('drop').hidden = false; });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  addEventListener('drop', e => { e.preventDefault(); $('drop').hidden = true; take(e.dataTransfer.files[0]); });
  addEventListener('paste', e => take([...e.clipboardData.files][0]));
  $('k').addEventListener('input', e => { wantK = +e.target.value; $('kOut').textContent = wantK; });
  $('k').addEventListener('change', () => remake());
  $('cols').addEventListener('input', e => { $('colsOut').textContent = e.target.value; });
  $('cols').addEventListener('change', e => { grid = { size: image.width / +e.target.value, ox: 0, oy: 0 }; remake(true); });
  $('auto').onclick = () => { wantK = 0; find(); remake(true); };

  // ---------- camera ----------
  function setView(v) {
    view = v; if (!K) return; const c = K.cam; c.yaw = 0; c.pitch = 0; K.fit();
    if (v === 'tilt') { c.yaw = -.3; c.pitch = .6; K.fit(.93); }
    if (v === 'close') { c.yaw = -.3; c.pitch = .55; c.dist = 40; }
    K.restart();
  }
  $('views').addEventListener('click', e => { if (e.target.dataset.v) setView(e.target.dataset.v); });
  const C = $('view'), pts = new Map(); let pinch = 0;
  const pan = (dx, dy) => { const c = K.cam, k = 2 * c.dist * Math.tan(K.FOV / 2) / Math.min(C.clientWidth, C.clientHeight), x = -dx * k, y = dy * k / Math.max(.4, Math.cos(c.pitch)); c.x += x * Math.cos(c.yaw) - y * Math.sin(c.yaw); c.y += x * Math.sin(c.yaw) + y * Math.cos(c.yaw); const h = K.half(); c.x = Math.max(-h[0], Math.min(h[0], c.x)); c.y = Math.max(-h[1], Math.min(h[1], c.y)); };
  const zoom = f => { K.cam.dist = Math.max(8, Math.min(700, K.cam.dist * f)); };
  C.addEventListener('contextmenu', e => e.preventDefault());
  if (K) {
    // ---------- brush ----------
    let tool = 'turn', stroke = null;
    const spot = e => { const b = C.getBoundingClientRect(); return K.hit((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); };
    const dab = (p, dir, force) => Brush.dab(fur, p[0] / S.scale + chart.cols / 2, chart.rows / 2 - p[1] / S.scale / S.height, S.size / 2, dir, force, S.len, tool === 'smooth', S.height);
    function ring(e) {
      const on = tool !== 'turn' && e && (e.pointerType !== 'touch' || stroke); $('ring').toggleAttribute('hidden', !on); if (!on) return;
      const p = spot(e), r = S.size / 2 * S.scale, w = C.clientWidth, h = C.clientHeight;
      $('ring').firstElementChild.setAttribute('points', Array.from({ length: 48 }, (_, i) => { const a = i / 24 * Math.PI, q = K.spot(p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)); return `${(q[0] * w).toFixed(1)},${(q[1] * h).toFixed(1)}`; }).join(' '));
    }
    function setTool(t) { tool = t; for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.t === t); C.style.cursor = t === 'turn' ? '' : 'crosshair'; ring(null); }
    $('tools').addEventListener('click', e => { if (e.target.dataset.t) setTool(e.target.dataset.t); }); setTool('turn');
    function brushTo(e) {
      const step = Math.max(.15, S.size * S.scale * .07);
      for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const p = spot(q), dx = p[0] - stroke.p[0], dy = p[1] - stroke.p[1], l = Math.hypot(dx, dy); if (l < step) continue;
        // ease the direction so a shaky hand still gives smooth fur
        const n = stroke.dir ? [stroke.dir[0] * .6 + dx / l, stroke.dir[1] * .6 + dy / l] : [dx, dy], m = Math.hypot(...n) || 1; stroke.dir = [n[0] / m, n[1] / m]; stroke.moved = true;
        const c = Math.ceil(l / step); for (let i = 1; i <= c; i++) dab([stroke.p[0] + dx * i / c, stroke.p[1] + dy * i / c], stroke.dir, .02 + S.force * .3);
        stroke.p = p;
      }
      K.setFur(fur);
    }
    const drop = () => { stroke = null; loadFur(); };
    function lift() { // a tap with no stroke fluffs the spot in every direction
      if (!stroke.moved) dab(stroke.p, null, .15 + S.force * .5);
      mark(); chart.fur = Brush.pack(fur); if (!fur.d.some((v, i) => i % 4 === 2 && v > .03)) chart.fur = null;
      stroke = null; K.setFur(fur); buttons();
    }
    C.addEventListener('pointerleave', () => ring(null));
    C.addEventListener('pointerdown', e => {
      C.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0;
      if (pts.size > 1) { if (stroke) drop(); } // a second finger means zoom, not brush
      else if (tool !== 'turn' && !e.button && !e.shiftKey) stroke = { id: e.pointerId, p: spot(e) };
      ring(e);
    });
    C.addEventListener('pointerup', e => { if (stroke?.id === e.pointerId) lift(); });
    C.addEventListener('pointercancel', () => { if (stroke) drop(); });
    for (const t of ['pointerup', 'pointercancel']) C.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; ring(e.pointerType === 'touch' ? null : e); });
    C.addEventListener('pointermove', e => {
      ring(e); if (stroke) { if (e.pointerId === stroke.id) brushTo(e); return; }
      const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; pan(dx / 2, dy / 2); }
      else if (e.shiftKey || e.buttons & 6) pan(dx, dy);
      else { K.cam.yaw -= dx * .006; K.cam.pitch = Math.max(0, Math.min(1.25, K.cam.pitch - dy * .006)); }
      K.restart();
    });
    C.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .004)); K.restart(); }, { passive: false });
    C.addEventListener('webglcontextlost', () => say('The graphics card ran out of room. Reload the page and try fewer stitches.', true));
  }

  // ---------- save ----------
  let saver = null; const hosted = !!window.claude?.use;
  if (hosted) claude.use('downloads').then(d => { saver = d; }).catch(() => {});
  $('export').onclick = async () => {
    if (!K) return; const b = $('export'); b.disabled = true;
    try {
      const blob = await K.png(+$('res').value, $('clear').checked, p => { b.textContent = `Rendering ${Math.round(p * 100)}%`; }), file = `${name}-${S.stitch}.png`;
      if (saver) await saver.save({ filename: file, data: blob });
      else if (hosted) say('Saving isn’t available in this view. Open the page on claude.ai to save.');
      else Projects.output(blob, file);
    } catch (e) { console.error(e); say('The image wasn’t saved. Try again, or pick a smaller size.'); }
    b.disabled = false; b.textContent = 'Save PNG';
  };

  // ---------- start; keep work when a new version of the page arrives ----------
  const good = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#000000'; // a project can come from a file, and these end up in the page
  const project = {
    state: () => chart && { S, chart: { ...chart, idx: [...chart.idx], fur: null }, fur: Brush.toText(chart.fur), grid, wantK, yarn, ...Object.fromEntries(Object.entries(UI.controls()).filter(([k]) => k === 'res' || k === 'clear')) }, name: () => 'Hare',
    restore: async (s, file) => {
      if (!await (file ? open(file) : load(SAMPLE, 'hare.png'))) return; say(''); S = { ...S, ...s.S, floor: good(s.S.floor) }; chart = { ...s.chart, palette: s.chart.palette.map(good), fur: Brush.fromText(s.fur) }; ({ grid, wantK, yarn } = s); UI.controls(s);
      $('cols').max = Math.max(160, chart.cols); $('cols').value = chart.cols; $('colsOut').textContent = chart.cols; $('info').textContent = $('info').textContent.replace(/^\S+ × \S+/, `${chart.cols} × ${chart.rows}`); sync(); refresh(); K?.set(S); setView('tilt');
    },
    thumb: () => { const { cols, rows, idx, palette } = chart, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = cols; c.height = rows; idx.forEach((v, i) => { g.fillStyle = palette[v]; g.fillRect(i % cols, Math.floor(i / cols), 1, 1); }); return c; }
  };
  const start = async d => {
    sync(); if (!d?.chart && await Projects.tool(project)) return;
    let sent = null; // pixel art handed over by the Image to pixel art tool
    try { sent = JSON.parse(sessionStorage.getItem('pixel-art')); sessionStorage.removeItem('pixel-art'); } catch {}
    if (sent && await load(sent.src, sent.name)) Projects.begin(new File([await (await fetch(sent.src)).blob()], `${sent.name}.png`, { type: 'image/png' })); else { await load(SAMPLE, 'hare.png'); Projects.ready(); }
    if (d?.chart) { S = { ...S, ...d.S }; chart = { ...d.chart, fur: Brush.fromText(d.fur) }; raw = null; sync(); refresh(); setView('tilt'); }
  };
  window.claude?.hot?.snapshot?.(() => ({ S, chart: { ...chart, fur: null }, fur: Brush.toText(chart?.fur) }));
  if (window.claude?.hot?.ready) claude.hot.ready(start); else start(window.claude?.hot?.data);
  window.APP = { K, get fur() { return fur; }, get S() { return S; }, get chart() { return chart; }, get grid() { return grid; }, load, setView };
}
