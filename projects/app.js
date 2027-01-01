{
  const $ = i => document.getElementById(i), { el } = Projects, name = f => TOOLS.find(t => t.folder === f)?.name || f;
  let urls = [], turn = 0; const say = t => { $('note').textContent = t; $('note').hidden = !t; };
  $('which').append(...TOOLS.map(t => el('option', { value: t.folder, textContent: t.name }))); $('which').value = new URL(location.href).searchParams.get('tool') || ''; if (!$('which').value) $('which').value = '';
  const stamp = () => { const d = new Date(), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  async function backup(button, ids, file) { button.disabled = true; say('Making the backup…'); try { Projects.download(await Projects.pack(ids), file); say('The backup is in your downloads. It is a normal zip with every picture and file in it.'); } catch (e) { console.error(e); say('The backup couldn’t be made. Try one project at a time.'); } button.disabled = false; }
  async function show() {
    const mine = ++turn; let list; try { list = await Projects.all(); } catch (e) { console.error(e); return say('This browser doesn’t let the page keep files, so projects can’t be saved here. Private windows often block it.'); }
    const only = $('which').value, seen = list.filter(p => !only || p.tool === only), cards = []; let total = 0; const made = [];
    for (const p of list) {
      const files = await Projects.files(p.id); total += files.reduce((s, f) => s + f.blob.size, p.state.length); if (!seen.includes(p)) continue; const n = files.filter(f => f.kind !== 'work').length, href = `../${p.tool}/index.html?project=${encodeURIComponent(p.id)}`;
      const pic = el('a', { className: 'pic', href, label: `Open ${p.name}` }); if (p.thumb) { const src = URL.createObjectURL(p.thumb); made.push(src); pic.append(el('img', { src, alt: '' })); } else pic.append(UI.sprite(p.tool));
      const title = el('input', { type: 'text', value: p.name, maxLength: 80, label: 'Project name' }); title.onchange = async () => { title.value = p.name = title.value.trim() || p.name; await Projects.rename(p.id, p.name); }; title.onkeydown = e => { if (e.key === 'Enter') title.blur(); };
      const copy = el('button', { icon: 'copy', textContent: 'Copy', label: `Make a copy of ${p.name}` }), save = el('button', { icon: 'save', textContent: 'Back up', label: `Back up ${p.name}` });
      copy.onclick = async () => { copy.disabled = true; try { await Projects.copy(p.id); show(); } catch (e) { console.error(e); copy.disabled = false; say('There is no room for a copy. Delete something first.'); } }; save.onclick = () => backup(save, [p.id], `${Projects.clean(p.name)}.zip`);
      cards.push(el('li', {}, pic, el('div', { className: 'body' }, el('div', { className: 'who' }, UI.sprite(p.tool), title, el('small', { textContent: `${Projects.when(p.updated)}, ${name(p.tool)}` })),
        el('div', { className: 'acts' }, el('a', { className: 'button main', href, icon: 'next', textContent: 'Open' }), el('button', { icon: 'frames', textContent: `Files (${n})`, label: `Files of ${p.name}`, onclick: () => Projects.sheet(p, show) }), copy, save, Projects.sure('Delete', `Delete ${p.name} and its files`, async () => { await Projects.remove(p.id); show(); })))));
    }
    if (mine !== turn) return made.forEach(URL.revokeObjectURL); urls.forEach(URL.revokeObjectURL); urls = made; $('grid').replaceChildren(...cards); $('none').hidden = !!cards.length; $('backup').disabled = !list.length;
    $('room').textContent = `${list.length ? `${list.length} ${list.length === 1 ? 'project' : 'projects'}, ${Projects.size(total)}. ` : ''}Kept in this browser, on this device only. Browsers can clear old files, so back up what matters.`;
  }
  $('which').onchange = show; $('backup').onclick = async () => backup($('backup'), (await Projects.all()).map(p => p.id), `tools-projects-${stamp()}.zip`);
  $('bring').onclick = () => $('file').click();
  async function bring(f) { if (!f) return; say('Opening the backup…'); try { const { added, had } = await Projects.unpack(f); say(added ? `Added ${added} ${added === 1 ? 'project' : 'projects'}.${had ? ` ${had} you already had.` : ''}` : had ? 'You already have everything in this backup.' : 'There are no projects in that file.'); $('which').value = ''; } catch (e) { console.error(e); say(e?.name === 'QuotaExceededError' ? 'This browser is out of room. Delete some projects first.' : 'That file couldn’t be read. Choose a zip made with Back up.'); } show(); }
  $('file').onchange = e => { bring(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); bring(e.dataTransfer.files[0]); });
  addEventListener('pageshow', e => { if (e.persisted) show(); }); show();
}
