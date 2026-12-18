// ============================================================
// Shah Investments - Document Management
// SI Docs explorer (unlimited folders), client folders,
// personal pins, Recycle Bin, multi-file drag & drop upload.
// ============================================================
let SF = [], SFX = [], DX = [], FX = [], PN = [], openSI = new Set([0]);
const BIN_DAYS = 30;

// ---- Small helpers
const live = x => !x.del;
const siF = id => SF.find(x => x.id == id);
const siKids = pid => SF.filter(x => (x.p || 0) == (pid || 0)).sort((a, b) => a.n.localeCompare(b.n));
const siDocs = fid => D.filter(d => !d.c && (d.sf || 0) == (fid || 0));
function siChain(id) { const out = []; let f = siF(id), guard = 0; while (f && guard++ < 100) { out.unshift(f); f = siF(f.p); } return out; }
const siPath = id => ['SI Docs', ...siChain(id).map(f => f.n)].join(' / ');
function siDesc(id) { const out = []; const walk = p => siKids(p).forEach(k => { out.push(k.id); walk(k.id); }); walk(id); return out; }
const docPath = d => d.c ? (cl(d) ? path(cl(d), d.f) : '-') : siPath(d.sf);
const fsize = b => !b ? '-' : b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
const nowISO = () => new Date().toISOString();
const myEmail = () => (window.ME && ME.email) || '';
const fileIcon = d => /^image\//.test(d.mime) ? '🖼' : /pdf/.test(d.mime) ? '📕' : /sheet|excel|csv/.test(d.mime + d.name) ? '📊' : /word|document/.test(d.mime) ? '📝' : '📄';

// ---- Folder tree
const grp = () => { const m = {}; C.forEach(c => (m[c.g] = m[c.g] || { h: c.h, cl: [] }).cl.push(c)); return m; };
function drawTree() {
  const m = grp(), fq = $('fs').value.trim().toLowerCase();
  const on = cond => cond ? 'on' : '';
  let h = '';
  if (can('docs', 'view')) {
    const siRow = (f, lvl) => {
      const kids = siKids(f ? f.id : 0), id = f ? f.id : 0, op = openSI.has(id);
      const name = f ? f.n : 'SI Docs', match = !fq || name.toLowerCase().includes(fq) || siDesc(id).some(x => siF(x).n.toLowerCase().includes(fq));
      if (!match && f) return '';
      let r = `<div class="${on(sel && sel.si === id)}" style="margin-left:${lvl * 16}px" onclick="pickSI(${id})" ondragover="event.preventDefault()" ondrop="dropOn(event,${id})"><span onclick="event.stopPropagation();togSI(${id})" style="display:inline-block;width:14px">${kids.length ? (op || fq ? '▾' : '▸') : ''}</span>${f ? '📁' : '🗄'} ${f ? esc(name) : '<b>SI Docs</b>'} <small>(${siDocs(id).length})</small></div>`;
      if (op || fq) kids.forEach(k => r += siRow(k, lvl + 1));
      return r;
    };
    h += siRow(null, 0);
  }
  h += `<div class="${on(!sel)}" onclick="pickF(null)" style="margin-top:6px">📁 All client documents <small>(${D.filter(d => d.c).length})</small></div>`;
  for (const g in m) {
    const gm = (g + ' ' + m[g].h).toLowerCase().includes(fq), cls = m[g].cl.filter(c => gm || (c.n + ' ' + c.pan).toLowerCase().includes(fq)); if (!gm && !cls.length) continue;
    h += `<div class="sub ${on(sel && sel.g == g && !sel.c)}" onclick="pickF('${g}')">📁 ${g} - ${esc(m[g].h)} <small>(${D.filter(d => cl(d) && cl(d).g == g).length})</small></div>`;
    cls.forEach(c => {
      h += `<div class="sub2 ${on(sel && sel.c == c.id && !sel.f)}" onclick="pickF('${g}',${c.id})">📂 ${esc(c.n)} <small>(${D.filter(d => d.c == c.id).length})</small></div>`;
      F.filter(f => f.c == c.id).forEach(f => h += `<div class="sub2 ${on(sel && sel.f == f.id)}" style="margin-left:58px" onclick="pickF('${g}',${c.id},${f.id})">📁 ${esc(f.n)} <small>(${D.filter(d => d.f == f.id).length})</small></div>`);
    });
  }
  const nb = DX.length + FX.length + SFX.length;
  h += `<div class="${on(sel && sel.bin)}" onclick="pickBin()" style="margin-top:6px">🗑 Recycle Bin <small>(${nb})</small></div>`;
  $('tr').innerHTML = h;
}
function togSI(id) { openSI.has(id) ? openSI.delete(id) : openSI.add(id); drawTree(); }
function pickF(g, c, f) { sel = g ? { g, c, f } : null; pick.clear(); drawDocs(); }
function pickSI(id) { sel = { si: id || 0 }; openSI.add(id || 0); siChain(id).forEach(f => openSI.add(f.id)); pick.clear(); drawDocs(); }
function pickBin() { sel = { bin: 1 }; pick.clear(); drawDocs(); }

// ---- Pins (each person has their own)
function pinInfo(p) {
  if (p.kind == 'si') { const id = +p.ref; if (id && !siF(id)) return null; return { label: id ? siF(id).n : 'SI Docs', go: `pickSI(${id})`, title: siPath(id) }; }
  if (p.kind == 'g') { const g = grp()[p.ref]; if (!g) return null; return { label: p.ref + ' - ' + g.h, go: `pickF('${p.ref}')`, title: 'Group ' + p.ref }; }
  if (p.kind == 'c') { const c = C.find(x => x.id == +p.ref); if (!c) return null; return { label: c.n, go: `pickF('${c.g}',${c.id})`, title: path(c) }; }
  if (p.kind == 'f') { const f = F.find(x => x.id == +p.ref), c = f && C.find(x => x.id == f.c); if (!c) return null; return { label: c.n + ' / ' + f.n, go: `pickF('${c.g}',${c.id},${f.id})`, title: path(c, f.id) }; }
  return null;
}
function drawPins() {
  const items = PN.map(p => ({ p, i: pinInfo(p) })).filter(x => x.i);
  const h = items.length ? '📌 ' + items.map(({ p, i }) => `<span class="chip pin" title="${esc(i.title)}"><a href="#" onclick="tab(2);${i.go};return false">📁 ${esc(i.label)}</a> <a href="#" title="Unpin" onclick="unpin(${p.id});return false">✕</a></span>`).join('') : '<span class="note">📌 Pinned folders appear here. Open a folder and click "📌 Pin".</span>';
  document.querySelectorAll('.pinbar').forEach(e => e.innerHTML = h);
}
function curPin() {
  if (!sel || sel.bin) return null;
  if (sel.si !== undefined) return { kind: 'si', ref: String(sel.si) };
  if (sel.f) return { kind: 'f', ref: String(sel.f) };
  if (sel.c) return { kind: 'c', ref: String(sel.c) };
  return { kind: 'g', ref: String(sel.g) };
}
const findPin = k => k && PN.find(p => p.kind == k.kind && p.ref == k.ref);
function togglePin() {
  const k = curPin(); if (!k) return;
  const p = findPin(k);
  if (p) PN = PN.filter(x => x !== p); else PN.push({ id: newId(), ...k, label: (pinInfo(k) || {}).label || '' });
  drawDocs(); toast(p ? 'Unpinned' : 'Pinned to the top bar');
}
function unpin(id) { PN = PN.filter(p => p.id != id); drawPins(); if ($('s2').style.display != 'none') drawDocs(); save(); }

// ---- Main document area
function drawDocs() {
  save(); drawTree(); drawPins();
  const k = curPin(), pinned = !!findPin(k);
  $('pinb').style.display = k ? '' : 'none';
  $('pinb').textContent = pinned ? '📌 Unpin' : '📌 Pin';
  $('vclient').style.display = sel && (sel.si !== undefined || sel.bin) ? 'none' : '';
  $('vsi').style.display = sel && sel.si !== undefined ? '' : 'none';
  $('vbin').style.display = sel && sel.bin ? '' : 'none';
  if (sel && sel.si !== undefined) return drawSI();
  if (sel && sel.bin) return drawBin();
  const q = $('q').value.trim().toLowerCase(), ft = $('ft').value, so = $('so').value;
  const terms = $('bt').value.split(/[\n,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  const hay = d => { const c = cl(d) || {}; return [d.name, d.t, c.n, c.pan, c.g, c.h, c.rm, c.mo, c.em, d.f ? (F.find(x => x.id == d.f) || {}).n : '', d.c ? '' : siPath(d.sf)].join(' ').toLowerCase(); };
  let L = D.filter(d => {
    const c = cl(d);
    if (!sel && !d.c && !q && !terms.length) return false; // SI Docs show in "All" only when searching
    if (sel && (!c || c.g != sel.g || (sel.c && c.id != sel.c) || (sel.f && d.f != sel.f))) return false;
    if (ft && d.t != ft) return false;
    const h = hay(d); if (q && !q.split(/\s+/).every(w => h.includes(w))) return false;
    if (terms.length && !terms.some(t => h.includes(t))) return false; return true;
  });
  const cn = d => (cl(d) || { n: '' }).n;
  L.sort((a, b) => so == 'n' ? a.name.localeCompare(b.name) : so == 'c' ? cn(a).localeCompare(cn(b)) : String(b.date).localeCompare(String(a.date)) || b.id - a.id);
  $('bn').innerHTML = terms.length ? `${terms.length} terms searched. Not found: ${terms.filter(t => !D.some(d => hay(d).includes(t))).map(esc).join(', ') || 'none'}` : '';
  $('ttl').textContent = !sel ? 'All client documents' : sel.f ? (F.find(x => x.id == sel.f) || {}).n : sel.c ? C.find(x => x.id == sel.c).n : sel.g + ' - ' + grp()[sel.g].h;
  $('up').style.display = sel && sel.c ? '' : 'none'; $('nf').style.display = sel && sel.c && !sel.f ? '' : 'none'; $('df').style.display = sel && sel.f ? '' : 'none';
  $('dzc').style.display = sel && sel.c ? '' : 'none';
  $('cnt').textContent = `${L.length} file(s), ${pick.size} selected`; window._L = L;
  $('dt').innerHTML = L.map(d => `<tr><td><input type="checkbox" style="width:auto" ${pick.has('d' + d.id) ? 'checked' : ''} onchange="tg('d${d.id}')"></td><td>${fileIcon(d)} ${esc(d.name)}</td><td>${esc(d.t)}</td><td>${esc(cn(d) || '-')}</td><td>${esc(docPath(d))}</td><td>${fd(d.date)}</td><td style="white-space:nowrap"><button class="e" title="View" onclick="show([D.find(x=>x.id==${d.id})])">👁</button><button class="e" title="Download" onclick="dl(${d.id})">⬇</button><button class="e" title="Rename" data-p="docs.edit" onclick="renameDoc(${d.id})">✏</button></td></tr>`).join('') || '<tr><td colspan="7" class="note">No documents found.</td></tr>';
}
function tg(k) { pick.has(k) ? pick.delete(k) : pick.add(k); const n = $('cnt'); if (n) n.textContent = n.textContent.replace(/\d+ selected/, pick.size + ' selected'); const s = $('sicnt'); if (s) s.textContent = pick.size + ' selected'; }
function selAll() {
  const keys = sel && sel.si !== undefined ? [...siKids(sel.si).map(f => 'f' + f.id), ...siDocs(sel.si).map(d => 'd' + d.id)] : sel && sel.bin ? binItems().map(x => x.key) : window._L.map(d => 'd' + d.id);
  const all = keys.every(k => pick.has(k)); keys.forEach(k => all ? pick.delete(k) : pick.add(k)); drawDocs();
}
const pickedDocs = () => [...pick].filter(k => k[0] == 'd').map(k => D.find(d => d.id == +k.slice(1))).filter(Boolean);
const pickedSF = () => [...pick].filter(k => k[0] == 'f').map(k => siF(+k.slice(1))).filter(Boolean);
function bulkDl() { const L = pickedDocs(); if (!L.length) return alert('Select files first.'); L.forEach((d, i) => setTimeout(() => dl(d.id), i * 400)); }
function expD() {
  if (need()) return;
  const L = sel && sel.si !== undefined ? siDocs(sel.si) : window._L;
  const ws = XLSX.utils.aoa_to_sheet([['File', 'Type', 'Client', 'PAN', 'Folder', 'Date', 'Size'], ...L.map(d => { const c = cl(d) || {}; return [d.name, d.t, c.n || '', c.pan || '', docPath(d), fd(d.date), fsize(d.size)]; })]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Documents'); XLSX.writeFile(wb, 'Documents_List.xlsx');
}

// ---- SI Docs explorer
function drawSI() {
  const id = sel.si, q = $('q').value.trim().toLowerCase(), m = x => !q || x.toLowerCase().includes(q);
  if (id && !siF(id)) { sel = { si: 0 }; return drawDocs(); }
  $('sicrumb').innerHTML = [{ id: 0, n: 'SI Docs' }, ...siChain(id)].map((f, i, a) => i < a.length - 1 ? `<a href="#" onclick="pickSI(${f.id});return false">${esc(f.n)}</a>` : `<b>${esc(f.n)}</b>`).join(' <span class="note">›</span> ');
  const fs = siKids(id).filter(f => m(f.n)), ds = siDocs(id).filter(d => m(d.name)).sort((a, b) => a.name.localeCompare(b.name));
  $('sicnt').textContent = pick.size + ' selected';
  $('sit').innerHTML = fs.map(f => `<tr class="fold" ondblclick="pickSI(${f.id})" ondragover="event.preventDefault()" ondrop="dropOn(event,${f.id})"><td><input type="checkbox" style="width:auto" ${pick.has('f' + f.id) ? 'checked' : ''} onchange="tg('f${f.id}')"></td><td><a href="#" onclick="pickSI(${f.id});return false">📁 ${esc(f.n)}</a></td><td>Folder</td><td>${siKids(f.id).length + siDocs(f.id).length} item(s)</td><td>${fd(String(f.at || '').slice(0, 10))}</td><td></td></tr>`).join('')
    + ds.map(d => `<tr><td><input type="checkbox" style="width:auto" ${pick.has('d' + d.id) ? 'checked' : ''} onchange="tg('d${d.id}')"></td><td><a href="#" onclick="show([D.find(x=>x.id==${d.id})]);return false">${fileIcon(d)} ${esc(d.name)}</a></td><td>${esc((d.name.split('.').pop() || '').toUpperCase())} file</td><td>${fsize(d.size)}</td><td>${fd(d.date)}</td><td style="white-space:nowrap"><button class="e" title="Download" onclick="dl(${d.id})">⬇</button></td></tr>`).join('')
    || `<tr><td colspan="6" class="note">This folder is empty. Create a folder or drop files here.</td></tr>`;
}
function siNewFolder() {
  const n = (prompt('New folder name') || '').trim(); if (!n) return;
  if (/[\\/]/.test(n)) return alert('Folder name cannot contain / or \\');
  if (siKids(sel.si).some(f => f.n.toLowerCase() == n.toLowerCase())) return alert('A folder with this name already exists here.');
  SF.push({ id: newId(), p: sel.si || 0, n, at: today() }); openSI.add(sel.si); drawDocs(); toast('Folder created');
}
function siRename() {
  const fs = pickedSF(), ds = pickedDocs();
  if (fs.length + ds.length != 1) return alert('Select one folder or file to rename.');
  if (fs.length) {
    const f = fs[0], n = (prompt('New folder name', f.n) || '').trim(); if (!n || n == f.n) return;
    if (siKids(f.p).some(x => x !== f && x.n.toLowerCase() == n.toLowerCase())) return alert('A folder with this name already exists here.');
    f.n = n; pick.clear(); drawDocs(); toast('Folder renamed');
  } else renameDoc(ds[0].id);
}
function renameDoc(id) {
  const d = D.find(x => x.id == id), ext = d.name.includes('.') ? '.' + d.name.split('.').pop() : '';
  let n = (prompt('New file name', d.name) || '').trim(); if (!n || n == d.name) return;
  if (ext && !n.toLowerCase().endsWith(ext.toLowerCase())) n += ext;
  d.name = n; pick.clear(); drawDocs(); if ($('s1').style.display != 'none') drawClients(); toast('File renamed');
}
function siMove() {
  const fs = pickedSF(), ds = pickedDocs(); if (!fs.length && !ds.length) return alert('Select folders or files to move.');
  const bad = new Set(fs.flatMap(f => [f.id, ...siDesc(f.id)]));
  const opt = (pid, lvl) => siKids(pid).filter(f => !bad.has(f.id)).map(f => `<option value="${f.id}">${'&nbsp;&nbsp;&nbsp;'.repeat(lvl)}📁 ${esc(f.n)}</option>` + opt(f.id, lvl + 1)).join('');
  openM(`<h3>Move ${fs.length + ds.length} item(s)</h3><label>Move to folder</label><select id="mvto" size="10" style="height:auto;background:#fff"><option value="0" selected>🗄 SI Docs</option>${opt(0, 1)}</select><br><br><button class="p" onclick="siMoveGo()">Move here</button> <button class="s" onclick="closeM()">Cancel</button>`);
}
function siMoveGo() {
  const to = +$('mvto').value, fs = pickedSF(), ds = pickedDocs();
  for (const f of fs) if (siKids(to).some(x => x !== f && x.n.toLowerCase() == f.n.toLowerCase())) return alert(`A folder named "${f.n}" already exists there.`);
  fs.forEach(f => f.p = to); ds.forEach(d => d.sf = to); pick.clear(); closeM(); pickSI(to); toast('Moved');
}

// ---- Upload (many files, drag & drop)
function docModal(cid, fid) {
  if (!cid) return; const c = C.find(x => x.id == cid);
  openM(`<h3>Add documents - ${esc(c.n)}</h3><div class="g"><div><label>Document type</label><select id="dtp"><option>PAN</option><option>Aadhaar</option><option>Other</option></select></div><div><label>Save in</label><select id="dfo"><option value="0">Client folder</option>${F.filter(f => f.c == cid).map(f => `<option value="${f.id}" ${f.id == fid ? 'selected' : ''}>${esc(f.n)}</option>`).join('')}</select></div></div><br><label>Files (you can choose many)</label><input type="file" id="dfl" multiple><p class="note">Folder: ${esc(path(c))}. Max ${MAX_FILE_MB} MB per file.</p><button class="p" onclick="saveDoc(${cid})">Save</button> <button class="s" onclick="closeM()">Cancel</button>`);
}
function saveDoc(cid) { const fl = [...$('dfl').files]; if (!fl.length) return alert('Choose files first.'); const t = $('dtp').value, fo = +$('dfo').value; closeM(); uploadMany(fl, f => ({ c: cid, f: fo, t, name: f.name, mime: f.type, date: today() })); }
function siUpload() { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => uploadMany([...i.files], siMeta(sel.si)); i.click(); }
const siMeta = fid => f => ({ c: 0, f: 0, sf: fid || 0, t: 'SI Doc', name: f.name, mime: f.type, date: today() });
async function uploadMany(files, meta) {
  let ok = 0; const bad = [];
  for (let i = 0; i < files.length; i++) {
    toast(`Uploading ${i + 1} of ${files.length}: ${files[i].name}`);
    try { await addFile(meta(files[i]), files[i]); ok++; } catch (e) { bad.push(files[i].name + ' (' + (e.message || e) + ')'); }
  }
  if ($('s2').style.display != 'none') drawDocs(); if ($('s1').style.display != 'none') drawClients();
  toast(`${ok} file(s) uploaded`); if (bad.length) alert('Not uploaded:\n' + bad.join('\n'));
}
function dropOn(e, siId) {
  e.preventDefault(); e.stopPropagation(); document.querySelectorAll('.dz').forEach(z => z.classList.remove('over'));
  const files = [...(e.dataTransfer.files || [])]; if (!files.length) return;
  if (!can('docs', 'add')) return alert('You do not have permission to upload.');
  if (siId !== undefined && siId !== null) return uploadMany(files, siMeta(siId));
  if (sel && sel.si !== undefined) return uploadMany(files, siMeta(sel.si));
  if (sel && sel.c) return uploadMany(files, f => ({ c: sel.c, f: sel.f || 0, t: 'Other', name: f.name, mime: f.type, date: today() }));
  alert('Open a client folder or an SI Docs folder first, then drop files.');
}

// ---- Client sub-folders
function newFolder() {
  const n = (prompt('New folder name (inside this client folder)') || '').trim(); if (!n) return;
  if (F.some(f => f.c == sel.c && f.n.toLowerCase() == n.toLowerCase())) return alert('This folder already exists.');
  F.push({ id: newId(), c: sel.c, n }); drawDocs(); toast('Folder created');
}

// ---- Recycle Bin (soft delete, kept 30 days)
function softDelete(docs, cfolders, sfolders) {
  const st = nowISO(), by = myEmail();
  const ds = new Set(docs.map(d => d.id));
  cfolders.forEach(f => D.filter(d => d.f == f.id).forEach(d => ds.add(d.id)));
  const sfs = new Set(); sfolders.forEach(f => [f.id, ...siDesc(f.id)].forEach(x => sfs.add(x)));
  D.filter(d => !d.c && sfs.has(d.sf)).forEach(d => ds.add(d.id));
  const mark = x => { x.del = st; x.delBy = by; };
  D.filter(d => ds.has(d.id)).forEach(mark); F.filter(f => cfolders.includes(f)).forEach(mark); SF.filter(f => sfs.has(f.id)).forEach(mark);
  DX.push(...D.filter(d => d.del)); D = D.filter(live);
  FX.push(...F.filter(f => f.del)); F = F.filter(live);
  SFX.push(...SF.filter(f => f.del)); SF = SF.filter(live);
  return ds.size + sfs.size + cfolders.length;
}
function bulkDel() {
  const ds = pickedDocs(), fs = pickedSF(); if (!ds.length && !fs.length) return alert('Select files or folders first.');
  if (!confirm(`Move ${ds.length + fs.length} item(s) to the Recycle Bin? You can restore them for ${BIN_DAYS} days.`)) return;
  softDelete(ds, [], fs); pick.clear(); drawClients(); drawDocs(); toast('Moved to Recycle Bin');
}
function delFolder() {
  const f = F.find(x => x.id == sel.f), n = D.filter(d => d.f == f.id).length;
  if (!confirm(`Move folder "${f.n}"${n ? ` and its ${n} file(s)` : ''} to the Recycle Bin?`)) return;
  softDelete([], [f], []); sel = { g: sel.g, c: sel.c }; drawClients(); drawDocs(); toast('Moved to Recycle Bin');
}
function binItems() {
  const delSF = new Set(SFX.map(f => f.id)), delF = new Set(FX.map(f => f.id));
  const items = [];
  SFX.filter(f => !(f.p && delSF.has(f.p) && (SFX.find(x => x.id == f.p) || {}).del == f.del)).forEach(f => items.push({ key: 'F' + f.id, kind: 'sf', o: f, name: f.n, icon: '📁', from: f.p && siF(f.p) ? siPath(f.p) : 'SI Docs' }));
  FX.forEach(f => { const c = C.find(x => x.id == f.c); items.push({ key: 'C' + f.id, kind: 'f', o: f, name: f.n, icon: '📁', from: c ? path(c) : '-' }); });
  DX.filter(d => !(d.c ? d.f && delF.has(d.f) && (FX.find(x => x.id == d.f) || {}).del == d.del : d.sf && delSF.has(d.sf) && (SFX.find(x => x.id == d.sf) || {}).del == d.del))
    .forEach(d => { const c = cl(d); items.push({ key: 'D' + d.id, kind: 'd', o: d, name: d.name, icon: fileIcon(d), from: d.c ? (c ? path(c) : '-') : 'SI Docs' + (d.sf && siF(d.sf) ? ' / ' + siChain(d.sf).map(x => x.n).join(' / ') : '') }); });
  return items.sort((a, b) => String(b.o.del).localeCompare(String(a.o.del)));
}
const daysLeft = st => Math.max(0, BIN_DAYS - Math.floor((Date.now() - Date.parse(st)) / 864e5));
function drawBin() {
  const L = binItems();
  $('bcnt').textContent = `${L.length} item(s) · items are deleted forever after ${BIN_DAYS} days`;
  $('bint').innerHTML = L.map(x => `<tr><td><input type="checkbox" style="width:auto" ${pick.has(x.key) ? 'checked' : ''} onchange="tg('${x.key}')"></td><td>${x.icon} ${esc(x.name)}</td><td>${x.kind == 'd' ? 'File' : 'Folder'}</td><td>${esc(x.from)}</td><td>${esc(new Date(x.o.del).toLocaleString('en-IN'))}</td><td>${esc(x.o.delBy || '-')}</td><td>${daysLeft(x.o.del)}</td></tr>`).join('') || '<tr><td colspan="7" class="note">Recycle Bin is empty.</td></tr>';
}
function binPicked() { const keys = new Set(pick); return binItems().filter(x => keys.has(x.key)); }
function binRestore() {
  const L = binPicked(); if (!L.length) return alert('Select items to restore.');
  L.forEach(x => {
    const st = x.o.del;
    if (x.kind == 'd') { x.o.del = ''; x.o.delBy = ''; if (x.o.c && x.o.f && !F.some(f => f.id == x.o.f)) x.o.f = 0; if (!x.o.c && x.o.sf && !siF(x.o.sf) && !SFX.some(f => f.id == x.o.sf)) x.o.sf = 0; }
    if (x.kind == 'f') { x.o.del = ''; x.o.delBy = ''; DX.filter(d => d.f == x.o.id && d.del == st).forEach(d => { d.del = ''; d.delBy = ''; }); }
    if (x.kind == 'sf') {
      const ids = new Set([x.o.id]); let grew = true;
      while (grew) { grew = false; SFX.forEach(f => { if (!ids.has(f.id) && ids.has(f.p) && f.del == st) { ids.add(f.id); grew = true; } }); }
      SFX.filter(f => ids.has(f.id)).forEach(f => { f.del = ''; f.delBy = ''; });
      DX.filter(d => !d.c && ids.has(d.sf) && d.del == st).forEach(d => { d.del = ''; d.delBy = ''; });
      if (x.o.p && !siF(x.o.p) && !SFX.some(f => f.id == x.o.p && !f.del)) x.o.p = 0;
    }
  });
  D.push(...DX.filter(live)); DX = DX.filter(d => d.del);
  F.push(...FX.filter(live)); FX = FX.filter(f => f.del);
  SF.push(...SFX.filter(live)); SFX = SFX.filter(f => f.del);
  // a restored file whose folder is still in the bin goes to the top folder
  D.forEach(d => { if (!d.c && d.sf && !siF(d.sf)) d.sf = 0; if (d.c && d.f && !F.some(f => f.id == d.f)) d.f = 0; });
  pick.clear(); drawClients(); drawDocs(); toast(`${L.length} item(s) restored`);
}
function purge(items) {
  // items: list of bin entries; removes them and everything inside them forever
  const sfIds = new Set(), fIds = new Set(), dIds = new Set();
  items.forEach(x => {
    if (x.kind == 'd') dIds.add(x.o.id);
    if (x.kind == 'f') { fIds.add(x.o.id); DX.filter(d => d.f == x.o.id).forEach(d => dIds.add(d.id)); }
    if (x.kind == 'sf') { const ids = new Set([x.o.id]); let grew = true; while (grew) { grew = false; SFX.forEach(f => { if (!ids.has(f.id) && ids.has(f.p)) { ids.add(f.id); grew = true; } }); } ids.forEach(i => sfIds.add(i)); DX.filter(d => !d.c && ids.has(d.sf)).forEach(d => dIds.add(d.id)); }
  });
  const gone = DX.filter(d => dIds.has(d.id));
  DX = DX.filter(d => !dIds.has(d.id)); FX = FX.filter(f => !fIds.has(f.id)); SFX = SFX.filter(f => !sfIds.has(f.id));
  Store.delFiles(gone).catch(e => console.error(e));
  save(); return gone.length;
}
function binDelete() {
  const L = binPicked(); if (!L.length) return alert('Select items to delete forever.');
  if (!confirm(`Delete ${L.length} item(s) forever? This cannot be undone.`)) return;
  purge(L); pick.clear(); drawDocs(); toast('Deleted forever');
}
function binEmpty() {
  const L = binItems(); if (!L.length) return alert('Recycle Bin is already empty.');
  if (!confirm(`Delete all ${L.length} item(s) in the Recycle Bin forever? This cannot be undone.`)) return;
  purge(L); pick.clear(); drawDocs(); toast('Recycle Bin emptied');
}
function autoPurge() {
  if (!can('docs', 'delete')) return;
  const old = binItems().filter(x => daysLeft(x.o.del) <= 0);
  if (old.length) purge(old);
}
