{
  const $ = i => document.getElementById(i), C = $('view');
  const S = { width: .34, power: .5, dist: .8, room: .06, haze: .15, grain: .22, soft: .35, hold: [.65, -.35], shapes: false };
  let map = null, photo = null, tone = .2, tint = null, name = 'light-beam', turn = 0, fine = 1;
  const aim = { u: .3, v: .45, tu: .3, tv: .45 }; let played = true, glide = false, dirty = true;

  let msgT; const say = (t, hold) => { $('msg').textContent = t; $('msg').hidden = !t; clearTimeout(msgT); if (t && !hold) msgT = setTimeout(() => $('msg').hidden = true, 7000); };
  let B = null; try { B = Beam.create(C); } catch (e) { console.error(e); }
  if (!B) say('This browser can’t draw the light. Try a recent Chrome, Edge, Safari or Firefox with graphics acceleration on.', true);

  // ---------- controls ----------
  const pct = v => Math.round(v * 100) + '%';
  const SL = [['width', 'Beam width', .12, 1, .01, pct], ['power', 'Brightness', .1, 1, .01, pct], ['dist', 'Distance', .3, 1, .01, pct], ['soft', 'Shadow softness', 0, 1, .01, pct], ['room', 'Room light', 0, 1, .01, pct], ['haze', 'Haze in the air', 0, 1, .01, pct], ['grain', 'Surface relief', 0, 1, .01, pct]];
  $('sliders').innerHTML = SL.map(([k, t, a, b, s]) => `<label>${t}<output id="${k}Out"></output><input type="range" id="${k}" min="${a}" max="${b}" step="${s}"></label>`).join('');
  function sync() { for (const [k, , , , , f] of SL) { $(k).value = S[k]; $(k + 'Out').textContent = f(S[k]); } $('dot').style.left = (S.hold[0] * .5 + .5) * 100 + '%'; $('dot').style.top = (S.hold[1] * .5 + .5) * 100 + '%'; for (const b of $('mode').children) b.setAttribute('aria-pressed', (b.dataset.m === 'shapes') === S.shapes); dirty = true; }
  for (const [k] of SL) $(k).addEventListener('input', e => { S[k] = +e.target.value; sync(); });
  $('mode').addEventListener('click', e => { if (e.target.dataset.m) { S.shapes = e.target.dataset.m === 'shapes'; sync(); } });
  const lim = (v, a = 1) => Math.max(-a, Math.min(a, v)), hold = e => { const b = $('pad').getBoundingClientRect(); S.hold = [lim((e.clientX - b.left) / b.width * 2 - 1), lim((e.clientY - b.top) / b.height * 2 - 1)]; sync(); };
  $('hold').addEventListener('pointerdown', e => { $('hold').setPointerCapture(e.pointerId); hold(e); }); $('hold').addEventListener('pointermove', e => { if (e.buttons) hold(e); });
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  $('hold').addEventListener('keydown', e => { const a = arrows[e.key]; if (a) { e.preventDefault(); S.hold = [lim(S.hold[0] + a[0] * .1), lim(S.hold[1] + a[1] * .1)]; sync(); } });

  // ---------- aiming ----------
  const clamp = v => Math.max(0, Math.min(1, v));
  const point = e => { const b = C.getBoundingClientRect(); aim.tu = clamp((e.clientX - b.left) / b.width); aim.tv = clamp((e.clientY - b.top) / b.height); played = glide = false; };
  $('stage').addEventListener('pointermove', point); $('stage').addEventListener('pointerdown', point);
  C.addEventListener('keydown', e => { const a = arrows[e.key]; if (a) { e.preventDefault(); played = false; glide = true; aim.tu = clamp(aim.tu + a[0] * .03); aim.tv = clamp(aim.tv + a[1] * .03); } });
  $('stage').addEventListener('wheel', e => { e.preventDefault(); S.dist = Math.max(.3, Math.min(1, S.dist + Math.max(-40, Math.min(40, e.deltaY)) * .001)); sync(); }, { passive: false });

  // A small, soft copy of the scene for aiming. Reading single pixels here would make the beam lurch at every outline.
  // Each cell: nearness, facing (3), colour (3), and how far to the side the light can go before something blocks it.
  const GW = 56, F = 8; let GH, field, clearFor = '';
  function blur(k, from, n, rad) {
    const w = []; for (let i = -rad * 2; i <= rad * 2; i++) w.push(Math.exp(-i * i / (2 * rad * rad)));
    for (const [dx, dy] of [[1, 0], [0, 1]]) { const src = k.slice(); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) for (let c = from; c < from + n; c++) { let a = 0, b = 0; w.forEach((g, i) => { const X = Math.max(0, Math.min(GW - 1, x + (i - rad * 2) * dx)), Y = Math.max(0, Math.min(GH - 1, y + (i - rad * 2) * dy)); a += g * src[(Y * GW + X) * F + c]; b += g; }); k[(y * GW + x) * F + c] = a / b; } }
  }
  function soften() {
    GH = Math.max(8, Math.round(GW * map.H / map.W)); field = new Float32Array(GW * GH * F); clearFor = ''; const lin = v => (v / 255) ** 2.2, c = tint;
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const u = (x + (i + .5) / 4) / GW, v = (y + (j + .5) / 4) / GH, h = map.at(u, v), t = (Math.min(c.height - 1, Math.floor(v * c.height)) * c.width + Math.min(c.width - 1, Math.floor(u * c.width))) * 4, o = (y * GW + x) * F;
      [1 / h.p[2], ...h.n, lin(c.data[t]), lin(c.data[t + 1]), lin(c.data[t + 2])].forEach((q, k) => { field[o + k] += q / 16; });
    }
    blur(field, 0, 7, 3);
  }
  const soft = (u, v) => {
    const x = Math.max(0, Math.min(GW - 1.001, u * GW - .5)), y = Math.max(0, Math.min(GH - 1.001, v * GH - .5)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, o = (j * GW + i) * F, f = field;
    return Array.from({ length: F }, (_, k) => (f[o + k] * (1 - a) + f[o + F + k] * a) * (1 - b) + (f[o + GW * F + k] * (1 - a) + f[o + GW * F + F + k] * a) * b);
  };
  // The flashlight is held near your eye and off to one side. "side" 0 is right at your eye, where nothing can block it.
  const spotAt = (u, v, z) => [(u - .5) * map.ax * z, (.5 - v) * map.ay * z, z];
  function lamp(T, side) { const z = T[2] + (.2 - T[2]) * S.dist, k = z / T[2]; return [T[0] * k + S.hold[0] * 1.35 * S.dist * side, T[1] * k - S.hold[1] * 1.1 * S.dist * side, z]; }
  function blocked([px, py, pz], [lx, ly, lz]) {
    const { W, H, ax, ay, body } = map;
    for (let i = 1; i < 32; i++) { const t = (i / 32) ** 1.5, z = pz + (lz - pz) * t; if (z < .12) return false; const u = (px + (lx - px) * t) / z / ax + .5, v = .5 - (py + (ly - py) * t) / z / ay; if (u < 0 || v < 0 || u >= 1 || v >= 1) return false; const o = (Math.floor(v * H) * W + Math.floor(u * W)) * 2, g = z - 1 / body[o]; if (g > (.02 + .1 * t) * pz && g < body[o + 1] + .04) return true; }
    return false;
  }
  // For every place you might point at: how far to the side can the light be and still reach it? Softened, so it glides.
  // Leaning towards the smaller distances keeps the spot lit; never going all the way to your eye keeps the shadows in view.
  const LEAN = 2, LEAST = .25;
  function clearance() {
    const key = [S.dist, ...S.hold].join(); if (key === clearFor) return; clearFor = key; const raw = new Float32Array(GW * GH);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const u = (x + .5) / GW, v = (y + .5) / GH, T = spotAt(u, v, 1 / field[(y * GW + x) * F]), P = map.at(u, v).p; let m = 1; while (m > 0 && blocked(P, lamp(T, m))) m = m > .2 ? m - 1 / 6 : 0; raw[y * GW + x] = m; }
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { let m = 0, n = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j < 11) { const v = raw[Math.max(0, Math.min(GH - 1, y + j)) * GW + Math.max(0, Math.min(GW - 1, x + i))], w = 1 / (.08 + v) ** LEAN; m += v * w; n += w; } field[(y * GW + x) * F + 7] = Math.max(LEAST, m / n); }
    blur(field, 7, 1, 2);
  }
  // Everything here glides: it depends only on where the cursor is, never on where it was.
  function pose() {
    clearance(); const f = soft(aim.u, aim.v), T = spotAt(aim.u, aim.v, 1 / f[0]), L = lamp(T, f[7]), d = T.map((v, i) => v - L[i]), l = Math.hypot(...d), n = Math.hypot(f[1], f[2], f[3]) || 1;
    return { uL: L, uDir: d.map(v => v / l), uHit: T, uHitN: [f[1] / n, f[2] / n, f[3] / n], uHitC: S.shapes ? [.4, .4, .4] : [f[4], f[5], f[6]], uWide: .08 + S.width * .62, uPower: 14 * S.power ** 2, uRoom: S.shapes ? .12 + S.room * .88 : S.room ** 1.6, uHaze: S.haze ** 1.5, uGrain: S.grain * 6, uBulb: .004 + S.soft ** 1.5 * .28, uTone: tone, uShapes: S.shapes };
  }
  function size(most = 2.2e6) { const d = Math.min(2, devicePixelRatio || 1), w = C.clientWidth * d, h = C.clientHeight * d, k = Math.min(1, Math.sqrt(most / (w * h || 1))), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)); if (W !== C.width || H !== C.height) { C.width = W; C.height = H; dirty = true; } }
  function layout() { if (!map) return; const s = $('stage'), k = Math.min(s.clientWidth / map.W, s.clientHeight / map.H); C.style.width = map.W * k + 'px'; C.style.height = map.H * k + 'px'; dirty = true; }
  addEventListener('resize', layout);

  let last = 0, slow = 0, passes = 0; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function step(dt) {
    if (played && !calm) { const t = performance.now() / 1000; aim.tu = .5 + .33 * Math.sin(t * .5 - 1.2); aim.tv = .55 + .17 * Math.sin(t * .83); } // sweeps by itself until you take over
    // the cursor is followed exactly; only the arrow keys, which move in steps, are eased
    const k = glide ? 1 - Math.exp(-dt * 14) : 1, du = (aim.tu - aim.u) * k, dv = (aim.tv - aim.v) * k; aim.u += du; aim.v += dv; return Math.abs(du) + Math.abs(dv) > 2e-5;
  }
  function frame(now) {
    requestAnimationFrame(frame); if (!map || !B || B.gl.isContextLost()) return; const gap = now - last; last = now; size();
    if (!step(Math.min(.05, gap / 1000)) && !dirty) { if (passes < 32) B.draw(pose(), passes++); return; }
    // on slower devices the picture is drawn with fewer pixels while the light moves, and in full as soon as it rests
    dirty = false; B.draw(pose(), 0, fine); passes = fine < 1 ? 0 : 1; if (gap < 250) slow = Math.max(0, slow + (gap > 22 ? 1 : -.5)); if (slow > 6 && fine > .5) { fine *= .8; slow = 0; }
  }
  requestAnimationFrame(frame);

  // ---------- opening a picture ----------
  // Safari opens HEIC by itself. Elsewhere a decoder is fetched the first time one is needed.
  let decoder = null;
  const heicReader = () => decoder ||= new Promise((ok, no) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js', integrity: 'sha256-meTRImkV21rIcLNwu9CGo0fx8BHQItSPz2vDRccmNLM=', crossOrigin: 'anonymous' });
    s.onload = () => ok(window.HeicTo); s.onerror = () => { decoder = null; no(new Error('offline')); }; document.head.append(s);
  });
  async function decode(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
      const head = new TextDecoder('latin1').decode(await file.slice(4, 32).arrayBuffer());
      if (!/^ftyp.*(hei[cxms]|hev[cxms]|mif1|msf1)/s.test(head)) throw Object.assign(e, { unread: true });
      say('Opening the HEIC photo…', true); return (await heicReader())({ blob: file, type: 'bitmap' });
    }
  }
  const fitted = (im, long) => { const k = Math.min(1, long / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(im.width * k)); c.height = Math.max(2, Math.round(im.height * k)); const x = c.getContext('2d', { willReadFrequently: long < 1100 }); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return c; };
  // far is only given for the built-in scene, whose shapes are exact and need no help from the colours
  function show(canvas, est, far) {
    const k = 1200 / Math.max(canvas.width, canvas.height), W = Math.round(canvas.width * k), H = Math.round(canvas.height * k), g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    g.canvas.width = W; g.canvas.height = H; g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, W, H); const m = Scene3D.build(est, W, H, far, far ? null : g.getImageData(0, 0, W, H).data), s = fitted(canvas, 160);
    tint = s.getContext('2d').getImageData(0, 0, s.width, s.height); let a = 0; for (let i = 0; i < tint.data.length; i += 4) a += (.2126 * tint.data[i] + .7152 * tint.data[i + 1] + .0722 * tint.data[i + 2]) ** 2.2; tone = Math.max(.12, a / (tint.data.length / 4) / 255 ** 2.2);
    photo = canvas; map = m; soften(); B?.load(canvas, m); fine = 1; slow = 0; const n = (c, one, many) => `${c} ${c === 1 ? one : many}`;
    $('found').textContent = `Found ${n(m.planes.length, 'flat plane', 'flat planes')} and ${n(m.shapes, 'rounded shape', 'rounded shapes')}.${m.label.includes(98) ? ' The far background is out of the light’s reach.' : ''}`; layout(); $('save').disabled = false;
  }
  const packed = est => new Blob([Uint32Array.of(est.w, est.h), est.d]), unpacked = async b => { const [w, h] = new Uint32Array(await b.slice(0, 8).arrayBuffer()); return { w, h, d: new Float32Array(await b.slice(8).arrayBuffer()) }; };
  async function take(file, saved, depth) { // saved: a project being opened again, with the depth worked out the first time
    if (!file) return; const mine = ++turn; if (!saved) Projects.leave();
    try {
      say('Opening the picture…', true); const im = await decode(file); if (mine !== turn) return;
      const c = fitted(im, Math.min(2400, B?.max || 2400)); say('Working out the shapes…', true);
      const est = depth ? await unpacked(depth) : await Depth.read(fitted(c, 1024), p => { if (mine === turn) say(p < 1 ? `Getting the 3D model ready, first time only: ${Math.round(p * 100)}%` : 'Working out the shapes…', true); });
      if (mine !== turn) return; const keep = packed(est); show(c, est); name = (file.name || 'photo').replace(/\.[^.]+$/, ''); played = true; say(''); if (saved) again(saved); else Projects.begin(file, { 'depth.bin': keep });
    } catch (e) {
      if (mine !== turn) return; console.warn(e);
      say(e.unread ? 'That file didn’t open as an image. Try a PNG, JPG, WebP or HEIC.' : 'The part that reads 3D shapes didn’t load. It needs internet the first time. Check your connection and try again.');
    }
  }
  $('open').onclick = () => $('file').click();
  $('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => { e.preventDefault(); $('drop').hidden = false; });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  addEventListener('drop', e => { e.preventDefault(); $('drop').hidden = true; take(e.dataTransfer.files[0]); });
  addEventListener('paste', e => take([...e.clipboardData.files][0]));

  function still(w = photo.width, h = photo.height) { C.width = w; C.height = h; const q = pose(); for (let i = 0; i < 24; i++) B.draw(q, i); return new Promise(r => C.toBlob(r, 'image/png')).finally(() => { dirty = true; }); }
  $('save').onclick = async () => Projects.output(await still(), `${name}-light-beam.png`);

  // ---------- projects ----------
  function again(s) { Object.assign(S, s.S); if (s.aim) { played = glide = false; [aim.u, aim.v] = [aim.tu, aim.tv] = s.aim; } sync(); }
  const demo = () => { const d = demoScene(); show(d.canvas, d.est, d.far); };
  sync(); if (!Projects.wanted) demo();
  Projects.tool({
    state: () => map && { S, aim: Projects.current && !played ? [aim.u, aim.v] : null }, name: () => 'Still life',
    restore: async (s, file, work) => { if (file) return take(file, s, work['depth.bin']); demo(); again(s); },
    thumb: () => { if (!B) return photo; B.draw(pose(), 0); dirty = true; return C; }
  }).then(done => { if (!done) { if (!map) demo(); Projects.ready(); } });
  window.APP = { S, aim, B, take, show, sync, still, get map() { return map; }, look(u, v) { played = false; aim.u = aim.tu = u; aim.v = aim.tv = v; size(); const q = pose(); for (let i = 0; i < 24; i++) B.draw(q, i); } };
}
