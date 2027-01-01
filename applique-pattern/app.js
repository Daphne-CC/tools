{
  const $ = i => document.getElementById(i), $$ = q => [...document.querySelectorAll(q)], view = $('view'), g = view.getContext('2d');
  // doc = the drawing: { w, h, fabs: [{ id, hex, name, off }], bg: background fabric, shapes (bottom first), look (step 1's colour areas, and moves: areas put in another layer), edited }.
  // threads: { fabric id: { hex, kind } }, only what was chosen by hand. The thread matches the fabric until then.
  // It is replaced, never changed in place, so undo can keep old ones. D = the pattern pieces made from it in step 3.
  let im = null, name = 'pattern', opened = 0, doc = null, past = [], future = [], D = null, made = '', step = 1, show = 'colour', tool = 'move', mode = 'add', picked = [], point = null, brushFab = null, cloth = null, cam = { z: 1, x: 0, y: 0 };

  let msgT; const say = (t, hold) => { $('msg').textContent = t; $('msg').hidden = !t; clearTimeout(msgT); if (t && !hold) msgT = setTimeout(() => $('msg').hidden = true, 7000); };
  const breathe = () => new Promise(ok => setTimeout(ok, 30)); // lets the message appear before heavy work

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
      const pic = await decode(file); if (mine !== opened) return; say('Tracing the picture…', true); await breathe(); if (mine !== opened) return;
      im = Trace.read(pic); name = (file.name || 'pattern').replace(/\.[^.]+$/, ''); doc = null; past = []; future = []; picked = []; point = cloth = clip = null; stroke = null; sliding = false;
      $('empty').hidden = $('intro').hidden = true; view.hidden = $('bar').hidden = $('strip').hidden = false; $$('.ready').forEach(e => e.hidden = false);
      if (saved) reopen(saved); else { find(true); UI.base('colours'); go(1); } fit(); say(''); if (!saved) Projects.begin(file);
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
  addEventListener('paste', e => { const f = [...e.clipboardData.files][0]; pastedAt = Date.now(); if (f) take(f); else if (!typing(e.target)) { e.preventDefault(); paste(); } });
  const typing = t => /^(text|number)$/.test(t?.type) || !!t?.isContentEditable;

  // ---------- steps and history ----------
  function go(n) { step = n; stroke = null; $('show').children[1].textContent = n === 4 ? 'Sewn' : 'Colour'; $('show').children[2].hidden = n === 4; if (n === 4 && show === 'lines') { show = 'colour'; press('show', 'v', show); } $$('[data-step]').forEach(e => e.hidden = +e.dataset.step !== n); for (const b of $('steps').children) { b.setAttribute('aria-pressed', +b.dataset.s === n); b.disabled = !doc; } $('panel').scrollTop = 0; refresh(); UI.top(); }
  $('steps').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.s); }; $('toEdit').onclick = () => go(2); $('toCloth').onclick = () => go(3); $('toSewn').onclick = () => go(4);
  // how: null = nothing to go back to, 'slide' = part of the same slider move, anything else = its own undo step
  let sliding = false;
  function commit(next, how = 'edit') {
    if (doc && how && !(how === 'slide' && sliding)) { past.push(doc); if (past.length > 60) past.shift(); }
    sliding = how === 'slide'; future = []; doc = next; refresh();
  }
  const edit = more => commit({ ...doc, edited: true, ...more });
  function walk(from, to) { if (!from.length) return; to.push(doc); doc = from.pop(); sliding = false; refresh(); }
  $('undo').onclick = () => walk(past, future); $('redo').onclick = () => walk(future, past);
  function refresh() {
    const ids = new Set(doc.shapes.map(s => s.id)); picked = picked.filter(id => ids.has(id)); if (point && !picked.includes(point.id)) point = null;
    if (step > 2) pattern(); panel(); draw();
  }

  // ---------- 1: picture to vector ----------
  const tracing = () => ({ smooth: +$('smooth').value, tol: Math.max(.35, $('smooth').value * .2), corner: +$('corner').value ? (115 - 9 * $('corner').value) * Math.PI / 180 : 9 });
  // Starts again from the picture. Hand edits are replaced, but Undo brings them back.
  function find(auto) {
    const k = Math.max(im.w, im.h) / 1100, look = n => { const cols = Trace.palette(im, n), a = Trace.label(im, cols, $('simplify').value * k, Math.max(6, ($('smallest').value * k) ** 2)); return { cols, a, n: new Set(a).size }; };
    let { cols, a, n } = look(auto ? 0 : +$('colours').value); if (auto) { if (n > 1 && n < cols.length) ({ cols, a } = look(n)); $('colours').value = Math.max(2, cols.length); } // a colour that only lived in blurred edges doesn't count
    const old = !auto && doc.look, moves = old && old.moves && old.list.every(l => cols[l.id] === l.src) ? old.moves : []; vector({ a, moves, ...Trace.layers(a, im.w, im.h, cols) }, auto ? null : 'slide');
  }
  // look: { a: which colour each pixel has, list: colours bottom first, bg, moves: see Shapes.fromLabels }
  function vector(look, how = 'edit') {
    const lost = doc && doc.edited, { list, bg } = look, shapes = Shapes.fromLabels({ w: im.w, h: im.h, a: look.a, raw: im.raw, list, bg, o: tracing(), whole: $('whole').checked, moves: look.moves });
    commit({ w: im.w, h: im.h, look, bg, fabs: list.map(l => ({ id: l.id, hex: l.hex, name: l.name, off: l.off })), threads: Object.fromEntries(list.flatMap(l => { const was = doc?.look.list.find(q => q.hex === l.hex), t = was && doc.threads[was.id]; return t ? [[l.id, t]] : []; })), shapes, edited: false }, lost ? 'edit' : how); if (lost) say('Traced the picture again. Your own changes were cleared, and Undo brings them back.');
  }
  const again = how => vector(doc.look, how);
  let wait = 0; const soon = (fn, ms = 120) => { clearTimeout(wait); wait = setTimeout(() => { if (doc) fn(); }, ms); };
  for (const [ks, fn] of [[['colours', 'simplify', 'smallest'], () => find(false)], [['smooth', 'corner'], () => again('slide')]]) for (const k of ks) { $(k).addEventListener('input', () => { labels(); soon(fn); }); $(k).addEventListener('change', () => soon(() => { fn(); sliding = false; }, 0)); }
  $('whole').onchange = () => again();
  const restack = (list, bg = doc.look.bg) => vector({ ...doc.look, bg, list: Trace.rest(doc.look.a, im.w, im.h, list, bg) });
  $('bg').onchange = e => restack(doc.look.list.map(l => l.id === +e.target.value ? { ...l, off: false } : l), +e.target.value);

  // ---------- 2: edit ----------
  const chosen = () => doc.shapes.filter(s => picked.includes(s.id)), fabOf = id => doc.fabs.find(f => f.id === id), change = f => edit({ shapes: doc.shapes.map(s => picked.includes(s.id) ? f(s) : s) });
  // ---------- layers, in steps 1 and 2 ----------
  // Every colour starts as its own layer. Lettered from the bottom like the pattern pieces.
  const layers = () => { const on = doc.shapes.filter(s => !fabOf(s.fab).off && s.fab !== doc.bg); return [...new Set(on.map(s => s.layer))].sort((a, b) => a - b).map((v, i) => { const mine = on.filter(s => s.layer === v); return { v, letter: Pieces.letter(i), mine, fabs: [...new Set(mine.map(s => s.fab))].map(fabOf) }; }); };
  // Until something is edited by hand, the picture is traced again so the shapes fit their new places. After that they move as they are.
  function relayer(v) {
    const list = chosen(); if (doc.edited) return edit({ shapes: doc.shapes.map(s => picked.includes(s.id) ? { ...s, layer: v } : s).sort((p, q) => p.layer - q.layer) });
    const { look } = doc, live = look.list.filter(l => l.id !== look.bg && !l.off), k = Math.max(0, Math.min(live.length - 1, Math.floor(v))), spots = new Set(list.flatMap(s => s.at));
    vector({ ...look, moves: [...look.moves.filter(m => !spots.has(m.i)), ...[...spots].map(i => ({ i, col: look.a[i], by: live[k].id, off: v - k }))] }); picked = doc.shapes.filter(s => s.at.some(i => spots.has(i))).map(s => s.id); panel(); draw();
  }
  // Puts the chosen shapes in a layer of their own, just above or below where they are.
  function apart(up) { const all = layers().map(l => l.v), own = chosen().map(s => s.layer), v = up ? Math.max(...own) : Math.min(...own), i = all.indexOf(v), next = all[up ? i + 1 : i - 1]; relayer(next !== undefined ? (v + next) / 2 : up ? v + 1 : (v - .5) / 2); }
  $('over').onclick = () => apart(true); $('below').onclick = () => apart(false); $('byColour').onclick = () => vector({ ...doc.look, moves: [] });
  function layerPanel() {
    const box = $('layers'), slot = $(step === 1 ? 'slot1' : 'slot2'); if (box.parentNode !== slot) slot.append(box); const n = picked.length, all = layers(); $('apart').hidden = !n; $('over').disabled = $('below').disabled = all.some(l => l.mine.length === n && l.mine.every(s => picked.includes(s.id))); $('byColourRow').hidden = doc.edited || !doc.look.moves.length;
    $('layerHint').textContent = !n ? `Each colour starts as its own layer. To move one shape, ${UI.touch ? 'tap' : 'click'} it in the picture, then pick a layer. ${UI.touch ? 'Turn on Choose several to pick more than one.' : 'Shift-click chooses several.'}` : `${n === 1 ? '1 shape' : `${n} shapes`} chosen. ${doc.edited ? 'It moves as it is, because you have edited the drawing.'.replace(/^It moves as it is/, n === 1 ? '$&' : 'They move as they are') : `${n === 1 ? 'It is' : 'They are'} redrawn to fit the new layer.`}`;
    fill('layerList', all.reverse().map(l => {
      const i = el('i'), here = n && l.mine.filter(s => picked.includes(s.id)).length, each = 100 / l.fabs.length; i.style.background = `linear-gradient(135deg,${l.fabs.map((f, k) => `${f.hex} ${k * each}% ${(k + 1) * each}%`).join(',')})`;
      return el('li', {}, i, el('span', {}, `${l.letter}  ${l.fabs.map(f => f.name).join(', ')}`, el('small', { textContent: many(l.mine.length, 'shape') + (here && here < n ? `, ${here} chosen` : '') })), n ? el('button', { textContent: here === n ? 'Here' : 'Move here', disabled: here === n, data: `l${l.v}`, label: `Move to layer ${l.letter}`, onclick: () => relayer(l.v) }) : el('button', { textContent: 'Choose', data: `l${l.v}`, label: `Choose layer ${l.letter}`, onclick: () => { if (tool === 'points') tool = 'move'; picked = l.mine.map(s => s.id); panel(); draw(); } }));
    }));
  }
  // Copied shapes. Each paste lands a little further along. The system clipboard gets them as SVG, for other drawing apps.
  let clip = null;
  function paste() { if (step !== 2 || !doc || !clip) return; const d = 20 * clip.times++, more = clip.shapes.map(s => Shapes.copy(Shapes.map({ ...s, fab: fabOf(s.fab) ? s.fab : brushFab }, ([x, y]) => [x + d, y + d]))); picked = more.map(s => s.id); point = null; edit({ shapes: [...doc.shapes, ...more].sort((p, q) => p.layer - q.layer) }); }
  // Browsers differ in whether they send copy and paste events when no text is selected, so the keys do the work and the events only fill or read the system clipboard.
  let heldAt = 0, pastedAt = 0;
  const lately = t => Date.now() - t < 300, busy = e => step !== 2 || !doc || typing(e.target) || !!String(getSelection());
  function hold(cut) { if (lately(heldAt)) return true; const list = chosen(); if (!list.length) return false; heldAt = Date.now(); clip = { shapes: list, times: cut ? 0 : 1 }; if (cut) remove(); else say(`Copied ${many(list.length, 'shape')}.`); return true; }
  for (const kind of ['copy', 'cut']) addEventListener(kind, e => { if (busy(e) || !hold(kind === 'cut')) return; e.clipboardData.setData('text/plain', Shapes.markup(doc.w, doc.h, 'none', doc.fabs, clip.shapes)); e.preventDefault(); });
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase(); if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.repeat || stroke || busy(e)) return;
    if (k === 'c' || k === 'x') hold(k === 'x'); else if (k === 'v') setTimeout(() => { if (!lately(pastedAt)) paste(); }, 120);
  });
  $('copy').onclick = () => { const old = clip; clip = { shapes: chosen(), times: 1 }; paste(); clip = old; };
  const remove = () => { const gone = picked; picked = []; edit({ shapes: doc.shapes.filter(s => !gone.includes(s.id)) }); }; $('away').onclick = () => point && tool === 'points' ? cutPoint() : remove();
  $('joinUp').onclick = () => { const list = chosen(), one = Shapes.join(doc.shapes, list); if (!one) return say('These shapes don’t touch, and nothing on top hides the gap. Move them closer, or fill the gap with the brush.'); const keep = list.at(-1); picked = [keep.id]; edit({ shapes: doc.shapes.filter(s => s === keep || !list.includes(s)).map(s => s === keep ? { ...one, id: keep.id } : s) }); };
  const blend = list => { let l = doc.shapes; for (const id of list) { const s = l.find(s => s.id === id); if (s) l = Shapes.blend(l, s, doc.w, doc.h); } edit({ shapes: l }); }; $('melt').onclick = () => { const p = picked; picked = []; blend(p); };
  $('fab').onchange = e => { const id = +e.target.value; brushFab = id; if (picked.length) change(s => ({ ...s, fab: id })); else panel(); };
  $('addFab').onclick = () => { const id = Math.max(...doc.fabs.map(f => f.id)) + 1; brushFab = id; edit({ fabs: [...doc.fabs, { id, hex: '#e07b2a', name: fresh('Orange'), off: false }] }); };
  const fresh = base => { let n = base, i = 2; while (doc.fabs.some(f => f.name === n)) n = `${base} ${i++}`; return n; };
  $('tool').onclick = e => { const t = e.target.dataset.t; if (!t) return; tool = t; point = null; if (t === 'points') picked = picked.slice(-1); panel(); draw(); };
  $('mode').onclick = e => { const m = e.target.dataset.m; if (m) { mode = m; panel(); draw(); } }; for (const k of ['brush', 'steady']) $(k).addEventListener('input', () => { labels(); draw(); });
  function brush(pts) {
    const r = +$('brush').value, erase = mode === 'erase', list = chosen(); if (!list.length) { if (erase) return say('Choose a shape first, then erase parts of it.'); const more = Shapes.brush(null, pts, r, false, { fab: brushFab, layer: top() }); picked = more.map(s => s.id); return edit({ shapes: [...doc.shapes, ...more] }); }
    const next = [], ids = []; for (const s of doc.shapes) { if (!picked.includes(s.id) || (!erase && s !== list.at(-1))) { next.push(s); if (picked.includes(s.id)) ids.push(s.id); continue; } Shapes.brush(s, pts, r, erase).forEach((q, i) => { const t = i ? q : { ...q, id: s.id }; next.push(t); ids.push(t.id); }); }
    picked = ids; edit({ shapes: next });
  }
  // Pencil: from one place on the chosen outline to another replaces the stretch between them. Anywhere else it draws a new shape.
  const linked = () => $('link').checked, top = () => Math.max(0, ...doc.shapes.map(s => s.layer));
  function pencil(pts) {
    const k = +$('steady').value, o = { smooth: Math.max(.5, k * .9 / cam.z), tol: Math.max(.3, .5 / cam.z), corner: (50 + k * 8) * Math.PI / 180 }, list = chosen(), s = list.at(-1); let near = 0;
    for (const q of [...list].reverse()) { const r = Shapes.pencil(doc.shapes, q, pts, o, 14 / cam.z, linked()); if (Array.isArray(r)) { edit({ shapes: r }); return; } near = Math.max(near, r); }
    if (near) return say('Start and end the line on the outline of the chosen shape.'); const more = Shapes.draw(pts, o, { fab: s ? s.fab : brushFab, layer: top() }); if (!more.length) return say('Draw all the way round to make a new shape.'); picked = more.map(q => q.id); edit({ shapes: [...doc.shapes, ...more] });
  }
  function smooth(pts) { if (!picked.length) return say('Choose a shape first, then drag along its edge.'); const l = Shapes.smooth(doc.shapes, picked, pts, +$('brush').value, linked()); if (l === doc.shapes) return say('Drag along the edge of the chosen shape.'); edit({ shapes: l }); }
  function cutPoint() { const s = doc.shapes.find(s => s.id === point.id), p = point; point = null; edit({ shapes: doc.shapes.map(q => q === s ? Shapes.drop(s, p.ring, p.k) : q) }); }

  // ---------- 3: applique ----------
  const height = () => Math.min(3000, Math.max(50, (+$('height').value || 60) * 10));
  let madeFor = null; function pattern() {
    const key = `${height()} ${$('tuck').value}`; if (madeFor && ['shapes', 'fabs', 'bg'].every(k => madeFor[k] === doc[k]) && made === key) return; D = Pieces.build(doc, height() / doc.h, +$('tuck').value); madeFor = doc; made = key; cloth = null; const all = D.layers.length ? D.layers.at(-1).k + 1 : 0; $('upto').max = all; $('upto').value = all; $('uptoRow').hidden = all < 2; UI.base('upto');
  }
  $('height').addEventListener('change', () => { $('height').value = height() / 10; if (doc) refresh(); }); $('tuck').addEventListener('input', () => { labels(); soon(refresh); });
  const roll = () => Math.min(400, Math.max(30, Math.round(+$('roll').value) || 110)); $('roll').addEventListener('change', () => { $('roll').value = roll(); if (doc) panel(); }); $('method').addEventListener('change', () => { if (doc) { panel(); draw(); } });
  // How much fabric each colour takes, worked out again only when something changed.
  let sums = {}; const needs = () => { const key = `${$('method').value} ${roll()}`; if (sums.D !== D || sums.key !== key) sums = { D, key, list: D.pieces.length ? Pattern.fabric(D, Pieces.templates(D, $('method').value), roll()) : [] }; return sums.list; };
  // Thread per fabric. While the colour picker is open only the picture is drawn again, because rebuilding the list would close it.
  const threadOf = id => { const f = fabOf(id), t = doc.threads[id] || {}; return { hex: t.hex || f.hex, kind: t.kind || ($('method').value === 'turned' ? 'straight' : 'zigzag'), own: !!t.hex }; };
  const sew = (id, more) => ({ ...doc, threads: { ...doc.threads, [id]: { ...doc.threads[id], ...more } } });
  function dye(id, hex) { if (!sliding) { past.push(doc); if (past.length > 60) past.shift(); future = []; sliding = true; } doc = sew(id, { hex }); see(); }
  const see = () => { if (show !== 'colour') { show = 'colour'; press('show', 'v', show); } draw(); }, sewn = () => $('stitches').checked;
  $('stitches').onchange = () => { panel(); see(); }; $('wide').addEventListener('input', () => { labels(); see(); });
  let seams = new Map(), seamsFor = null; function seam(p, kind) { const key = `${$('wide').value}`; if (seamsFor?.D !== D || seamsFor.key !== key) { seams = new Map(); seamsFor = { D, key }; } const k = p.id + kind; if (!seams.has(k)) { const q = new Path2D(); for (const l of Stitch.marks(D, p, kind, +$('wide').value)) l.forEach(([x, y], i) => i ? q.lineTo(x, y) : q.moveTo(x, y)); seams.set(k, q); } return seams.get(k); }

  // ---------- 4: how it looks sewn ----------
  // Drawn for the part on screen, at its size there, a moment after the last change. Until then the last one stays, stretched to fit.
  const SIDES = ['Right', 'Bottom right', 'Bottom', 'Bottom left', 'Left', 'Top left', 'Top', 'Top right'], looks = () => ({ cloth: $('weave').value, turned: $('method').value === 'turned', pad: $('pad').value / 10, light: $('light').value * 45, pieces: [...D.pieces].filter(p => p.layer.k < +$('upto').value).sort((a, b) => a.n - b.n), thread: p => sewn() ? threadOf(p.shape.fab) : { kind: 'none' }, seam });
  let sewnPic = null, sewnWait = 0;
  function simulate(s) {
    const mm = D.mm, z = cam.z * s.k / mm, key = [cam.x, cam.y, cam.z, view.width, view.height, sewn(), ...['weave', 'method', 'pad', 'light', 'upto', 'wide'].map(k => $(k).value), JSON.stringify(doc.threads)].join(); if (sewnPic?.D === D && sewnPic.key === key) return; clearTimeout(sewnWait);
    sewnWait = setTimeout(() => {
      if (step !== 4 || !doc) return; const x0 = Math.max(0, -cam.x / cam.z * mm), y0 = Math.max(0, -cam.y / cam.z * mm), x1 = Math.min(D.W, (s.w - cam.x) / cam.z * mm), y1 = Math.min(D.H, (s.h - cam.y) / cam.z * mm); if (x1 <= x0 || y1 <= y0) return;
      const q = z * Math.min(1, Math.sqrt(2.4e6 / ((x1 - x0) * (y1 - y0) * z * z))), w = Math.max(1, Math.round((x1 - x0) * q)), h = Math.max(1, Math.round((y1 - y0) * q)); sewnPic = { D, key, x: x0, y: y0, w: w / q, h: h / q, pic: Sew.bake(D, { x: x0, y: y0, s: q, w, h }, looks()) }; draw();
    }, 130);
  }
  for (const k of ['weave', 'pad', 'light', 'upto']) $(k).addEventListener('input', () => { labels(); see(); });
  $('png').onclick = async e => {
    e.target.disabled = true; say('Making the picture…', true); await breathe();
    try { const s = Math.min(3000 / Math.max(D.W, D.H), 12), c = Sew.bake(D, { x: 0, y: 0, s, w: Math.round(D.W * s), h: Math.round(D.H * s) }, looks()); download(await new Promise(ok => c.toBlob(ok, 'image/png')), `${name}-sewn.png`); say(''); } catch (x) { console.error(x); say('That picture couldn’t be made. Try again.'); }
    e.target.disabled = false; e.target.focus({ preventScroll: true });
  };
  $('blendTiny').onclick = () => blend(D.pieces.filter(p => p.tiny).map(p => p.shape.id));

  // ---------- panel ----------
  const el = (t, o = {}, ...kids) => { const { data, label, ...rest } = o, e = Object.assign(document.createElement(t), rest); if (data) e.dataset.k = data; if (label) e.setAttribute('aria-label', label); e.append(...kids); return e; };
  const options = (sel, list, value) => { sel.replaceChildren(...list.map(([v, t]) => el('option', { value: v, textContent: t }))); sel.value = value; };
  const fill = (id, items) => { const key = document.activeElement?.dataset?.k; $(id).replaceChildren(...items); if (key) $(id).querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true }); };
  const press = (box, key, v) => { for (const b of $(box).children) b.setAttribute('aria-pressed', b.dataset[key] === v); }, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, swatch = hex => { const i = el('i'); i.style.background = hex; return i; };
  function labels() {
    $('coloursOut').textContent = $('colours').value; $('simplifyOut').textContent = +$('simplify').value || 'Off'; $('smallestOut').textContent = $('smallest').value; $('smoothOut').textContent = +$('smooth').value || 'Off'; $('cornerOut').textContent = +$('corner').value || 'Rounded';
    $('brushOut').textContent = $('brush').value; $('steadyOut').textContent = +$('steady').value || 'Off'; $('padOut').textContent = +$('pad').value || 'None'; $('lightOut').textContent = SIDES[$('light').value]; $('uptoOut').textContent = `${$('upto').value} of ${$('upto').max}`; $('wideOut').textContent = `${$('wide').value} mm`; $('tuckOut').textContent = +$('tuck').value ? `${$('tuck').value} mm` : 'Off';
  }
  function threadPanel() {
    const box = $('threadBox'), slot = $(`slot${step}`); if (box.parentNode !== slot) slot.append(box);
    $('sewing').hidden = !sewn(); fill('threads', doc.fabs.filter(f => D.pieces.some(p => p.shape.fab === f.id)).map(f => { const t = threadOf(f.id); return el('li', {}, el('input', { type: 'color', value: t.hex, data: `t${f.id}`, label: `Thread colour for ${f.name}`, oninput: e => dye(f.id, e.target.value), onchange: e => { dye(f.id, e.target.value); sliding = false; panel(); } }), el('span', {}, `On ${f.name}`, (() => { const s = el('select', { data: `k${f.id}`, label: `Stitch for ${f.name}`, onchange: e => { commit(sew(f.id, { kind: e.target.value })); see(); } }); options(s, Object.entries(Stitch.NAMES), t.kind); return s; })()), t.own ? el('button', { textContent: 'Match', data: `m${f.id}`, label: `Match the thread to ${f.name}`, onclick: () => { commit(sew(f.id, { hex: undefined })); see(); } }) : ''); }));
  }
  function panel() {
    labels(); $('undo').disabled = !past.length; $('redo').disabled = !future.length; view.className = step === 2 ? tool : ''; if (step < 3) layerPanel(); else threadPanel();
    if (step === 1) {
      const { list, bg } = doc.look, live = list.filter(l => l.id !== bg);
      fill('stack', [...live].reverse().map(l => { const i = live.indexOf(l), n = doc.shapes.filter(s => s.fab === l.id).length, b = (d, w, t) => el('button', { textContent: t, disabled: !live[i + d], data: `${d}-${l.id}`, label: `Move ${l.name} ${w}`, onclick: () => { const q = list.slice(), x = q.indexOf(l), y = q.indexOf(live[i + d]); [q[x], q[y]] = [q[y], q[x]]; restack(q); } }); return el('li', {}, swatch(l.hex), el('span', {}, l.name, el('small', { textContent: many(n, 'shape') })), el('div', {}, b(1, 'up', '↑'), b(-1, 'down', '↓'))); }));
      options($('bg'), [...list].reverse().map(l => [l.id, l.name]), bg);
    } else if (step === 2) {
      press('tool', 't', tool); press('mode', 'm', mode); $('brushRow').hidden = tool !== 'brush' && tool !== 'smooth'; $('modeRow').hidden = tool !== 'brush'; $('steadyRow').hidden = tool !== 'pencil'; $('linkRow').hidden = tool !== 'pencil' && tool !== 'smooth'; const list = chosen(), n = list.length; if (!fabOf(brushFab) || brushFab === doc.bg) brushFab = (doc.fabs.find(f => f.id !== doc.bg && !f.off) || doc.fabs[0]).id;
      $('hint').textContent = UI.words(tool === 'move' ? (n ? 'Drag to move. Drag a corner to resize, or the round handle to turn.' : `Click a shape to choose it, ${UI.touch ? 'or turn on Choose several under Layers' : 'or Shift-click to choose several'}. Drag empty space to look around.`) : tool === 'brush' ? (n ? (mode === 'add' ? 'Paint to grow the chosen shape.' : 'Paint to cut away from the chosen shape. Cutting right across splits it.') : mode === 'add' ? 'Paint a new shape, or click a shape first to grow it.' : 'Click a shape first, then erase parts of it.') : tool === 'pencil' ? (n ? 'Draw from one place on the outline to another to replace that part of the edge.' : 'Click a shape to redraw its edge, or draw all the way round to make a new one.') : tool === 'smooth' ? (n ? 'Drag along the edge to even it out. Repeat for more.' : 'Click a shape first, then drag along its edge.') : n ? 'Drag points and handles. Double-click the outline to add a point, and press Delete to remove one.' : 'Click a shape to see its points.');
      $('count').textContent = n ? (n === 1 ? `${fabOf(list[0].fab).name} shape` : many(n, 'shape')) : ''; $('acts').hidden = !n; $('fabRow').hidden = !n && !((tool === 'brush' && mode === 'add') || tool === 'pencil'); $('joinUp').hidden = n < 2; $('away').textContent = point && tool === 'points' ? 'Delete point' : 'Delete'; $('melt').textContent = n > 1 ? 'Blend into their surroundings' : 'Blend into its surroundings';
      const cmd = /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl+'; $('keys').textContent = `${cmd}C copies, ${cmd}V pastes, Delete removes.`;
      const same = n && list.every(s => s.fab === list[0].fab); options($('fab'), [...(n && !same ? [['', 'Several']] : []), ...doc.fabs.map(f => [f.id, f.name + (f.id === doc.bg ? ' (background)' : '')])], n ? (same ? list[0].fab : '') : brushFab);
      fill('fabs', doc.fabs.map(f => { const mine = doc.shapes.filter(s => s.fab === f.id), set = more => edit({ fabs: doc.fabs.map(q => q === f ? { ...q, ...more } : q) }); return el('li', {}, el('input', { type: 'color', value: f.hex, data: `c${f.id}`, label: `${f.name} colour`, onchange: e => set({ hex: e.target.value }) }), el('input', { type: 'text', value: f.name, maxLength: 30, data: `n${f.id}`, label: 'Colour name', onchange: e => set({ name: e.target.value.trim() || Trace.colourName(f.hex) }) }), f.id === doc.bg && !mine.length ? el('small', { textContent: 'Background' }) : mine.length ? el('button', { textContent: `Choose ${mine.length}`, data: `s${f.id}`, onclick: () => { if (tool === 'points') tool = 'move'; picked = mine.map(s => s.id); panel(); draw(); } }) : el('button', { textContent: 'Remove', data: `r${f.id}`, onclick: () => edit({ fabs: doc.fabs.filter(q => q !== f) }) })); }));
    } else if (step === 3) {
      const n = D.pieces.length; $('sizeNote').textContent = `${(D.W / 10).toFixed(1)} × ${(D.H / 10).toFixed(1)} cm, ${many(n, 'piece')}`; for (const b of ['pdf', 'shop', 'cut']) $(b).disabled = !n;
      const tiny = D.pieces.filter(p => p.tiny), one = tiny.length === 1; $('tiny').hidden = !tiny.length; if (tiny.length) $('tiny').querySelector('p').textContent = `${one ? '1 piece is' : `${tiny.length} pieces are`} very small to cut: ${tiny.slice(0, 8).map(p => p.id).join(', ')}${tiny.length > 8 ? ' and more' : ''}. Stitch over ${one ? 'it' : 'them'} instead, or blend ${one ? 'it' : 'them'} in.`;
      const list = needs(); fill('cloth', doc.fabs.map(f => { const l = [...new Set(D.layers.filter(l => l.fab === f).map(l => l.letter))], back = f.id === doc.bg, q = list.find(q => back ? q.ground : !q.ground && q.name === f.name && q.hex === f.hex), size = q ? `${q.w} × ${q.h} cm${q.off ? `, or ${q.off} cm off the roll` : ', wider than the roll'}` : '', n = q?.n; return el('li', {}, swatch(f.hex), el('span', {}, f.name, el('small', { textContent: back ? 'Background' : f.off ? 'Left out' : n ? `Layer ${l.join(', ')}: ${many(n, 'piece')}` : 'Not used' }), size ? el('small', { textContent: size }) : ''), back ? '' : el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: !f.off, data: `o${f.id}`, onchange: e => edit({ fabs: doc.fabs.map(q => q === f ? { ...q, off: !e.target.checked } : q) }) }), 'Use')); }));
    }
  }
  $('show').onclick = e => { const v = e.target.dataset.v; if (v) { show = v; press('show', 'v', v); draw(); } };

  // ---------- draw ----------
  // cam.z is screen pixels per picture pixel
  const LILAC = '#cbabff', INK = '#000';
  function size() { const r = view.getBoundingClientRect(), k = devicePixelRatio || 1; if (view.width !== Math.round(r.width * k) || view.height !== Math.round(r.height * k)) { view.width = Math.round(r.width * k); view.height = Math.round(r.height * k); } return { w: r.width, h: r.height, k }; }
  const best = s => Math.min((s.w - 48) / doc.w, (s.h - 116) / doc.h);
  function fit() { const s = size(); cam.z = Math.max(.01, best(s)); cam.x = (s.w - doc.w * cam.z) / 2; cam.y = (s.h - 68 - doc.h * cam.z) / 2; cam.mine = false; draw(); }
  function zoom(f, x, y) { const s = size(), z = Math.max(best(s) / 2, Math.min(best(s) * 40, cam.z * f)); x ??= s.w / 2; y ??= s.h / 2; cam.x = x - (x - cam.x) * z / cam.z; cam.y = y - (y - cam.y) * z / cam.z; cam.z = z; cam.mine = true; draw(); }
  let next = 0; const draw = () => { cancelAnimationFrame(next); next = requestAnimationFrame(render); };
  const onto = (s, m) => { g.setTransform(s.k * cam.z, 0, 0, s.k * cam.z, s.k * cam.x, s.k * cam.y); if (m) g.transform(...m); };
  function render() {
    if (!doc || view.hidden) return; const s = size(), px = 1 / cam.z, lines = show === 'lines', soft = hex => lines ? Pattern.tint(hex, .6) : hex, turn = stroke?.m;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, view.width, view.height); onto(s); g.fillStyle = lines ? '#fff' : fabOf(doc.bg).hex; g.fillRect(0, 0, doc.w, doc.h);
    g.save(); g.beginPath(); g.rect(0, 0, doc.w, doc.h); g.clip(); g.lineJoin = g.lineCap = 'round';
    if (show === 'photo') g.drawImage(im.canvas, 0, 0, doc.w, doc.h);
    else if (step === 4) { simulate(s); const q = sewnPic; if (q?.D === D) g.drawImage(q.pic, q.x / D.mm, q.y / D.mm, q.w / D.mm, q.h / D.mm); else { g.scale(1 / D.mm, 1 / D.mm); for (const p of looks().pieces) { g.fillStyle = p.layer.hex; g.fill(Shapes.path(p.rings), 'evenodd'); } } }
    else if (step < 3) for (const q of doc.shapes) { onto(s, turn && picked.includes(q.id) ? turn : null); const p = Shapes.path(q.rings); g.fillStyle = soft(fabOf(q.fab).hex); g.fill(p, 'evenodd'); if (lines) { g.lineWidth = 1.2 * px; g.strokeStyle = INK; g.stroke(p); } }
    else {
      for (const q of doc.shapes) if (fabOf(q.fab).off) { g.globalAlpha = lines ? .4 : 1; g.fillStyle = soft(fabOf(q.fab).hex); g.fill(Shapes.path(q.rings), 'evenodd'); g.globalAlpha = 1; }
      const k = 1 / D.mm, u = px / k; g.scale(k, k); for (const p of [...D.pieces].sort((a, b) => a.n - b.n)) { const q = Shapes.path(p.rings); g.fillStyle = soft(p.layer.hex); g.fill(q, 'evenodd'); if (lines) { g.lineWidth = 1.2 * u; g.strokeStyle = INK; g.stroke(q); } else if (sewn()) thread(p, u); }
      if (lines) { g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const p of D.pieces) { const t = Math.min(15 * u, p.r * .8); if (t / u < 7) continue; g.font = `700 ${t}px Oxanium, sans-serif`; g.fillText(p.id, p.x, p.y); } }
      if (cloth) { const q = Shapes.path(cloth.rings); g.lineWidth = 6 * u; g.strokeStyle = INK; g.stroke(q); g.lineWidth = 3 * u; g.strokeStyle = LILAC; g.stroke(q); }
    }
    if (stroke?.pts && tool === 'pencil') { onto(s); for (const [w, c] of [[4, INK], [2, LILAC]]) { g.lineWidth = w * px; g.strokeStyle = c; g.beginPath(); stroke.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); } }
    else if (stroke?.pts && tool === 'smooth') { onto(s); g.globalAlpha = .3; g.lineWidth = 2 * $('brush').value; g.strokeStyle = LILAC; g.beginPath(); stroke.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.globalAlpha = 1; }
    else if (stroke?.pts) { onto(s); const l = chosen(), e = mode === 'erase'; g.globalAlpha = e ? .75 : 1; g.lineWidth = 2 * $('brush').value; g.strokeStyle = e ? '#fff' : soft(fabOf(l.length ? l.at(-1).fab : brushFab).hex); g.beginPath(); stroke.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineTo(...stroke.pts.at(-1)); g.stroke(); g.globalAlpha = 1; }
    g.restore(); if (step > 2) return; g.lineJoin = g.lineCap = 'round';
    for (const q of chosen()) { onto(s, turn); const p = Shapes.path(q.rings), k = turn ? px / Math.hypot(turn[0], turn[1]) : px; g.lineWidth = 5 * k; g.strokeStyle = INK; g.stroke(p); g.lineWidth = 2.5 * k; g.strokeStyle = LILAC; g.stroke(p); }
    if (step === 1) return; onto(s); const dot = ([x, y], r, on, square) => { g.beginPath(); square ? g.rect(x - r * px, y - r * px, 2 * r * px, 2 * r * px) : g.arc(x, y, r * px, 0, 7); g.fillStyle = on ? LILAC : '#fff'; g.fill(); g.lineWidth = 1.8 * px; g.strokeStyle = on ? '#fff' : INK; g.stroke(); };
    if (tool === 'move' && picked.length && !stroke?.m) { const h = handles(); g.lineWidth = 1.2 * px; g.strokeStyle = INK; g.setLineDash([5 * px, 4 * px]); g.strokeRect(h.b[0], h.b[1], h.b[2] - h.b[0], h.b[3] - h.b[1]); g.setLineDash([]); h.corners.forEach(c => dot(c, 6, false, true)); dot(h.turn, 7); }
    if (tool === 'points' && picked.length === 1) { const q = chosen()[0]; if (point) { const h = hands2(q); g.lineWidth = 1.5 * px; g.strokeStyle = INK; for (const p of h.arms) if (p) { g.beginPath(); g.moveTo(...h.at); g.lineTo(...p); g.stroke(); dot(p, 5); } } q.rings.forEach((r, i) => r.curve.to.forEach((c, k) => dot(c.slice(-2), 4.5, point && point.ring === i && point.k === k, true))); }
    if ((tool === 'brush' || tool === 'smooth') && over) { g.beginPath(); g.arc(over[0], over[1], +$('brush').value, 0, 7); g.lineWidth = 3 * px; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 1.5 * px; g.strokeStyle = INK; g.stroke(); }
  }
  // A thread with a little shadow, so it also shows on fabric of the same colour.
  function thread(p, u) {
    const { hex, kind } = threadOf(p.shape.fab); if (kind === 'none') return; const q = seam(p, kind), w = Math.max(Stitch.WIDE, .9 * u);
    g.save(); g.translate(.15, .2); g.lineWidth = w + .25; g.strokeStyle = '#0000004d'; g.stroke(q); g.restore(); g.lineWidth = kind === 'satin' ? Math.max(w, .7) : w; g.strokeStyle = hex; g.stroke(q); if (kind === 'satin') { g.lineWidth = .12; g.strokeStyle = '#00000059'; g.stroke(q); }
  }
  // The box around the chosen shapes, a little way out so small shapes can still be grabbed.
  function handles() { const m = 10 / cam.z, q = Shapes.together(chosen()), b = [q[0] - m, q[1] - m, q[2] + m, q[3] + m]; return { b, mid: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], corners: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], turn: [(b[0] + b[2]) / 2, b[1] - 26 / cam.z] }; }
  // The chosen point and its two handles.
  function hands2(q) { const c = q.rings[point.ring].curve.to, a = c[point.k], b = c[(point.k + 1) % c.length]; return { at: a.slice(-2), arms: [a.length === 6 ? a.slice(2, 4) : null, b.length === 6 ? b.slice(0, 2) : null] }; }

  // ---------- pointer and keys ----------
  const fingers = new Map(); let over = null, stroke = null, space = false;
  const spot = e => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, world = ([x, y]) => [(x - cam.x) / cam.z, (y - cam.y) / cam.z], near = (p, q, r = 12) => Math.hypot(p[0] - q[0], p[1] - q[1]) * cam.z < r;
  const under = p => { for (let i = doc.shapes.length - 1; i >= 0; i--) if (Shapes.has(doc.shapes[i], p)) return doc.shapes[i]; return null; };
  const more = e => e.shiftKey || $('several').checked; // the switch stands in for Shift on touch screens
  const pick = (s, more) => { if (!s) picked = more ? picked : []; else if (more) picked = picked.includes(s.id) ? picked.filter(id => id !== s.id) : [...picked, s.id]; else picked = [s.id]; };
  // Works out what a press at p starts.
  function begin(p, e) {
    const at = spot(e), look = { from: at, pan: true }; if (step === 1 && !space) { const s = under(p); look.hit = s && !fabOf(s.fab).off ? s : null; } if (step !== 2 || e.button === 1 || space) return look;
    if (tool === 'brush' || tool === 'pencil' || tool === 'smooth') { const s = under(p); return { from: at, pts: [p], hit: s, new: !picked.length }; }
    if (tool === 'points') {
      const s = chosen()[0]; if (s) { if (point) { const h = hands2(s), side = h.arms.findIndex(a => a && near(a, p)); if (side >= 0) return { from: at, bend: side, shape: s, was: p }; } let hit = null, d = 12; s.rings.forEach((r, ring) => r.curve.to.forEach((c, k) => { const l = Math.hypot(c.at(-2) - p[0], c.at(-1) - p[1]) * cam.z; if (l < d) { d = l; hit = { id: s.id, ring, k }; } })); if (hit) { point = hit; return { from: at, nudge: true, shape: s, was: p }; } }
      return { ...look, hit: under(p) };
    }
    if (picked.length) { const h = handles(), c = h.corners.findIndex(c => near(c, p)); if (near(h.turn, p, 14)) return { from: at, spin: h.mid, was: p }; if (c >= 0) return { from: at, scale: h.corners[(c + 2) % 4], was: p }; }
    const s = under(p); if (!s) return look; if (more(e)) return { from: at, toggle: s }; const held = picked.includes(s.id); return { from: at, move: true, was: p, hit: s, held };
  }
  view.addEventListener('pointerdown', e => {
    if (!doc || e.button > 1) return; view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, spot(e)); if (fingers.size > 1) { stroke = { pinch: true }; return draw(); }
    over = world(spot(e)); stroke = begin(over, e); if (stroke.move && !stroke.held) { pick(stroke.hit); } panel(); draw();
  });
  view.addEventListener('pointermove', e => {
    if (!doc) return; const at = spot(e), was = fingers.get(e.pointerId); over = world(at); if (!was) { if (step === 2 && (tool === 'brush' || tool === 'smooth')) draw(); return; }
    if (fingers.size === 2) { const o = [...fingers].find(([k]) => k !== e.pointerId)[1], far = q => Math.hypot(q[0] - o[0], q[1] - o[1]) || 1; cam.x += (at[0] - was[0]) / 2; cam.y += (at[1] - was[1]) / 2; fingers.set(e.pointerId, at); return zoom(far(at) / far(was), (at[0] + o[0]) / 2, (at[1] + o[1]) / 2); }
    fingers.set(e.pointerId, at); const s = stroke; if (!s || s.pinch) return; if (!s.moved) { if (Math.hypot(at[0] - s.from[0], at[1] - s.from[1]) < 4) return; s.moved = true; }
    if (s.pts) s.pts.push(over);
    else if (s.pan) { s.last ||= s.from; cam.x += at[0] - s.last[0]; cam.y += at[1] - s.last[1]; s.last = at; cam.mine = true; view.classList.add('held'); }
    else if (s.move) { let dx = over[0] - s.was[0], dy = over[1] - s.was[1]; if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0; s.m = [1, 0, 0, 1, dx, dy]; }
    else if (s.scale) { const [x, y] = s.scale, a = [s.was[0] - x, s.was[1] - y], k = Math.max(.05, ((over[0] - x) * a[0] + (over[1] - y) * a[1]) / (a[0] ** 2 + a[1] ** 2)); s.m = [k, 0, 0, k, x - k * x, y - k * y]; }
    else if (s.spin) { const [x, y] = s.spin; let t = Math.atan2(over[1] - y, over[0] - x) - Math.atan2(s.was[1] - y, s.was[0] - x); if (e.shiftKey) t = Math.round(t / (Math.PI / 12)) * Math.PI / 12; const c = Math.cos(t), n = Math.sin(t); s.m = [c, n, -n, c, x - c * x + n * y, y - n * x - c * y]; }
    else if (s.nudge || s.bend >= 0) { const q = s.nudge ? Shapes.nudge(s.shape, point.ring, point.k, over[0] - s.was[0], over[1] - s.was[1]) : Shapes.bend(s.shape, point.ring, point.k, s.bend, ...over); s.start ||= doc; doc = { ...s.start, edited: true, shapes: s.start.shapes.map(t => t.id === q.id ? q : t) }; }
    draw();
  });
  const up = e => {
    if (!fingers.delete(e.pointerId) || fingers.size) return; const s = stroke, ok = e.type === 'pointerup'; stroke = null; view.classList.remove('held'); if (!s) return;
    if (s.start) { const n = doc; doc = s.start; if (ok) return commit(n); }
    else if (ok && s.m) { const [a, b, c, d, x, y] = s.m; return change(q => Shapes.map(q, ([u, v]) => [a * u + c * v + x, b * u + d * v + y])); }
    else if (ok && s.pts && tool !== 'brush' && s.moved) { panel(); draw(); return tool === 'pencil' ? pencil(s.pts) : smooth(s.pts); }
    else if (ok && s.pts && tool === 'brush' && (s.moved || !s.new || !s.hit)) { if (!s.moved && s.hit && !picked.includes(s.hit.id)) pick(s.hit); else return brush(s.pts); }
    else if (ok && !s.moved && step === 2) { if (s.toggle) pick(s.toggle, true); else if (s.move && s.held) pick(s.hit); else if (s.pts) pick(s.hit); else if (s.pan && e.button === 0) { if (tool === 'points') point = null; pick(tool === 'points' ? s.hit : null, more(e)); } }
    else if (ok && !s.moved && step === 1 && e.button === 0) { pick(s.hit, more(e)); if (s.hit) { panel(); draw(); return $('layers').scrollIntoView({ block: 'nearest' }); } }
    else if (ok && !s.moved && step === 3) { cloth = D.at(world(spot(e))[0] * D.mm, world(spot(e))[1] * D.mm); say(cloth ? `${cloth.id}, ${cloth.layer.name}, ${cloth.w / 10 < 10 ? `${Math.round(cloth.w)} × ${Math.round(cloth.h)} mm` : `${(cloth.w / 10).toFixed(1)} × ${(cloth.h / 10).toFixed(1)} cm`}` : ''); }
    panel(); draw();
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('pointerleave', () => { if (!fingers.size) { over = null; draw(); } });
  view.addEventListener('dblclick', e => { if (step !== 2 || tool !== 'points' || picked.length !== 1) return; const p = world(spot(e)), s = chosen()[0], [q, ring, k, d] = Shapes.split(s, ...p); if (d * cam.z > 14 || s.rings.some(r => r.curve.to.some(c => near(c.slice(-2), p, 8)))) return; edit({ shapes: doc.shapes.map(t => t === s ? q : t) }); point = { id: s.id, ring, k }; panel(); draw(); });
  view.addEventListener('wheel', e => { e.preventDefault(); if (doc) zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? .012 : .004)), ...spot(e)); }, { passive: false });
  view.addEventListener('keydown', e => {
    if (!doc || e.metaKey || e.ctrlKey) return; const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (e.key === ' ') space = true; else if (e.key === '+' || e.key === '=') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3); else if (e.key === '0') fit();
    else if (step < 3 && e.key === 'Tab' && doc.shapes.length) { const i = doc.shapes.findIndex(s => s.id === picked[0]) + (e.shiftKey ? -1 : 1); if (!doc.shapes[i]) { picked = []; panel(); return draw(); } picked = [doc.shapes[i].id]; point = null; panel(); draw(); }
    else if (step === 2 && d && picked.length) { const k = e.shiftKey ? 10 : 1, q = point && tool === 'points' ? point : null; q ? change(s => Shapes.nudge(s, q.ring, q.k, d[0] * k, d[1] * k)) : change(s => Shapes.map(s, ([x, y]) => [x + d[0] * k, y + d[1] * k])); }
    else if (e.key === 'Escape') { picked = []; point = cloth = null; panel(); draw(); } else return; e.preventDefault();
  });
  addEventListener('keydown', e => { if (!doc || step !== 2 || !picked.length || stroke || e.metaKey || e.ctrlKey || (e.key !== 'Delete' && e.key !== 'Backspace') || /^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return; e.preventDefault(); $('away').click(); });
  addEventListener('keyup', e => { if (e.key === ' ') space = false; }); addEventListener('blur', () => space = false);
  addEventListener('keydown', e => { if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || /^(text|number)$/.test(e.target.type) || !doc) return; e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); });
  $('less').onclick = () => zoom(1 / 1.4); $('more').onclick = () => zoom(1.4); $('fit').onclick = fit;
  new ResizeObserver(() => { if (doc) cam.mine ? draw() : fit(); }).observe($('stage'));

  // ---------- save ----------
  const download = (blob, file) => Projects.output(blob, file);
  $('svg').onclick = $('svg2').onclick = () => download(Shapes.svg(doc.w, doc.h, fabOf(doc.bg).hex, doc.fabs, doc.shapes), `${name}.svg`);
  async function save(b, kind, end) {
    for (const k of ['pdf', 'shop', 'cut']) $(k).disabled = true; say('Making the file…', true); await breathe();
    try { const o = { title: name, method: $('method').value, paper: $('paper').value, roll: roll(), wide: +$('wide').value, threads: sewn() ? Object.fromEntries(doc.fabs.map(f => [f.id, threadOf(f.id)])) : null }, items = Pieces.templates(D, o.method); download(await Pattern[kind](D, o, items), `${name}-${end}`); say(kind === 'cut' ? '' : 'Saved. Print at 100%, with no scaling.'); }
    catch (e) { console.error(e); say('That file couldn’t be made. Try fewer pieces or a smaller size.'); }
    for (const k of ['pdf', 'shop', 'cut']) $(k).disabled = false; b.focus({ preventScroll: true });
  }
  $('pdf').onclick = e => save(e.target, 'home', 'pattern.pdf'); $('shop').onclick = e => save(e.target, 'shop', 'print-shop.pdf'); $('cut').onclick = e => save(e.target, 'cut', 'cut-file.svg');

  // ---------- projects ----------
  const good = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#000000'; // a project can come from a file, and these end up in saved SVGs
  const project = () => doc && { controls: UI.controls(), step, doc: { ...doc, shapes: Shapes.pack(doc.shapes), look: { ...doc.look, a: bytes(doc.look.a) } } };
  const bytes = a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
  function reopen(s) {
    UI.controls(s.controls); $('several').checked = false; const dyed = l => l.map(f => ({ ...f, hex: good(f.hex) }));
    doc = { ...s.doc, fabs: dyed(s.doc.fabs), threads: Object.fromEntries(Object.entries(s.doc.threads).map(([k, t]) => [k, t.hex ? { ...t, hex: good(t.hex) } : t])), shapes: Shapes.unpack(s.doc.shapes), look: { ...s.doc.look, list: dyed(s.doc.look.list), a: Uint8Array.from(atob(s.doc.look.a), c => c.charCodeAt(0)) } }; go([1, 2, 3, 4].includes(s.step) ? s.step : 1); const upto = s.controls.upto; if (step > 2 && upto) { $('upto').value = upto; labels(); draw(); }
  }
  function small() { const k = 200 / Math.max(doc.w, doc.h), c = document.createElement('canvas'), o = c.getContext('2d'); c.width = Math.round(doc.w * k); c.height = Math.round(doc.h * k); o.scale(k, k); for (const [f, p] of [[doc.bg], ...doc.shapes.map(s => [s.fab, Shapes.path(s.rings)])]) { o.fillStyle = fabOf(f).hex; p ? o.fill(p, 'evenodd') : o.fillRect(0, 0, doc.w, doc.h); } return c; }
  Projects.tool({ state: project, restore: (s, file) => take(file, s), thumb: small });
  labels(); window.APP = { take, get doc() { return doc; }, get D() { return D; }, get cam() { return cam; }, get picked() { return picked; } };
}
