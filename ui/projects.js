// Keeps every project in this browser: the picture you opened, where you got to, and each file you saved. Nothing is uploaded.
// A tool calls Projects.tool({ state, restore, thumb }) once, Projects.leave() before it opens another picture, Projects.begin(file) after,
// and Projects.output(blob, name) instead of starting a download itself. The rest happens here.
window.Projects = (() => {
  const off = !!window.claude; // a copy on claude.ai stands alone
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8), here = document.currentScript.src, root = new URL('..', here).href;
  const el = (t, o = {}, ...kids) => { const { icon, label, ...rest } = o, e = Object.assign(document.createElement(t), rest); if (icon) e.dataset.icon = icon; if (label) e.setAttribute('aria-label', label); e.append(...kids); return e; };

  // ---------- the database: projects are small and written often, files are large and written once ----------
  // project: { id, tool, name, created, updated, state: text, thumb: blob }. file: { id, project, kind: input | output | work, name, blob, created }
  let opened = null, handle = null; // handle: the database once it is open, for writing while the page closes
  const db = () => opened ||= new Promise((ok, no) => {
    const r = indexedDB.open('tools-projects', 1); r.onerror = () => { opened = null; no(r.error); };
    r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('files', { keyPath: 'id' }).createIndex('project', 'project'); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opened = handle = null; }; ok(handle = r.result); };
  });
  // runs one all-or-nothing change, and gives back the result of the request that work returns
  const run = async (mode, work) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(['projects', 'files'], mode), r = work(t.objectStore('projects'), t.objectStore('files')); t.oncomplete = () => ok(r?.result); t.onabort = t.onerror = () => no(t.error || r?.error); }); };
  const get = id => run('readonly', p => p.get(id)), all = async () => (await run('readonly', p => p.getAll())).sort((a, b) => b.updated - a.updated);
  const files = async id => (await run('readonly', (p, f) => f.index('project').getAll(id))).sort((a, b) => a.created - b.created);
  const rename = (id, name) => run('readwrite', p => { p.get(id).onsuccess = e => { const r = e.target.result; if (r) p.put({ ...r, name }); }; });
  const removeFile = id => run('readwrite', (p, f) => f.delete(id));
  const remove = id => run('readwrite', (p, f) => { p.delete(id); f.index('project').getAllKeys(id).onsuccess = e => e.target.result.forEach(k => f.delete(k)); });
  const add = (project, list) => run('readwrite', (p, f) => { p.put(project); list.forEach(x => f.put(x)); });
  async function copy(id) { const p = await get(id), now = Date.now(), to = uid(); await add({ ...p, id: to, name: `${p.name} copy`, created: now, updated: now }, (await files(id)).map(f => ({ ...f, id: uid(), project: to }))); return to; }

  // ---------- the project that is open in a tool ----------
  let cfg = null, now = null, last = null, timer = 0, busy = Promise.resolve(), restoring = false, row = null;
  const tell = t => { if (row) row.status.textContent = t; };
  const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const fail = e => { console.error(e); tell(e?.name === 'QuotaExceededError' ? 'Not saved: this browser is out of room. Back up and delete some projects.' : 'Not saved: this browser doesn’t let the page keep files.'); };
  const queue = job => busy = busy.then(job).catch(fail); // one change at a time, in order
  const look = () => { const s = cfg?.state(); return s ? JSON.stringify(s) : null; };
  function small() {
    const from = cfg.thumb(); if (!from?.width) return null; const k = Math.min(1, 200 / Math.max(from.width, from.height)), c = el('canvas'); c.width = Math.max(1, Math.round(from.width * k)); c.height = Math.max(1, Math.round(from.height * k));
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); return new Promise(ok => c.toBlob(ok, 'image/png'));
  }
  const address = id => { const u = new URL(location.href); id ? u.searchParams.set('project', id) : u.searchParams.delete('project'); try { history.replaceState(null, '', u); } catch {} };
  function fresh(name) { const t = Date.now(); now = { id: uid(), tool: cfg.folder, name: name || cfg.name?.() || 'Untitled', created: t, updated: t }; last = null; address(now.id); navigator.storage?.persist?.().catch(() => {}); return now; }
  // Writes the working state if it changed. extra: files that belong with it. Reads the tool at once, so it is safe to open something else right after.
  function save(extra = [], force) {
    clearTimeout(timer); timer = 0; if (off || restoring || !cfg) return busy; const state = look(); if (!state || (!force && !extra.length && state === last)) return busy;
    if (!now) fresh(); const p = now, known = p.stored, shot = small(); last = state; p.updated = Date.now(); p.stored = true;
    return queue(async () => {
      const thumb = p.thumb = await shot, old = known && await get(p.id); if (known && !old) { if (p === now) { now = last = null; address(); show(); } return; } // deleted in another tab
      try { await add({ id: p.id, tool: p.tool, name: p.name, created: p.created, updated: p.updated, state, thumb }, extra); } catch (e) { p.stored = known; if (p === now) last = null; throw e; }
      if (p === now) { tell(`Saved ${clock(p.updated)}`); show(); }
    });
  }
  // The page is closing and nothing may be waited for, so this writes at once, with the last preview.
  function hurry() {
    if (off || restoring || !cfg) return; if (!now?.stored || !handle) return void save(); const state = look(); if (!state || state === last) return;
    last = state; now.updated = Date.now(); const { id, tool, name, created, updated, thumb = null } = now;
    try { const t = handle.transaction('projects', 'readwrite'); t.objectStore('projects').put({ id, tool, name, created, updated, state, thumb }); t.commit?.(); } catch (e) { console.error(e); }
  }
  const file = (kind, name, blob) => ({ id: uid(), project: now.id, kind, name, blob, created: Date.now() });
  const leave = () => off ? busy : save();
  function begin(input, work = {}) { // work: what was worked out from the picture and takes long to do again, { name: blob }
    if (off) return; clearTimeout(timer); fresh((input.name || 'Untitled').replace(/\.[^.]+$/, ''));
    return save([file('input', input.name || 'picture.png', input), ...Object.entries(work).map(([k, b]) => file('work', k, b))], true);
  }
  const download = (blob, name) => { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); };
  async function output(blob, name) {
    download(blob, name); if (off || !cfg) return; if (!now) { if (!look()) return; fresh(); } const p = now, one = file('output', name, blob);
    await busy; try { // the same file saved twice is kept once
      const was = (await files(p.id)).filter(f => f.kind === 'output' && f.name === name && f.blob.size === blob.size).at(-1);
      if (was) { const [a, b] = (await Promise.all([was.blob.arrayBuffer(), blob.arrayBuffer()])).map(x => new Uint8Array(x)); if (a.every((v, i) => v === b[i])) return save(); }
    } catch (e) { return fail(e); }
    return p === now ? save([one], true) : queue(() => run('readwrite', (_, f) => f.put(one)));
  }
  const touched = () => { if (off || restoring || !cfg) return; clearTimeout(timer); timer = setTimeout(save, 1200); };

  // Opens the project named in the address. Gives true if there was one.
  async function tool(o) {
    cfg = o; cfg.folder = new URL(location.href).pathname.split('/').at(-2); if (off) return false; panel();
    for (const k of ['input', 'change', 'pointerup', 'keyup', 'click', 'drop']) addEventListener(k, e => { if (!row.box.contains(e.target)) touched(); }, true);
    addEventListener('visibilitychange', () => { if (document.hidden) hurry(); }); addEventListener('pagehide', hurry);
    addEventListener('click', async e => { // links wait until everything is kept
      const a = e.target.closest?.('a[href]'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.download) return; e.preventDefault(); await save(); await busy; location.href = a.href;
    });
    const id = new URL(location.href).searchParams.get('project'); if (!id) { show(); return false; }
    restoring = true; try {
      const p = await get(id); if (!p || p.tool !== cfg.folder) { address(); tell('That project isn’t in this browser.'); return false; }
      const list = await files(id), input = list.find(f => f.kind === 'input'); tell('Opening your project…');
      await cfg.restore(JSON.parse(p.state), input && new File([input.blob], input.name, { type: input.blob.type }), Object.fromEntries(list.filter(f => f.kind === 'work').map(f => [f.name, f.blob])), p.name);
      now = { ...p, stored: true }; last = look(); if (!last) { now = null; address(); tell('This project couldn’t be opened. It is still in My projects.'); return true; } tell(`Saved ${new Date(p.updated).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${clock(p.updated)}`); return true;
    } catch (e) { console.error(e); now = null; address(); tell('This project couldn’t be opened. It is still in My projects.'); return false; } finally { restoring = false; show(); }
  }
  const ready = () => { last = look(); }; // what a built-in example looks like untouched. It only becomes a project once you change it

  // ---------- the project row at the top of the controls ----------
  function panel() {
    const name = el('input', { type: 'text', maxLength: 80, label: 'Project name', placeholder: 'Nothing saved yet' }), list = el('button', { icon: 'frames', textContent: 'Files' }), go = el('a', { className: 'button', icon: 'folder', textContent: 'My projects', href: `${root}projects/index.html` }), status = el('p', { className: 'status', textContent: 'Your work is kept here once you open a picture.' });
    status.setAttribute('role', 'status'); row = { name, list, status, box: el('div', { className: 'set', id: 'project' }, name, list, go, status) }; document.getElementById('panel').prepend(row.box);
    name.onchange = () => { if (!now) return; now.name = name.value = name.value.trim() || now.name; queue(() => rename(now.id, now.name)); }; name.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); };
    list.onclick = async () => { await save(); await busy; if (now) sheet(now, show); };
  }
  async function show() { if (!row) return; row.name.disabled = row.list.disabled = !now; if (document.activeElement !== row.name) row.name.value = now?.name || ''; let n = 0; if (now) try { n = (await files(now.id)).filter(f => f.kind !== 'work').length; } catch {} row.list.textContent = n ? `Files (${n})` : 'Files'; }

  // ---------- looking at the files of a project ----------
  const size = n => n < 1e3 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(1)} MB`, when = t => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf', heic: 'image/heic', heif: 'image/heif' }, ending = n => n.split('.').at(-1).toLowerCase(), typed = (b, n) => new Blob([b], { type: TYPES[ending(n)] || 'application/octet-stream' });
  const dialog = (title, ...kids) => { const shut = el('button', { icon: 'close', textContent: 'Close' }), d = el('dialog', { label: title }, el('header', {}, el('h2', { textContent: title }), shut), ...kids); shut.onclick = () => d.close(); d.onclick = e => { if (e.target === d) d.close(); }; d.onclose = () => d.remove(); d.onkeydown = e => e.stopPropagation(); document.body.append(d); d.showModal(); return d; };
  // pictures, SVG too, are only ever shown as images, so nothing inside a file can run
  function view(f) {
    const url = URL.createObjectURL(typed(f.blob, f.name)); if (ending(f.name) === 'pdf') { open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 6e4); return; }
    const im = el('img', { src: url, alt: f.name }), d = dialog(f.name, im); d.classList.add('wide'); im.onerror = () => im.replaceWith(el('p', { textContent: 'This browser can’t show this kind of file. Download it instead.' })); d.addEventListener('close', () => URL.revokeObjectURL(url));
  }
  // Delete asks once more on the button itself
  const sure = (text, label, act) => { const b = el('button', { className: 'danger', icon: 'trash', textContent: text, label }); let t; b.onclick = () => { if (t) { clearTimeout(t); return act(); } b.textContent = 'Sure?'; b.setAttribute('aria-label', `${label}: press again to confirm`); t = setTimeout(() => { t = 0; b.textContent = text; b.setAttribute('aria-label', label); }, 4000); }; return b; };
  async function sheet(p, changed) {
    const box = el('div'), d = dialog(p.name, box);
    const fill = async () => {
      const list = (await files(p.id)).filter(f => f.kind !== 'work'), part = (title, kind, none) => { const mine = list.filter(f => f.kind === kind).reverse(); return [el('h3', { textContent: title }), mine.length ? el('ul', { className: 'list files' }, ...mine.map(f => el('li', {}, el('span', {}, f.name, el('small', { textContent: `${when(f.created)}, ${size(f.blob.size)}` })), el('div', {}, el('button', { icon: 'eye', textContent: 'Open', label: `Open ${f.name}`, onclick: () => view(f) }), el('button', { icon: 'save', textContent: 'Download', label: `Download ${f.name}`, onclick: () => download(f.blob, f.name) }), ...(kind === 'output' ? [sure('Delete', `Delete ${f.name}`, async () => { await removeFile(f.id); fill(); changed?.(); })] : []))))) : el('p', { textContent: none })]; };
      box.replaceChildren(...part('Went in', 'input', 'This project started from the built-in example.'), ...part('Came out', 'output', 'Files you save from the tool also show up here.'));
    }; await fill(); return d;
  }

  // ---------- backups: a normal zip, with a folder for each project ----------
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n; }), crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
  const clean = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+/, '').trim().slice(0, 80) || 'Untitled';
  async function pack(ids) {
    const parts = [], index = []; let at = 0, n = 0; const taken = new Set(), unique = s => { let r = s, i = 2; while (taken.has(r.toLowerCase())) r = s.replace(/(\.[^./]*)?$/, ` ${i++}$1`); taken.add(r.toLowerCase()); return r; };
    const put = async (path, blob) => {
      const name = new TextEncoder().encode(path), data = new Uint8Array(await blob.arrayBuffer()), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), t = new Date(), time = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, date = t.getFullYear() - 1980 << 9 | t.getMonth() + 1 << 5 | t.getDate();
      h.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true);
      for (const [v, o] of [[h, 4], [c, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc(data), true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true); }
      c.setUint32(42, at, true); parts.push(h, name, blob); index.push(c, name); at += 30 + name.length + data.length; n++;
    };
    for (const id of ids) {
      const p = await get(id); if (!p) continue; const dir = unique(clean(p.name)), list = await files(id), meta = [];
      for (const f of list) { const path = unique(`${dir}/${{ input: 'input', output: 'output', work: 'working files' }[f.kind]}/${clean(f.name)}`); meta.push({ path: path.slice(dir.length + 1), kind: f.kind, name: f.name, created: f.created }); await put(path, f.blob); }
      if (p.thumb) await put(`${dir}/working files/preview.png`, p.thumb);
      await put(`${dir}/project.json`, new Blob([JSON.stringify({ format: 1, id: p.id, tool: p.tool, name: p.name, created: p.created, updated: p.updated, files: meta, state: p.state })]));
    }
    const size = index.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Blob([...parts, ...index, e], { type: 'application/zip' });
  }
  async function unzip(blob) { // path -> function that gives the blob
    const tail = new DataView(await blob.slice(-65557).arrayBuffer()); let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
    const from = tail.getUint32(e + 16, true), v = new DataView(await blob.slice(from, from + tail.getUint32(e + 12, true)).arrayBuffer()), out = new Map();
    for (let p = 0, k = tail.getUint16(e + 10, true); k--;) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), a = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), path = new TextDecoder().decode(new Uint8Array(v.buffer, p + 46, a)).normalize(); p += 46 + a + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      out.set(path, async () => { const h = new DataView(await blob.slice(at, at + 30).arrayBuffer()), s = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), d = blob.slice(s, s + size); return how ? new Response(d.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : d; });
    }
    return out;
  }
  // Gives how many projects came in, and how many were already here.
  async function unpack(blob) {
    const zip = await unzip(blob); let added = 0, had = 0;
    for (const [path, read] of zip) {
      if (!/(^|\/)project\.json$/.test(path) || path.startsWith('__MACOSX')) continue; const dir = path.slice(0, -'project.json'.length), m = JSON.parse(await (await read()).text());
      if (m.format !== 1 || !window.TOOLS.some(t => t.folder === m.tool) || typeof m.state !== 'string' || !Array.isArray(m.files)) continue; JSON.parse(m.state);
      const old = await get(String(m.id)); if (old && old.updated === m.updated) { had++; continue; } const id = old ? uid() : String(m.id), list = []; // a different version of one you have comes in beside it
      for (const f of m.files) { const r = zip.get((dir + f.path).normalize()); if (!r) throw new Error(`missing ${f.path}`); if (!['input', 'output', 'work'].includes(f.kind)) continue; const b = await r(); list.push({ id: uid(), project: id, kind: f.kind, name: String(f.name), created: +f.created || Date.now(), blob: typed(await b.arrayBuffer(), String(f.name)) }); }
      const t = zip.get(`${dir}working files/preview.png`.normalize()); await add({ id, tool: m.tool, name: String(m.name).slice(0, 80), created: +m.created || Date.now(), updated: +m.updated || Date.now(), state: m.state, thumb: t ? typed(await (await t()).arrayBuffer(), 'preview.png') : null }, list); added++;
    }
    return { added, had };
  }
  return { tool, ready, leave, begin, output, all, files, get, rename, remove, copy, sheet, sure, pack, unpack, download, size, when, el, clean, saving: () => busy, get current() { return now; }, get wanted() { return !off && new URL(location.href).searchParams.has('project'); } };
})();
