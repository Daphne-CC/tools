// The crop step. It only picks a rectangle on the original picture, which is never changed, so the crop can be redone at any time.
window.Crop = (() => {
  const $ = i => document.getElementById(i), stage = $('stage'), sheet = $('sheet'), box = $('cropBox');
  let im = null, rect = null, ratio = 0, done = null, grab = null; // rect is in the original's pixels, ratio is width / height or 0 for free
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), least = () => Math.min(16, im.width, im.height);
  const all = () => ({ x: 0, y: 0, w: im.width, h: im.height });
  const tidy = r => { const w = clamp(Math.round(r.w), 1, im.width), h = clamp(Math.round(r.h), 1, im.height); return { x: clamp(Math.round(r.x), 0, im.width - w), y: clamp(Math.round(r.y), 0, im.height - h), w, h }; };
  function show() {
    const r = tidy(rect); for (const [k, v] of [['left', r.x / im.width], ['top', r.y / im.height], ['width', r.w / im.width], ['height', r.h / im.height]]) box.style[k] = v * 100 + '%';
    $('cropSize').textContent = `${r.w} × ${r.h} pixels`;
  }
  function fit() {
    if (!im) return; const css = getComputedStyle(stage), k = Math.min((stage.clientWidth - parseFloat(css.paddingLeft) * 2) / im.width, (stage.clientHeight - parseFloat(css.paddingTop) * 2) / im.height), dpr = devicePixelRatio || 1;
    const w = Math.max(1, im.width * k), h = Math.max(1, im.height * k), c = $('original'); $('crop').style.width = w + 'px'; $('crop').style.height = h + 'px';
    c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
  }
  // the same middle and roughly the same area, in the new shape
  function shape() {
    if (ratio) { const w = Math.min(im.width, im.height * ratio, Math.sqrt(rect.w * rect.h * ratio)), h = w / ratio; rect = { x: clamp(rect.x + (rect.w - w) / 2, 0, im.width - w), y: clamp(rect.y + (rect.h - h) / 2, 0, im.height - h), w, h }; }
    show();
  }
  function setRatio(v) { $('ratio').value = v; ratio = v === 'free' ? 0 : v === 'same' ? im.width / im.height : v.split(':').reduce((a, b) => a / b); }
  // hx and hy say which edge moves: -1 left or top, 1 right or bottom, 0 neither
  function resize(r, hx, hy, dx, dy) {
    const m = least(); let { x, y, w, h } = r;
    if (!ratio) {
      if (hx > 0) w = clamp(w + dx, m, im.width - x); if (hy > 0) h = clamp(h + dy, m, im.height - y);
      if (hx < 0) { const n = clamp(x + dx, 0, x + w - m); w += x - n; x = n; } if (hy < 0) { const n = clamp(y + dy, 0, y + h - m); h += y - n; y = n; }
      return { x, y, w, h };
    }
    const ax = hx > 0 ? x : hx < 0 ? x + w : x + w / 2, ay = hy > 0 ? y : hy < 0 ? y + h : y + h / 2; // the point that stays put
    const mw = hx > 0 ? im.width - ax : hx < 0 ? ax : 2 * Math.min(ax, im.width - ax), mh = hy > 0 ? im.height - ay : hy < 0 ? ay : 2 * Math.min(ay, im.height - ay);
    const W = clamp(Math.max(hx ? w + dx * hx : 0, hy ? (h + dy * hy) * ratio : 0), 1, Math.min(mw, mh * ratio)), small = Math.max(m, m * ratio), nw = Math.min(Math.max(W, small), mw, mh * ratio), nh = nw / ratio;
    return { x: hx > 0 ? ax : hx < 0 ? ax - nw : ax - nw / 2, y: hy > 0 ? ay : hy < 0 ? ay - nh : ay - nh / 2, w: nw, h: nh };
  }
  const move = (r, dx, dy) => ({ ...r, x: clamp(r.x + dx, 0, im.width - r.w), y: clamp(r.y + dy, 0, im.height - r.h) });
  box.onpointerdown = e => {
    if (e.button || grab) return; const d = e.target.dataset.h; grab = { id: e.pointerId, x: e.clientX, y: e.clientY, r: { ...rect }, h: d && d.split(',').map(Number) }; box.setPointerCapture(e.pointerId);
  };
  box.onpointermove = e => {
    if (grab?.id !== e.pointerId) return; const b = $('crop').getBoundingClientRect(), dx = (e.clientX - grab.x) * im.width / b.width, dy = (e.clientY - grab.y) * im.height / b.height;
    rect = grab.h ? resize(grab.r, ...grab.h, dx, dy) : move(grab.r, dx, dy); show();
  };
  box.onpointerup = box.onpointercancel = () => { grab = null; };
  box.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault();
    const n = Math.max(1, Math.round(im.width / 100)), [x, y] = [d[0] * n, d[1] * n]; rect = e.shiftKey ? resize(rect, d[0] ? 1 : 0, d[1] ? 1 : 0, x, y) : move(rect, x, y); show();
  };
  $('ratio').onchange = () => { setRatio($('ratio').value); shape(); };
  $('cropAll').onclick = () => { setRatio('free'); rect = all(); show(); };
  function close(result) { if (!im) return; const f = done; im = done = grab = null; $('crop').hidden = sheet.hidden = true; $('panel').hidden = $('strip').hidden = false; f(result); }
  $('cropUse').onclick = () => close(tidy(rect)); $('cropCancel').onclick = () => close(null);
  addEventListener('keydown', e => { if (!im) return; if (e.key === 'Escape') close(null); else if (e.key === 'Enter' && !/^(BUTTON|SELECT|A)$/.test(e.target.tagName)) { e.preventDefault(); close(tidy(rect)); } });
  new ResizeObserver(fit).observe(stage);
  return {
    open(image, from, then) { im = image; done = then; rect = { ...(from || all()) }; setRatio('free'); $('panel').hidden = $('strip').hidden = true; $('crop').hidden = sheet.hidden = false; fit(); show(); box.focus({ preventScroll: true }); },
    close: () => close(null), get on() { return !!im; }, resize: (...a) => resize(...a)
  };
})();
