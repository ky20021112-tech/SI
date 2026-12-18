// ============================================================
// Shah Investments - data saving (online database or demo mode)
// ------------------------------------------------------------
// Online mode : Supabase (database + login + file storage).
// Demo mode   : browser storage on this computer (IndexedDB).
// The screens keep working with the lists C, D, F, A, T, LD, CB,
// RC, CR, AL. This file loads them and saves every change.
// ============================================================
const CFG = window.SI_CONFIG || {};
const ONLINE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
const BUCKET = 'documents';
const MAX_FILE_MB = 25;
let sb = null, me = null, META = { lastBackup: 0 }, urls = [], lastLoad = 0;

// ---- Unique ids (safe when several people add records at the same time)
let _lastId = 0;
function newId() { let v = Date.now() * 1000 + Math.floor(Math.random() * 1000); if (v <= _lastId) v = _lastId + 1; return (_lastId = v); }

// ---- Table layout: [screen field, database column, type, default]
// i = id, f = optional id, s = text, n = number, d = date, b = yes/no, j = list/details
const TB = [
  { name: 'clients', get: () => C, set: v => C = v, spec: [['id', 'id', 'i'], ['g', 'group_code', 's'], ['h', 'head_name', 's'], ['n', 'name', 's'], ['pan', 'pan', 's'], ['rm', 'rm', 's'], ['mo', 'mobile', 's'], ['em', 'email', 's'], ['rs', 'residence', 's'], ['pm', 'review_months', 'n'], ['dob', 'dob', 'd'], ['ad', 'addresses', 'j', []], ['rv', 'reviews', 'j', []], ['rk', 'risk_profile', 'j', null]] },
  { name: 'folders', get: () => [...F, ...FX], set: v => { F = v.filter(x => !x.del); FX = v.filter(x => x.del); }, spec: [['id', 'id', 'i'], ['c', 'client_id', 'i'], ['n', 'name', 's'], ['del', 'deleted_at', 'd'], ['delBy', 'deleted_by', 's']] },
  { name: 'si_folders', get: () => [...SF, ...SFX], set: v => { SF = v.filter(x => !x.del); SFX = v.filter(x => x.del); }, spec: [['id', 'id', 'i'], ['p', 'parent_id', 'f'], ['n', 'name', 's'], ['at', 'created_on', 'd'], ['del', 'deleted_at', 'd'], ['delBy', 'deleted_by', 's']] },
  { name: 'documents', get: () => [...D, ...DX], set: v => { D = v.filter(x => !x.del); DX = v.filter(x => x.del); }, spec: [['id', 'id', 'i'], ['c', 'client_id', 'f'], ['f', 'folder_id', 'f'], ['sf', 'si_folder_id', 'f'], ['t', 'doc_type', 's'], ['name', 'file_name', 's'], ['mime', 'mime_type', 's'], ['size', 'size_bytes', 'n'], ['date', 'doc_date', 'd'], ['path', 'storage_path', 's'], ['del', 'deleted_at', 'd'], ['delBy', 'deleted_by', 's']] },
  { name: 'leads', get: () => LD, set: v => LD = v, spec: [['id', 'id', 'i'], ['n', 'name', 's'], ['mo', 'mobile', 's'], ['em', 'email', 's'], ['src', 'source', 's'], ['int', 'interest', 's'], ['amt', 'expected_amount', 'n'], ['rm', 'rm', 's'], ['stage', 'stage', 's'], ['fu', 'follow_up', 'd'], ['note', 'note', 's'], ['created', 'created_on', 'd'], ['cid', 'client_id', 'f']] },
  { name: 'activities', get: () => A, set: v => A = v, spec: [['id', 'id', 'i'], ['k', 'kind', 's'], ['r', 'ref_id', 'i'], ['type', 'act_type', 's'], ['date', 'act_date', 'd'], ['note', 'note', 's']] },
  { name: 'tasks', get: () => T, set: v => T = v, spec: [['id', 'id', 'i'], ['k', 'kind', 's'], ['r', 'ref_id', 'i'], ['title', 'title', 's'], ['due', 'due_date', 'd'], ['done', 'done', 'b']] },
  { name: 'cob_entries', get: () => CB, set: v => CB = v, spec: [['id', 'id', 'i'], ['c', 'client_id', 'i'], ['sch', 'scheme', 's'], ['fo', 'folio', 's'], ['amt', 'amount', 'n'], ['arn', 'arn', 's'], ['dt', 'cob_date', 'd'], ['dn', 'done_date', 'd'], ['un', 'units', 'n']] },
  { name: 'txn_entries', get: () => TX, set: v => TX = v, spec: [['id', 'id', 'i'], ['c', 'client_id', 'i'], ['k', 'kind', 's'], ['ty', 'txn_type', 's'], ['sd', 'sub_date', 'd'], ['fo', 'folio', 's'], ['sch', 'scheme', 's'], ['tg', 'target_scheme', 's'], ['amt', 'amount', 'n'], ['un', 'units', 'n'], ['st', 'status', 's'], ['dn', 'done_date', 'd'], ['rm', 'remark', 's']] },
  { name: 'research_calls', get: () => RC, set: v => RC = v, spec: [['id', 'id', 'i'], ['m', 'month', 's'], ['cat', 'category', 's'], ['sch', 'scheme', 's'], ['call', 'call_type', 's'], ['rp', 'risk_profiles', 'j', []], ['why', 'reason', 's'], ['by', 'published_by', 's'], ['dt', 'published_on', 'd']] },
  { name: 'pins', get: () => PN, set: v => PN = v, spec: [['id', 'id', 'i'], ['kind', 'kind', 's'], ['ref', 'ref', 's'], ['label', 'label', 's']] }
];
const settingsNow = () => ({ criteria: CR, allocation: AL, last_backup: META.lastBackup });
function applySettings(s) { CR = s.criteria || defCR(); AL = s.allocation || defAL(); META.lastBackup = s.last_backup || 0; }

function toRow(o, spec) {
  const r = {};
  spec.forEach(([k, col, t, dv]) => {
    let v = o[k];
    if (t === 'f') v = v ? +v : null;
    else if (t === 'n') v = v === '' || v == null || isNaN(+v) ? null : +v;
    else if (t === 'd') v = v ? v : null;
    else if (t === 's') v = v == null ? '' : String(v);
    else if (t === 'b') v = !!v;
    else if (t === 'j') v = v === undefined ? (dv === undefined ? null : dv) : v;
    r[col] = v;
  });
  return r;
}
function fromRow(r, spec) {
  const o = {};
  spec.forEach(([k, col, t, dv]) => {
    let v = r[col];
    if (t === 'f') v = v ? +v : 0;
    else if (t === 'i') v = +v;
    else if (t === 'n' || t === 'd' || t === 's') v = v == null ? '' : v;
    else if (t === 'j') v = v == null ? (dv === undefined ? null : dv) : v;
    o[k] = v;
  });
  return o;
}

// ---- Browser storage (demo mode)
const IDB = {
  db: null,
  open() { return new Promise((res, rej) => { const r = indexedDB.open('ShahInvestmentsDMS', 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('files'); }; r.onsuccess = () => { this.db = r.result; res(); }; r.onerror = () => rej(r.error); }); },
  run(st, mode, fn) { return new Promise((res, rej) => { const t = this.db.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); },
  get(st, k) { return this.run(st, 'readonly', s => s.get(k)); },
  put(st, k, v) { return this.run(st, 'readwrite', s => s.put(v, k)); },
  del(st, k) { return this.run(st, 'readwrite', s => s.delete(k)); },
  clear(st) { return this.run(st, 'readwrite', s => s.clear()); }
};

// ---- Online helpers
async function must(q) { const { data, error } = await q; if (error) throw error; return data; }
async function inChunks(list, size, fn) { for (let i = 0; i < list.length; i += size) await fn(list.slice(i, i + size)); }
async function fetchAll(name) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await must(sb.from(name).select('*').order('id').range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const permErr = t => Object.assign(new Error('You do not have permission for this change (' + t + ').'), { code: '42501' });
const isPermErr = e => e && (e.code === '42501' || /row-level security|permission/i.test(e.message || ''));

// ---- Store: one set of functions for both modes
let snap = {}, snapSet = {}, syncing = false, again = false, saveT = null, ready = false, state = 'saved';
const Store = {
  async load() {
    if (!ONLINE) {
      const st = await IDB.get('kv', 'state');
      if (!st) return false;
      TB.forEach(t => t.set(st[t.name] || []));
      applySettings(st.settings || {});
      return true;
    }
    const mine = await must(sb.from('staff').select('*').eq('email', me.toLowerCase()));
    ME = mine[0] || null;
    if (!ME || !ME.active) throw Object.assign(new Error('Your account does not have access. Ask the administrator.'), { noAccess: true });
    const all = await Promise.all(TB.map(t => fetchAll(t.name)));
    snap = {};
    TB.forEach((t, i) => { snap[t.name] = {}; t.set(all[i].map(r => { const row = toRow(fromRow(r, t.spec), t.spec); snap[t.name][row.id] = JSON.stringify(row); return fromRow(r, t.spec); })); });
    const st = {}; (await must(sb.from('settings').select('*'))).forEach(r => st[r.key] = r.value);
    applySettings(st);
    snapSet = {}; Object.entries(settingsNow()).forEach(([k, v]) => { if (k in st) snapSet[k] = JSON.stringify(v); });
    lastLoad = Date.now();
    return C.length > 0;
  },
  async flush() {
    if (!ONLINE) {
      const st = { settings: settingsNow() };
      TB.forEach(t => st[t.name] = t.get());
      await IDB.put('kv', 'state', JSON.parse(JSON.stringify(st)));
      return;
    }
    do {
      again = false;
      const plan = TB.map(t => {
        const cur = {}, ch = [], old = snap[t.name] || {};
        t.get().forEach(o => { const r = toRow(o, t.spec), s = JSON.stringify(r); cur[r.id] = s; if (old[r.id] !== s) ch.push(r); });
        return { t, ch, cur, del: Object.keys(old).filter(id => !(id in cur)).map(Number) };
      });
      for (const p of [...plan].reverse()) if (p.del.length) await inChunks(p.del, 200, async ids => {
        const rows = await must(sb.from(p.t.name).delete().in('id', ids).select('id'));
        if (rows.length < ids.length) throw permErr(p.t.name);
      });
      for (const p of plan) {
        if (!p.ch.length) continue;
        const old = snap[p.t.name] || {}, ins = p.ch.filter(r => !(r.id in old)), upd = p.ch.filter(r => r.id in old);
        await inChunks(ins, 500, rows => must(sb.from(p.t.name).insert(rows)));
        await inChunks(upd, 8, rows => Promise.all(rows.map(async r => {
          const done = await must(sb.from(p.t.name).update(r).eq('id', r.id).select('id'));
          if (!done.length) throw permErr(p.t.name);
        })));
      }
      plan.forEach(p => snap[p.t.name] = p.cur);
      const sv = settingsNow();
      for (const [k, v] of Object.entries(sv)) {
        const s = JSON.stringify(v); if (snapSet[k] === s) continue;
        if (k in snapSet) { const done = await must(sb.from('settings').update({ value: v }).eq('key', k).select('key')); if (!done.length) throw permErr('settings'); }
        else await must(sb.from('settings').insert({ key: k, value: v }));
        snapSet[k] = s;
      }
    } while (again);
  },
  async putFile(doc, blob) {
    if (!ONLINE) return IDB.put('files', doc.id, blob);
    await must(sb.storage.from(BUCKET).upload(doc.path, blob, { contentType: doc.mime || 'application/octet-stream', upsert: true }));
  },
  async getFile(doc) {
    if (!ONLINE) return IDB.get('files', doc.id);
    const { data, error } = await sb.storage.from(BUCKET).download(doc.path);
    if (error) return null;
    return doc.mime && data.type !== doc.mime ? new Blob([data], { type: doc.mime }) : data;
  },
  async delFiles(docs) {
    if (!docs.length) return;
    if (!ONLINE) { for (const d of docs) await IDB.del('files', d.id); return; }
    await inChunks(docs.map(d => d.path).filter(Boolean), 100, p => must(sb.storage.from(BUCKET).remove(p)));
  },
  async eraseAll() {
    TB.forEach(t => t.set([]));
    applySettings({});
    sel = null;
    if (!ONLINE) { await IDB.clear('files'); await Store.flush(); return; }

    // remove everything on the server, including rows added by other users
    const all = await fetchAll('documents');
    await Store.delFiles(all.map(r => ({ path: r.storage_path })));
    for (const t of [...TB].reverse()) await must(sb.from(t.name).delete().not('id', 'is', null));
    await must(sb.from('settings').delete().not('key', 'is', null));
    snap = {}; snapSet = {};
    await Store.flush();
  }
};

// ---- Save every change (called after each action)
function save() { if (!ready) return; if (state !== 'error') setState('saving'); clearTimeout(saveT); saveT = setTimeout(runSave, 300); }
async function runSave() {
  if (syncing) { again = true; return; }
  syncing = true; setState('saving');
  try { await Store.flush(); setState('saved'); }
  catch (e) {
    console.error(e);
    const dataErr = ONLINE && e && /^2[23]/.test(e.code || '');
    if (ONLINE && (isPermErr(e) || dataErr)) {
      syncing = false;
      alert(e.code === '23505' && /pan/i.test(e.message + (e.details || '')) ? 'This change was not saved: a client with this PAN already exists (it may be in a list you cannot see). The screen will now reload the latest data.'
        : dataErr ? 'This change was not saved because some data is not valid (' + (e.message || e.code) + '). The screen will now reload the latest data.'
        : 'This change was not saved: you do not have permission for it. The screen will now reload the latest data.');
      try { await Store.load(); redraw(); setState('saved'); } catch (x) { setState('error', x); }
      return;
    }
    setState('error', e); clearTimeout(saveT); saveT = setTimeout(runSave, 5000);
  }
  finally { syncing = false; }
}
function setState(s, e) { state = s; hdr(); if (s === 'error') warn('Changes are NOT saved yet. ' + (ONLINE ? 'Check your internet. Retrying automatically...' : 'Browser storage error: ' + (e && e.message || e))); else if (s === 'saved') warn(''); }
window.addEventListener('beforeunload', e => { if (state !== 'saved') { e.preventDefault(); e.returnValue = ''; } });

// ---- Documents
const safeName = n => String(n).replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
async function addFile(meta, blob) {
  if (blob.size > MAX_FILE_MB * 1048576) throw new Error(`File is larger than ${MAX_FILE_MB} MB.`);
  const doc = { id: newId(), f: 0, ...meta, size: blob.size };
  doc.mime = doc.mime || blob.type || 'application/octet-stream';
  doc.path = doc.c ? `${doc.c}/${doc.id}_${safeName(doc.name)}` : `si/${doc.id}_${safeName(doc.name)}`;
  await Store.putFile(doc, blob);
  D.push(doc); save();
  return doc;
}
async function fileURL(id) { const d = D.find(x => x.id == id); if (!d) return null; const b = await Store.getFile(d); if (!b) return null; const u = URL.createObjectURL(b); urls.push(u); return u; }
async function dl(id) {
  const d = D.find(x => x.id == id); if (!d) return;
  const b = await Store.getFile(d); if (!b) return alert('File not found.');
  const u = URL.createObjectURL(b), a = document.createElement('a');
  a.href = u; a.download = d.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
function rmDocs(pred) {
  const gone = [...D, ...DX].filter(pred);
  D = D.filter(d => !pred(d)); DX = DX.filter(d => !pred(d));
  Store.delFiles(gone).catch(e => console.error('File delete failed', e));
  save();
}

// ---- Header, warnings, settings screen
function warn(t) { const w = $('warn'); w.textContent = t; w.style.display = t ? 'block' : 'none'; }
const ago = ms => { const d = Math.floor((Date.now() - ms) / 864e5); return d <= 0 ? 'today' : d == 1 ? 'yesterday' : d + ' days ago'; };
function hdr() {
  const st = state === 'saved' ? '✔ All changes saved' : state === 'saving' ? '⏳ Saving...' : '⚠ Not saved';
  const bk = META.lastBackup ? 'Last backup ' + ago(META.lastBackup) : 'No backup yet';
  const old = !META.lastBackup || Date.now() - META.lastBackup > 7 * 864e5;
  $('hb').innerHTML = `<span>${ONLINE ? '' : '<b style="background:#fff9c4;color:#1d2433;padding:2px 8px;border-radius:4px">DEMO MODE</b> '}${st}</span> · <a href="#" onclick="tab(7);return false" style="color:${old ? '#ffd2cc' : '#fff'}">${bk}</a>` + (me ? ` · ${esc(me)} <button class="s sm" onclick="signOut()">Sign out</button>` : '');
}
async function drawSet() {
  $('bkinfo').textContent = (META.lastBackup ? 'Last backup: ' + new Date(META.lastBackup).toLocaleString('en-IN') : 'No backup taken yet.') + ` · ${C.length} clients, ${D.length} documents.`;
  let t = ONLINE ? `Online mode. Data is saved in your Supabase database and can be opened from any computer after signing in.` : `Demo mode. Data is saved only in this browser on this computer. Clearing browser data will delete it.`;
  if (!ONLINE && navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); t += ` Space used: ${(e.usage / 1048576).toFixed(1)} MB.`; }
  $('stinfo').textContent = t;
}
const toDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
const fromDataURL = u => { const i = u.indexOf(','), mime = (u.slice(0, i).match(/data:([^;,]+)/) || [])[1] || '', bin = atob(u.slice(i + 1)), a = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); return new Blob([a], { type: mime }); };
async function backup() {
  toast('Preparing backup, please wait...');
  const files = {}, missing = [];
  for (const d of D) { const b = await Store.getFile(d); if (b) files[d.id] = await toDataURL(b); else missing.push(d.name); }
  META.lastBackup = Date.now();
  const st = { settings: settingsNow() }; TB.forEach(t => st[t.name] = t.get());
  const data = { app: 'ShahInvestmentsDMS', version: 2, created: new Date().toISOString(), state: st, files };
  const u = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), a = document.createElement('a');
  a.href = u; a.download = `Shah_Investments_Backup_${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
  save(); drawSet();
  toast('Backup downloaded' + (missing.length ? ` (${missing.length} file(s) could not be read)` : ''));
}
function restore(inp) {
  const f = inp.files[0]; inp.value = ''; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    let o; try { o = JSON.parse(r.result); } catch (e) { return alert('This is not a valid backup file.'); }
    if (o.app !== 'ShahInvestmentsDMS' || !o.state) return alert('This is not a Shah Investments backup file.');
    const n = (o.state.clients || []).length;
    openM(`<h3>Restore backup</h3><p>Backup date: <b>${esc(new Date(o.created).toLocaleString('en-IN'))}</b> (${n} clients, ${(o.state.documents || []).length} documents).</p><p class="od">This will REPLACE all current data (${C.length} clients, ${D.length} documents)${ONLINE ? ' for every user' : ''}. This cannot be undone.</p><label>Type RESTORE to confirm</label><input id="rsx" class="w" autocomplete="off" oninput="$('rsb').disabled=this.value!=='RESTORE'"><br><br><button class="p" id="rsb" disabled onclick="doRestore()">Restore</button> <button class="s" onclick="closeM()">Cancel</button>`);
    window._rs = o;
  };
  r.readAsText(f);
}
async function doRestore() {
  const o = window._rs; window._rs = null; closeM(); ready = false; toast('Restoring, please wait...');
  try {
    await Store.eraseAll();
    TB.forEach(t => t.set((o.state[t.name] || []).map(x => ({ ...x }))));
    applySettings(o.state.settings || {});
    META.lastBackup = Math.max(META.lastBackup || 0, Date.parse(o.created) || 0);
    // older demo backups had no storage path
    D.forEach(d => { d.path = d.path || `${d.c}/${d.id}_${safeName(d.name)}`; d.f = d.f || 0; });
    applyPerms();
    let bad = 0;
    for (const d of [...D]) { const u = o.files[d.id]; if (!u) { bad++; continue; } await Store.putFile(d, fromDataURL(u)); }
    await Store.flush();
    ready = true; tab(1); setState('saved');
    toast(`Backup restored: ${C.length} clients, ${D.length} documents` + (bad ? `, ${bad} file(s) missing` : ''));
  } catch (e) { console.error(e); ready = true; alert('Restore failed: ' + (e.message || e)); save(); }
}
function eraseAll() {
  openM(`<h3>Erase all data</h3><p class="od">This deletes ALL clients, documents, leads, tasks and research calls${ONLINE ? ' for every user' : ''}. This cannot be undone.</p><label>Type DELETE to confirm</label><input id="erx" class="w" autocomplete="off" oninput="$('erb').disabled=this.value!=='DELETE'"><br><br><button class="p" id="erb" disabled style="background:#b3261e;border-color:#b3261e" onclick="doErase()">Erase everything</button> <button class="s" onclick="closeM()">Cancel</button>`);
}
async function doErase() {
  if ($('erx').value !== 'DELETE') return; closeM(); ready = false;
  try { await Store.eraseAll(); } catch (e) { alert('Erase failed: ' + (e.message || e)); }
  ready = true; tab(7); setState('saved'); toast('All data erased');
}
async function loadSample() {
  if (C.length || D.length || LD.length) return alert('Sample data can only be loaded when the software is empty. Use "Erase all data" first.');
  try { await sample(); } catch (e) { return alert('Could not load sample data: ' + (e.message || e)); }
  save(); tab(1); toast('Sample data loaded');
}

// ---- Two tabs open at once can overwrite each other: warn
if (window.BroadcastChannel) {
  const bc = new BroadcastChannel('shah-investments-dms');
  bc.onmessage = e => { if (e.data === 'hello') bc.postMessage('here'); if (e.data === 'here') warn('This software is already open in another tab or window. Please close the other one so changes are not lost.'); };
  bc.postMessage('hello');
}

// ---- Login (online mode)
function loginScreen(msg) {
  $('app').style.display = 'none';
  let l = $('login');
  if (!l) { l = document.createElement('div'); l.id = 'login'; document.body.insertBefore(l, $('app')); }
  l.innerHTML = `<div class="card" style="max-width:380px;margin:60px auto"><h3>Sign in</h3><form onsubmit="doLogin(event)"><label>Email ID</label><input id="lgE" type="email" class="w" autocomplete="username" required><br><br><label>Password</label><input id="lgP" type="password" class="w" autocomplete="current-password" required><br><br><button class="p" id="lgB" style="width:100%">Sign in</button></form><p class="od" id="lgM">${esc(msg || '')}</p><p class="note">Forgot password? Ask the administrator to reset it.</p></div>`;
}
async function doLogin(e) {
  e.preventDefault(); $('lgB').disabled = true; $('lgM').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: $('lgE').value.trim(), password: $('lgP').value });
  if (error) { $('lgB').disabled = false; $('lgM').textContent = /invalid/i.test(error.message) ? 'Wrong email or password.' : error.message; return; }
  location.reload();
}
async function signOut() {
  if (state !== 'saved' && !confirm('Some changes are not saved yet. Sign out anyway?')) return;
  ready = false; await sb.auth.signOut(); location.reload();
}

// ---- Refresh with other users' changes when coming back to the window
async function refresh() {
  if (!ONLINE || !ready || syncing || state !== 'saved' || $('m').style.display === 'flex' || Date.now() - lastLoad < 60000) return;
  try {
    await Store.load();
    redraw();
  } catch (e) { console.error(e); }
}
window.addEventListener('focus', refresh);
function redraw() {
  applyPerms();
  if (sel && sel.c && !C.some(c => c.id == sel.c)) sel = null;
  if (sel && sel.f && !F.some(f => f.id == sel.f)) sel = { g: sel.g, c: sel.c };
  if (sel && sel.si && !SF.some(f => f.id == sel.si)) sel = { si: 0 };
  const n = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(i => $('s' + i).style.display !== 'none') || 0;
  tab(allowedTab(n) ? n : 0);
}

// ---- Start
async function init() {
  hdr();
  try {
    if (!ONLINE) {
      ME = { email: 'demo@local', full_name: 'Demo user', role: 'admin', active: true, perms: {} };
      await IDB.open();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      const had = await Store.load();
      if (!had) { ready = false; await sample(); }
    } else {
      if (!window.supabase) return warn('Could not load the online database library.');
      sb = supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
      const { data } = await sb.auth.getSession();
      if (!data.session) return loginScreen();
      me = data.session.user.email;
      const ok = await sb.rpc('is_staff');
      if (ok.error || ok.data !== true) {
        await sb.auth.signOut();
        return loginScreen(ok.error ? 'Could not check your access: ' + ok.error.message : 'Your account does not have access. Ask the administrator to add your email to the staff list.');
      }
      try { await Store.load(); }
      catch (e) {
        console.error(e);
        if (e.noAccess || /permission|row-level|JWT|401|403/i.test(e.message || '')) { await sb.auth.signOut(); return loginScreen('Your account does not have access. Ask the administrator.'); }
        return warn('Could not load data: ' + (e.message || e) + '. Check your internet and reload the page.');
      }
    }
  } catch (e) { console.error(e); return warn('Could not start: ' + (e.message || e)); }
  ready = true;
  if (!ONLINE) await Store.flush();
  setState('saved');
  applyPerms();
  if (isAdmin()) autoPurge();
  tab(0);
}
init();
