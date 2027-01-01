{
  const $ = i => document.getElementById(i);
  let photo = null, art = null, name = 'pixel-art', turn = 0;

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
    if (!file) return; const mine = ++turn; say(''); if (!saved) Projects.leave();
    try {
      const im = await decode(file); if (mine !== turn) return;
      photo = im; name = (file.name || 'pixel-art').replace(/\.[^.]+$/, ''); say(''); $('empty').hidden = true; $('view').hidden = false; if (saved) UI.controls(saved.controls); make(); if (!saved) Projects.begin(file);
    } catch (e) {
      if (mine !== turn) return; console.warn(e);
      say(e.message === 'offline' ? 'Opening HEIC photos needs an internet connection the first time. Connect and try again.' : 'That file didn’t open as an image. Try a PNG, JPG or HEIC.');
    }
  }
  $('open').onclick = $('empty').onclick = () => $('file').click();
  $('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => { e.preventDefault(); $('drop').hidden = false; });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  addEventListener('drop', e => { e.preventDefault(); $('drop').hidden = true; take(e.dataTransfer.files[0]); });
  addEventListener('paste', e => take([...e.clipboardData.files][0]));

  // ---------- make ----------
  function labels() { $('sizeOut').textContent = art ? `${art.cols} × ${art.rows}` : $('size').value; $('coloursOut').textContent = $('colours').value; }
  function make() {
    if (photo) { art = Pixelate.make(photo, +$('size').value, +$('colours').value); Pixelate.draw(art, $('view'), zoom()); $('knit').disabled = $('save').disabled = false; }
    labels();
  }
  // whole pixels per square, and no side over 1600, which is what Pixel to knit reads without resizing
  const zoom = () => Math.floor(1600 / Math.max(art.cols, art.rows));
  let next = 0; for (const k of ['size', 'colours']) $(k).addEventListener('input', () => { cancelAnimationFrame(next); next = requestAnimationFrame(make); });
  labels();

  // ---------- use ----------
  $('save').onclick = () => $('view').toBlob(b => Projects.output(b, `${name}-pixel-art.png`), 'image/png');
  $('knit').onclick = async () => {
    await Projects.leave();
    try { sessionStorage.setItem('pixel-art', JSON.stringify({ name, src: $('view').toDataURL('image/png') })); location.href = '../pixel-to-knit/index.html'; }
    catch { say('This browser blocked the hand-over. Save the PNG and open it in Pixel to knit instead.'); }
  };
  Projects.tool({ state: () => art && { controls: UI.controls() }, restore: (s, file) => take(file, s), thumb: () => $('view') });
  window.APP = { take, get art() { return art; } };
}
