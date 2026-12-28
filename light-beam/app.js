{
  const $ = i => document.getElementById(i), C = $('view');
  const S = { width: .34, power: .5, dist: .8, room: .06, haze: .25, grain: .4, hold: [.65, -.35], shapes: false };
  let map = null, photo = null, tone = .2, tint = null, name = 'light-beam', turn = 0, fine = 1;
  const aim = { u: .3, v: .45, z: 0, tu: .3, tv: .45 }; let played = true, dirty = true;

  let msgT; const say = (t, hold) => { $('msg').textContent = t; $('msg').hidden = !t; clearTimeout(msgT); if (t && !hold) msgT = setTimeout(() => $('msg').hidden = true, 7000); };
  let B = null; try { B = Beam.create(C); } catch (e) { console.error(e); }
  if (!B) say('This browser can’t draw the light. Try a recent Chrome, Edge, Safari or Firefox with graphics acceleration on.', true);

  // ---------- controls ----------
  const pct = v => Math.round(v * 100) + '%';
  const SL = [['width', 'Beam width', .12, 1, .01, pct], ['power', 'Brightness', .1, 1, .01, pct], ['dist', 'Distance', .3, 1, .01, pct], ['room', 'Room light', 0, 1, .01, pct], ['haze', 'Haze in the air', 0, 1, .01, pct], ['grain', 'Surface relief', 0, 1, .01, pct]];
  $('sliders').innerHTML = SL.map(([k, t, a, b, s]) => `<label class="s">${t}<output id="${k}Out"></output><input type="range" id="${k}" min="${a}" max="${b}" step="${s}"></label>`).join('');
  function sync() { for (const [k, , , , , f] of SL) { $(k).value = S[k]; $(k + 'Out').textContent = f(S[k]); } $('dot').style.left = (S.hold[0] * .5 + .5) * 100 + '%'; $('dot').style.top = (S.hold[1] * .5 + .5) * 100 + '%'; for (const b of $('mode').children) b.setAttribute('aria-pressed', (b.dataset.m === 'shapes') === S.shapes); dirty = true; }
  for (const [k] of SL) $(k).addEventListener('input', e => { S[k] = +e.target.value; sync(); });
  $('mode').addEventListener('click', e => { if (e.target.dataset.m) { S.shapes = e.target.dataset.m === 'shapes'; sync(); } });
  const lim = (v, a = 1) => Math.max(-a, Math.min(a, v)), hold = e => { const b = $('pad').getBoundingClientRect(); S.hold = [lim((e.clientX - b.left) / b.width * 2 - 1), lim((e.clientY - b.top) / b.height * 2 - 1)]; sync(); };
  $('hold').addEventListener('pointerdown', e => { $('hold').setPointerCapture(e.pointerId); hold(e); }); $('hold').addEventListener('pointermove', e => { if (e.buttons) hold(e); });
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  $('hold').addEventListener('keydown', e => { const a = arrows[e.key]; if (a) { e.preventDefault(); S.hold = [lim(S.hold[0] + a[0] * .1), lim(S.hold[1] + a[1] * .1)]; sync(); } });

  // ---------- aiming ----------
  const clamp = v => Math.max(0, Math.min(1, v));
  const point = e => { const b = C.getBoundingClientRect(); aim.tu = clamp((e.clientX - b.left) / b.width); aim.tv = clamp((e.clientY - b.top) / b.height); played = false; };
  $('stage').addEventListener('pointermove', point); $('stage').addEventListener('pointerdown', point);
  C.addEventListener('keydown', e => { const a = arrows[e.key]; if (a) { e.preventDefault(); played = false; aim.tu = clamp(aim.tu + a[0] * .03); aim.tv = clamp(aim.tv + a[1] * .03); } });
  $('stage').addEventListener('wheel', e => { e.preventDefault(); S.dist = Math.max(.3, Math.min(1, S.dist + Math.max(-40, Math.min(40, e.deltaY)) * .001)); sync(); }, { passive: false });

  // Where the flashlight is: held in front of the scene, off to one side, following the hand part of the way.
  function pose() {
    const h = map.at(aim.u, aim.v), k = aim.z / h.p[2], T = aim.z ? h.p.map(v => v * k) : h.p;
    const A = [S.hold[0] * 1.7 + T[0] * .5, -S.hold[1] * 1.4 + T[1] * .5, .2], L = T.map((v, i) => v + (A[i] - v) * S.dist), d = T.map((v, i) => v - L[i]), l = Math.hypot(...d);
    const c = tint, x = Math.min(c.width - 1, Math.floor(aim.u * c.width)), y = Math.min(c.height - 1, Math.floor(aim.v * c.height)), i = (y * c.width + x) * 4, lin = v => (v / 255) ** 2.2;
    return { uL: L, uDir: d.map(v => v / l), uHit: T, uHitN: h.n, uHitC: S.shapes ? [.4, .4, .4] : [lin(c.data[i]), lin(c.data[i + 1]), lin(c.data[i + 2])], uWide: .08 + S.width * .62, uPower: 14 * S.power ** 2, uRoom: S.shapes ? .12 + S.room * .88 : S.room ** 1.6, uHaze: S.haze ** 1.5, uGrain: S.grain * 6, uTone: tone, uShapes: S.shapes };
  }
  function size(most = 2.2e6) { const d = Math.min(2, devicePixelRatio || 1) * fine, w = C.clientWidth * d, h = C.clientHeight * d, k = Math.min(1, Math.sqrt(most / (w * h || 1))), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)); if (W !== C.width || H !== C.height) { C.width = W; C.height = H; dirty = true; } }
  function layout() { if (!map) return; const s = $('stage'), k = Math.min(s.clientWidth / map.W, s.clientHeight / map.H); C.style.width = map.W * k + 'px'; C.style.height = map.H * k + 'px'; dirty = true; }
  addEventListener('resize', layout);

  let last = 0, slow = 0, passes = 0; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function step(dt) {
    if (played && !calm) { const t = performance.now() / 1000; aim.tu = .5 + .33 * Math.sin(t * .5 - 1.2); aim.tv = .55 + .17 * Math.sin(t * .83); } // sweeps by itself until you take over
    const k = 1 - Math.exp(-dt * 13), z = map.at(aim.u, aim.v).p[2], du = (aim.tu - aim.u) * k, dv = (aim.tv - aim.v) * k, dz = aim.z ? (z - aim.z) * (1 - Math.exp(-dt * 7)) : z;
    aim.u += du; aim.v += dv; aim.z += dz; return Math.abs(du) + Math.abs(dv) > 2e-5 || Math.abs(dz) > 2e-4;
  }
  function frame(now) {
    requestAnimationFrame(frame); if (!map || !B || B.gl.isContextLost()) return; const dt = Math.min(.05, (now - last) / 1000), gap = now - last; last = now; size();
    if (!step(dt) && !dirty) { slow = 0; if (passes < 32) B.draw(pose(), passes++); return; } dirty = false; B.draw(pose()); passes = 1;
    slow = gap > 38 && gap < 250 ? slow + 1 : 0; if (slow > 14 && fine > .45) { fine *= .75; slow = 0; } // fewer pixels on slower devices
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
  function show(canvas, est, far) {
    const k = 1200 / Math.max(canvas.width, canvas.height), m = Scene3D.build(est, Math.round(canvas.width * k), Math.round(canvas.height * k), far), s = fitted(canvas, 160);
    tint = s.getContext('2d').getImageData(0, 0, s.width, s.height); let a = 0; for (let i = 0; i < tint.data.length; i += 4) a += (.2126 * tint.data[i] + .7152 * tint.data[i + 1] + .0722 * tint.data[i + 2]) ** 2.2; tone = Math.max(.12, a / (tint.data.length / 4) / 255 ** 2.2);
    photo = canvas; map = m; B?.load(canvas, m); aim.z = 0; const n = (c, one, many) => `${c} ${c === 1 ? one : many}`;
    $('found').textContent = `Found ${n(m.planes.length, 'flat plane', 'flat planes')} and ${n(m.shapes, 'rounded shape', 'rounded shapes')}.${m.label.includes(98) ? ' The far background is out of the light’s reach.' : ''}`; layout(); $('save').disabled = false;
  }
  async function take(file) {
    if (!file) return; const mine = ++turn;
    try {
      say('Opening the picture…', true); const im = await decode(file); if (mine !== turn) return;
      const c = fitted(im, Math.min(2400, B?.max || 2400)); say('Working out the shapes…', true);
      const est = await Depth.read(fitted(c, 1024), p => { if (mine === turn) say(p < 1 ? `Getting the 3D model ready, first time only: ${Math.round(p * 100)}%` : 'Working out the shapes…', true); });
      if (mine !== turn) return; show(c, est); name = (file.name || 'photo').replace(/\.[^.]+$/, ''); played = true; say('');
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
  $('save').onclick = async () => { const b = await still(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${name}-light-beam.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); };

  sync(); { const d = demoScene(); show(d.canvas, d.est, d.far); }
  window.APP = { S, aim, B, take, show, sync, still, get map() { return map; }, look(u, v) { played = false; aim.u = aim.tu = u; aim.v = aim.tv = v; aim.z = 0; step(0); size(); const q = pose(); for (let i = 0; i < 24; i++) B.draw(q, i); } };
}
