// Shared by every tool: the pixel art, the top bar, and what the slider rows can do. Load it after tools.js.
window.UI = (() => {
  // ---------- pixel art ----------
  // One letter is one pixel. Sprites live with their tool in tools.js.
  const INKS = { a: '#e0e0e0', b: '#cbabff', c: '#a9f54b', d: '#757575', r: '#ff6b3d', X: '#000', 1: '#ffb3a8', 2: '#ff3b2f', 3: '#b3170f', 4: '#5c0a06' };
  const ICONS = {
    load: '............/.....XX...../....XXXX..../...XXXXXX.../..XX.XX.XX../.....XX...../.....XX...../.....XX...../.X........X./.X........X./.XXXXXXXXXX./............',
    save: '............/.....XX...../.....XX...../.....XX...../..XX.XX.XX../...XXXXXX.../....XXXX..../.....XX...../.X........X./.X........X./.XXXXXXXXXX./............',
    play: '............/...XX......./...XXXX...../...XXXXXX.../...XXXXXXXX./...XXXXXXXX./...XXXXXXXX./...XXXXXXXX./...XXXXXX.../...XXXX...../...XX......./............',
    stop: '............/............/..XXXXXXXX../..XXXXXXXX../..XXXXXXXX../..XXXXXXXX../..XXXXXXXX../..XXXXXXXX../..XXXXXXXX../..XXXXXXXX../............/............',
    shuffle: '............/........X.../XXX.....XX../...X..XXXXX./....XX..XX../....XX..X.../....XX..X.../....XX..XX../...X..XXXXX./XXX.....XX../........X.../............',
    grid: '............/.XXXX..XXXX./.X..X..X..X./.X..X..X..X./.XXXX..XXXX./............/............/.XXXX..XXXX./.X..X..X..X./.X..X..X..X./.XXXX..XXXX./............',
    undo: '............/....X......./...XX......./..XXXXXXX.../.XXXXXXXXX../..XX.....XX./...XX.....X./....X.....X./..........X./.........XX./...XXXXXXX../............',
    redo: '............/.......X..../.......XX.../...XXXXXXX../..XXXXXXXXX./.XX.....XX../.X.....XX.../.X.....X..../.X........../.XX........./..XXXXXXX.../............',
    trash: '............/....XXXX..../.XXXXXXXXXX./............/..XXXXXXXX../..X.XX.X.X../..X.XX.X.X../..X.XX.X.X../..X.XX.X.X../..X.XX.X.X../..XXXXXXXX../............',
    next: '............/............/......X...../......XX..../......XXX.../.XXXXXXXXX../.XXXXXXXXXX./.XXXXXXXXX../......XXX.../......XX..../......X...../............',
    crop: '...X......../...X......../...X......../XXXXXXXXX.../...X....X.../...X....X.../...X....X.../...X....X.../...XXXXXXXXX/........X.../........X.../........X...',
    copy: '............/.XXXXXXX..../.X.....X..../.X.....X..../.X.XXXXXXXX./.X.X......X./.X.X......X./.XXX......X./...X......X./...X......X./...XXXXXXXX./............',
    print: '............/...XXXXXX.../...X....X.../...X....X.../.XXXXXXXXXX./.XXXXXXXX.X./.XXXXXXXXXX./.X.XXXXXX.X./.XXX....XXX./...X....X.../...XXXXXX.../............',
    cut: '............/.XX......XX./.XX.....XX../..XX...XX.../...XX.XX..../....XXX...../....XXX...../.XXX.XXX..../.X.X..X.XXX./.XXX..X...X./......XXXXX./............',
    eye: '............/............/...XXXXXX.../..XX....XX../.XX..XX..XX./.X..XXXX..X./.X..XXXX..X./.XX..XX..XX./..XX....XX../...XXXXXX.../............/............',
    folder: '............/............/.XXXXX....../.X....X...../.X.....XXXX./.X........X./.X........X./.X........X./.X........X./.XXXXXXXXXX./............/............',
    frames: '............/..XXXXXX..../..X....XX.../..X....XXX../..X......X../..X.XXXX.X../..X......X../..X.XXXX.X../..X......X../..X......X../..XXXXXXXX../............',
    close: '............/.XX......XX./.XXX....XXX./..XXX..XXX../...XXXXXX.../....XXXX..../....XXXX..../...XXXXXX.../..XXX..XXX../.XXX....XXX./.XX......XX./............'
  };
  // rows of letters in, a picture for CSS out. Runs of one colour become one shape
  function art(rows) {
    if (typeof rows === 'string') rows = rows.split('/'); let o = '';
    rows.forEach((r, y) => { for (const m of r.matchAll(/([^.])\1*/g)) o += `<path fill='${INKS[m[1]]}' d='M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z'/>`; });
    return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${rows[0].length} ${rows.length}' shape-rendering='crispEdges'>${o}</svg>`)}")`;
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent: Object.entries(ICONS).map(([k, v]) => `[data-icon=${k}]::before{--i:${art(v)}}`).join('') + (window.TOOLS || []).filter(t => t.sprite).map(t => `[data-sprite=${t.folder}]{background-image:${art(t.sprite)}}`).join('') }));

  // ---------- top bar ----------
  const root = new URL('..', document.currentScript.src).href, make = (t, o, ...kids) => { const e = Object.assign(document.createElement(t), o); e.append(...kids); return e; };
  const sprite = folder => { const i = make('i', { className: 'sprite' }); i.dataset.sprite = folder; i.setAttribute('aria-hidden', 'true'); return i; };
  function nav(here = '') {
    const bar = document.getElementById('nav'); if (window.claude) return bar.remove(); // a copy on claude.ai stands alone
    bar.setAttribute('aria-label', 'Tools'); // index.html is spelled out so the links also work when opened straight from disk
    const link = (folder, ...kids) => { const a = make('a', { href: `${root}${folder ? folder + '/' : ''}index.html` }, ...kids); if (folder === here) a.setAttribute('aria-current', 'page'); return a; };
    const mark = link('', 'Tools'); mark.className = 'mark'; mark.removeAttribute('aria-current');
    bar.replaceChildren(mark, link('', 'All tools'), link('projects', 'Projects'), ...window.TOOLS.map(t => link(t.folder, sprite(t.folder), t.name)));
    const on = bar.querySelector('[aria-current]'); if (here && on) bar.scrollLeft = on.offsetLeft - 20;
  }

  // ---------- slider rows ----------
  // <label>Name<output></output><input type="range"></label>. The tool writes the output, in its own words ("34%", "Off").
  // A row turns lilac when it differs from where it started. Double-click its name to go back. Click the value to type one.
  const rows = [], paint = r => {
    const { min, max, value } = r.range; r.range.style.setProperty('--p', (max > min ? (value - min) / (max - min) * 100 : 0) + '%');
    r.label.classList.toggle('changed', +value !== +r.start);
  };
  function set(r, v) { r.range.value = v; for (const t of ['input', 'change']) r.range.dispatchEvent(new Event(t, { bubbles: true })); paint(r); }
  const ofHundred = r => /%$/.test(r.out.textContent) && +r.range.max < 10 ? 100 : 1; // some percentages are stored as 0 to 1
  function row(range) {
    const label = range.closest('label'), out = label?.querySelector('output'); if (!out) return;
    const r = { range, label, out, start: range.value }; rows.push(r); label.htmlFor = range.id; label.title = 'Double-click the name to reset';
    const name = label.firstChild.textContent.trim(); range.setAttribute('aria-label', name);
    out.contentEditable = 'true'; out.inputMode = 'decimal'; out.spellcheck = false; out.setAttribute('role', 'textbox'); out.setAttribute('aria-label', `${name}, type a value`);
    let was = null;
    out.onclick = e => e.preventDefault(); // otherwise the label hands the focus to the slider
    out.onfocus = () => { was = out.textContent; r.k = ofHundred(r); out.textContent = +(range.value * r.k).toFixed(2); getSelection().selectAllChildren(out); };
    out.onblur = () => { if (was === null) return; const n = parseFloat(out.textContent.replace(',', '.')), typed = Number.isFinite(n) && Math.abs(n / r.k - range.value) > 1e-6; out.textContent = was; was = null; getSelection().removeAllRanges(); if (typed) set(r, n / r.k); };
    out.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); out.blur(); } if (e.key === 'Escape') { out.textContent = ''; out.blur(); } };
    out.onpaste = e => { e.preventDefault(); e.stopPropagation(); out.textContent = parseFloat(e.clipboardData.getData('text/plain')) || ''; };
    range.addEventListener('input', () => paint(r)); new MutationObserver(() => { if (was === null) paint(r); }).observe(out, { childList: true, characterData: true, subtree: true });
    label.addEventListener('dblclick', e => { if (e.target === label) set(r, r.start); }); paint(r);
  }
  let ready; const started = new Promise(ok => ready = ok);
  document.addEventListener('DOMContentLoaded', () => { document.querySelectorAll('input[type=range]').forEach(row); ready(); });
  // "This is the new normal": call it when the tool itself moves a slider, so the row doesn't count as changed by you.
  const base = (...ids) => started.then(() => rows.forEach(r => { if (ids.includes(r.range.id)) { r.start = r.range.value; paint(r); } }));

  // Every setting in the controls by its id, to keep with a project. Give them back to put them as they were.
  const settings = () => [...document.querySelectorAll('aside input[id]:not([type=file]),aside select[id]')].filter(e => !e.closest('#project'));
  function controls(to) { if (!to) return Object.fromEntries(settings().map(e => [e.id, e.type === 'checkbox' ? e.checked : e.value])); for (const e of settings()) if (e.id in to) { if (e.type === 'checkbox') e.checked = !!to[e.id]; else e.value = to[e.id]; } rows.forEach(paint); }

  // On phones the page scrolls, not the panel. Brings the first control back under the pinned picture.
  const top = () => { const s = document.getElementById('stage'), a = document.querySelector('aside'); if (getComputedStyle(s).position === 'sticky' && a.getBoundingClientRect().top < s.getBoundingClientRect().bottom - 1) a.scrollIntoView(); };
  const touch = matchMedia('(pointer:coarse)');
  return { art, sprite, nav, base, controls, top, get touch() { return touch.matches; }, words: s => touch.matches ? s.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap') : s };
})();
