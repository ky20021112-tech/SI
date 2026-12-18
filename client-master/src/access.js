// ============================================================
// Shah Investments - Admin dashboard, employees, permissions,
// home dashboard and activity log.
// ============================================================
const MODS = [['clients', 'Client Master'], ['docs', 'Document Management'], ['risk', 'Risk Profile & Review'], ['crm', 'Clients Management'], ['research', 'Research & Advisory'], ['cob', 'Physical Entries (COB, Financial, Non-Financial)'], ['backup', 'Backup']];
const ACTS = [['view', 'View'], ['add', 'Add'], ['edit', 'Edit'], ['delete', 'Delete']];
const TABMOD = { 1: 'clients', 2: 'docs', 3: 'risk', 4: 'crm', 5: 'research', 6: 'cob', 7: 'backup' };
const TNAME = { clients: 'Client', folders: 'Client folder', documents: 'Document', leads: 'Lead', activities: 'Call / meeting', tasks: 'Task', cob_entries: 'Change of broker', txn_entries: 'Physical entry', research_calls: 'Research call', settings: 'Setting', si_folders: 'SI Docs folder', pins: 'Pin', staff: 'Employee' };
let ME = null, STAFF = [], atab = 1;

const isAdmin = () => !!ME && ME.role === 'admin' && ME.active !== false;
function can(m, a) { if (!ME || ME.active === false) return false; if (ME.role === 'admin') return true; return !!(ME.perms && ME.perms[m] && ME.perms[m][a]); }

// Hide buttons and menu items the person may not use
function applyPerms() {
  const rules = [];
  MODS.forEach(([m]) => ACTS.forEach(([a]) => { if (!can(m, a)) rules.push(`[data-p="${m}.${a}"]`); }));
  if (!isAdmin()) rules.push('[data-p="admin"]');
  let st = $('permcss'); if (!st) { st = document.createElement('style'); st.id = 'permcss'; document.head.appendChild(st); }
  st.textContent = rules.length ? rules.join(',') + '{display:none!important}' : '';
  Object.entries(TABMOD).forEach(([n, m]) => $('t' + n).style.display = can(m, 'view') ? '' : 'none');
  $('t8').style.display = isAdmin() ? '' : 'none';
}
function allowedTab(n) { return n == 0 || (n == 8 ? isAdmin() : can(TABMOD[n], 'view')); }

// ---- Home dashboard (everyone sees only what they are allowed)
function drawHome() {
  save();
  const td = today(), card = (label, val, go, warn) => `<div onclick="${go}" ${warn ? 'style="border-left-color:#b3261e"' : ''}>${label}<b ${warn ? 'class="od"' : ''}>${val}</b></div>`;
  let h = '';
  if (can('clients', 'view')) h += card('Clients', C.length, 'tab(1)') + card('Families / groups', new Set(C.map(c => c.g)).size, 'tab(1)');
  if (can('risk', 'view')) { const r = C.filter(c => rvSt(c)[1] == 'bad').length, k = C.filter(c => rkSt(c)[1] == 'bad').length; h += card('Review due', r, "tab(3);$('rf').value='r';drawRev()", r) + card('Risk profile pending', k, "tab(3);$('rf').value='k';drawRev()", k); }
  if (can('crm', 'view')) {
    const od = T.filter(t => !t.done && t.due < td).length, tt = T.filter(t => !t.done && t.due == td).length, ol = LD.filter(l => !['Won', 'Lost'].includes(l.stage)).length, bd = C.filter(c => c.dob && c.dob.slice(5) == td.slice(5)).length;
    h += card('Overdue tasks', od, "tab(4);cmView(1);$('cf').value='t';drawCM()", od) + card('Tasks due today', tt, 'tab(4);cmView(1)') + card('Open leads', ol, 'tab(4);cmView(2)') + card('Birthdays today 🎂', bd, "tab(4);cmView(1);$('cf').value='b';drawCM()");
  }
  if (can('cob', 'view')) { const m = td.slice(0, 7), L = CB.filter(b => b.dt.startsWith(m)); h += card('Change of broker (this month)', inr(L.reduce((s, b) => s + (+b.amt || 0), 0)), 'tab(6)');  h += card('Physical entries pending', TX.filter(x => x.st == 'Pending' && C.some(c => c.id == x.c)).length + CB.filter(b => !b.dn).length, 'tab(6)'); }
  $('hk').innerHTML = h || '<p class="note">No screens are switched on for you yet. Ask the administrator.</p>';
  $('hname').textContent = ME ? (ME.full_name || ME.email) : '';
  $('hrole').textContent = isAdmin() ? 'Administrator' : 'Employee';
  // my tasks
  if (can('crm', 'view')) {
    const R = T.filter(t => !t.done && t.due <= td && who(t.k, t.r)).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 15);
    $('htasks').innerHTML = '<h3>Tasks due</h3>' + (R.map(t => `<div class="note" style="padding:3px 0"><span class="${t.due < td ? 'od' : ''}">${fd(t.due)}</span> · <b>${esc(t.title)}</b> · ${esc(who(t.k, t.r).n)}</div>`).join('') || '<p class="note">Nothing due. 👍</p>');
    $('htasks').style.display = '';
  } else $('htasks').style.display = 'none';
}

// ---- Admin dashboard
function drawAdmin() {
  save();
  $('atabs').innerHTML = [['Employees', 1], ['Activity Log', 2]].map(([t, i]) => `<button class="${atab == i ? 'p' : 's'}" onclick="atab=${i};drawAdmin()">${t}</button>`).join('');
  if (!ONLINE) { $('aa').innerHTML = '<div class="card"><p class="note">Employees and Activity Log work in online mode only.</p></div>'; return; }
  atab == 1 ? drawStaff() : drawLog();
}
async function loadStaff() { STAFF = await must(sb.from('staff').select('*').order('added_on')); }
const scopeText = s => s.role == 'admin' ? 'All (admin)' : s.client_scope == 'rm' ? 'RM-wise: ' + (s.scope_rms || []).join(', ') : s.client_scope == 'clients' ? `Client-wise: ${(s.scope_clients || []).length} client(s)` : 'All clients';
const permText = s => s.role == 'admin' ? 'Everything' : MODS.filter(([m]) => s.perms && s.perms[m] && s.perms[m].view).map(([m, n]) => n + ' (' + ACTS.filter(([a]) => s.perms[m][a]).map(([, t]) => t[0]).join('') + ')').join(', ') || 'Nothing yet';
async function drawStaff() {
  $('aa').innerHTML = '<div class="card"><p class="note">Loading employees...</p></div>';
  try { await loadStaff(); } catch (e) { $('aa').innerHTML = `<div class="card od">Could not load employees: ${esc(e.message || e)}</div>`; return; }
  $('aa').innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0">Employees (${STAFF.length})</h3><button class="p" onclick="staffForm()">+ Add employee</button></div>
  <div class="tw"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Client access</th><th>Screens (V=view A=add E=edit D=delete)</th><th></th></tr></thead><tbody>${STAFF.map((s, i) => `<tr><td>${esc(s.full_name || '-')}</td><td>${esc(s.email)}</td><td>${s.role == 'admin' ? '<b>Admin</b>' : 'Employee'}</td><td><span class="chip ${s.active ? 'ok' : 'bad'}">${s.active ? 'Active' : 'Switched off'}</span></td><td class="wr">${esc(scopeText(s))}</td><td class="wr" style="min-width:260px">${esc(permText(s))}</td><td style="white-space:nowrap">${s.email.toLowerCase() == ME.email.toLowerCase() ? '<span class="note">This is you</span>' : `<button class="s sm" onclick="staffForm(${i})">Edit access</button> <button class="s sm" onclick="pwForm(${i})">Reset password</button> <button class="s sm ${s.active ? 'd' : ''}" onclick="staffActive(${i},${!s.active})">${s.active ? 'Switch off' : 'Switch on'}</button> <button class="s sm d" onclick="staffDel(${i})">Delete</button>`}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">A switched-off employee cannot log in or see anything. Their past work stays in the Activity Log.</p></div>`;
}
function staffForm(i) {
  const s = i === undefined ? { full_name: '', email: '', role: 'employee', perms: {}, client_scope: 'all', scope_rms: [], scope_clients: [] } : STAFF[i], add = i === undefined;
  const rms = [...new Set([...C.map(c => c.rm), ...(s.scope_rms || [])].filter(Boolean))].sort();
  const pc = (m, a) => s.perms && s.perms[m] && s.perms[m][a] ? 'checked' : '';
  openM(`<h3>${add ? 'Add employee' : 'Edit access - ' + esc(s.full_name || s.email)}</h3>
  <div class="g"><div><label>Full name</label><input id="sfn" value="${esc(s.full_name || '')}"></div><div><label>Email ID (login)</label><input id="sfe" type="email" value="${esc(s.email)}" ${add ? '' : 'disabled'}></div>${add ? '<div><label>Password (min 8 characters)</label><input id="sfp" type="password" autocomplete="new-password"></div>' : ''}<div><label>Role</label><select id="sfr" onchange="$(\'sfperm\').style.display=this.value==\'admin\'?\'none\':\'\'"><option value="employee">Employee</option><option value="admin" ${s.role == 'admin' ? 'selected' : ''}>Admin (full access)</option></select></div></div>
  <div id="sfperm" style="${s.role == 'admin' ? 'display:none' : ''}">
  <h3 style="margin-top:14px">Which clients can they see?</h3>
  <div class="row" style="gap:16px">${[['all', 'All clients'], ['rm', 'RM-wise'], ['clients', 'Client-wise']].map(([v, t]) => `<label style="font-weight:normal;color:#1d2433;font-size:14px"><input type="radio" name="scp" value="${v}" style="width:auto" ${s.client_scope == v ? 'checked' : ''} onchange="scopeShow()"> ${t}</label>`).join('')}</div>
  <div id="scrm" style="margin-top:6px">${rms.map(r => `<label style="font-weight:normal;color:#1d2433;font-size:14px;display:inline-block;margin-right:14px"><input type="checkbox" class="srm" value="${esc(r)}" style="width:auto" ${(s.scope_rms || []).includes(r) ? 'checked' : ''}> ${esc(r)}</label>`).join('') || '<span class="note">No RM names yet. Add RM names in Client Master first.</span>'}<p class="note">They will see all clients of the RMs ticked above.</p></div>
  <div id="sccl" style="margin-top:6px"><input class="w" placeholder="Search clients..." oninput="document.querySelectorAll('.scl-row').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(this.value.toLowerCase())?'':'none')"><div style="max-height:180px;overflow:auto;border:1px solid var(--bd);border-radius:4px;padding:6px;margin-top:6px">${C.map(c => `<label class="scl-row" style="font-weight:normal;color:#1d2433;font-size:14px;display:block"><input type="checkbox" class="scl" value="${c.id}" style="width:auto" ${(s.scope_clients || []).map(Number).includes(c.id) ? 'checked' : ''}> ${esc(c.n)} <span class="note">(${c.pan} · ${c.g})</span></label>`).join('')}</div></div>
  <h3 style="margin-top:14px">Which screens and actions?</h3>
  <div class="tw"><table><thead><tr><th>Screen</th>${ACTS.map(([, t]) => `<th>${t}</th>`).join('')}<th>All</th></tr></thead><tbody>${MODS.map(([m, n]) => `<tr><td>${n}</td>${ACTS.map(([a]) => `<td>${m == 'backup' && a != 'view' ? '' : `<input type="checkbox" class="sp" data-m="${m}" data-a="${a}" style="width:auto" ${pc(m, a)} onchange="if(this.checked)document.querySelector('.sp[data-m=${m}][data-a=view]').checked=true">`}</td>`).join('')}<td><button class="s sm" onclick="document.querySelectorAll('.sp[data-m=${m}]').forEach(x=>x.checked=true)">All</button> <button class="s sm" onclick="document.querySelectorAll('.sp[data-m=${m}]').forEach(x=>x.checked=false)">None</button></td></tr>`).join('')}</tbody></table></div>
  <p class="note">Backup = can download a backup of the data they can see. Restore, erase and employee settings are for admins only.</p>
  </div><br><button class="p" id="sfsave" onclick="staffSave(${add ? -1 : i})">${add ? 'Create employee' : 'Save access'}</button> <button class="s" onclick="closeM()">Cancel</button>`);
  scopeShow();
}
function scopeShow() { const v = (document.querySelector('input[name=scp]:checked') || {}).value || 'all'; $('scrm').style.display = v == 'rm' ? '' : 'none'; $('sccl').style.display = v == 'clients' ? '' : 'none'; }
async function staffSave(i) {
  const add = i < 0, role = $('sfr').value, perms = {};
  document.querySelectorAll('.sp:checked').forEach(x => { (perms[x.dataset.m] = perms[x.dataset.m] || {})[x.dataset.a] = true; });
  const rec = {
    full_name: $('sfn').value.trim(), role, perms,
    client_scope: (document.querySelector('input[name=scp]:checked') || {}).value || 'all',
    scope_rms: [...document.querySelectorAll('.srm:checked')].map(x => x.value),
    scope_clients: [...document.querySelectorAll('.scl:checked')].map(x => +x.value)
  };
  if (!rec.full_name) return alert('Enter the full name.');
  if (role != 'admin' && rec.client_scope == 'rm' && !rec.scope_rms.length) return alert('Tick at least one RM.');
  if (role != 'admin' && rec.client_scope == 'clients' && !rec.scope_clients.length) return alert('Tick at least one client.');
  $('sfsave').disabled = true;
  try {
    if (add) {
      const email = $('sfe').value.trim().toLowerCase(), password = $('sfp').value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email ID looks wrong.');
      if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      await adminCall({ action: 'create', email, password, ...rec });
      toast('Employee created. Share the email and password with them.');
    } else {
      const rows = await must(sb.from('staff').update(rec).eq('email', STAFF[i].email).select('email'));
      if (!rows.length) throw new Error('Not saved. Only an admin can change employees.');
      toast('Access saved');
    }
    closeM(); drawStaff();
  } catch (e) { $('sfsave').disabled = false; alert(e.message || e); }
}
async function adminCall(body) {
  const { data, error } = await sb.functions.invoke('admin-users', { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); m = j.error || m; } catch (x) { } throw new Error(m); }
  if (data && data.error) throw new Error(data.error);
  return data;
}
function pwForm(i) {
  openM(`<h3>Reset password - ${esc(STAFF[i].full_name || STAFF[i].email)}</h3><label>New password (min 8 characters)</label><input id="npw" type="password" class="w" autocomplete="new-password"><br><br><button class="p" id="npwb" onclick="pwSave(${i})">Set password</button> <button class="s" onclick="closeM()">Cancel</button>`);
}
async function pwSave(i) {
  const p = $('npw').value; if (p.length < 8) return alert('Password must be at least 8 characters.');
  $('npwb').disabled = true;
  try { await adminCall({ action: 'set_password', email: STAFF[i].email, password: p }); closeM(); toast('Password changed. Share it with the employee.'); }
  catch (e) { $('npwb').disabled = false; alert(e.message || e); }
}
async function staffActive(i, on) {
  if (!confirm(`${on ? 'Switch on' : 'Switch off'} ${STAFF[i].full_name || STAFF[i].email}?${on ? '' : ' They will not be able to log in.'}`)) return;
  try { await adminCall({ action: 'set_active', email: STAFF[i].email, active: on }); toast(on ? 'Employee switched on' : 'Employee switched off'); drawStaff(); } catch (e) { alert(e.message || e); }
}
async function staffDel(i) {
  if (prompt(`Type DELETE to remove ${STAFF[i].email} completely. Their login will be deleted.`) !== 'DELETE') return;
  try { await adminCall({ action: 'delete', email: STAFF[i].email }); toast('Employee deleted'); drawStaff(); } catch (e) { alert(e.message || e); }
}

// ---- Activity log
let LOG = [];
async function drawLog() {
  if (!STAFF.length) { try { await loadStaff(); } catch (e) { } }
  const v = id => ($(id) || {}).value || '';
  const keep = { u: v('lgu'), t: v('lgt'), f: v('lgf'), to: v('lgto') };
  $('aa').innerHTML = `<div class="card"><div class="row"><div style="width:220px"><label>Person</label><select id="lgu" style="background:#fff"><option value="">Everyone</option>${STAFF.map(s => `<option value="${esc(s.email.toLowerCase())}">${esc(s.full_name || s.email)}</option>`).join('')}</select></div><div style="width:190px"><label>What</label><select id="lgt" style="background:#fff"><option value="">Everything</option>${Object.entries(TNAME).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div><div style="width:150px"><label>From date</label><input type="date" id="lgf" class="w"></div><div style="width:150px"><label>To date</label><input type="date" id="lgto" class="w"></div><button class="p" onclick="loadLog()">Show</button><button class="s" onclick="expLog()">⬇ Export</button></div></div><div class="card"><div class="tw"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>What</th><th>Details</th></tr></thead><tbody id="lgb"><tr><td colspan="5" class="note">Loading...</td></tr></tbody></table></div><p class="note">Shows the latest 300 matching entries.</p></div>`;
  $('lgu').value = keep.u; $('lgt').value = keep.t; $('lgf').value = keep.f; $('lgto').value = keep.to;
  loadLog();
}
const SKIP = new Set(['updated_at', 'updated_by', 'id']);
function logRow(r) {
  const o = r.old_data || {}, n = r.new_data || {}, x = Object.keys(n).length ? n : o;
  const name = x.name || x.file_name || x.title || x.scheme || x.full_name || x.email || x.key || x.label || '';
  let act = r.action == 'INSERT' ? 'Added' : r.action == 'DELETE' ? 'Deleted' : 'Changed', det = '';
  if (r.action == 'UPDATE') {
    if (!o.deleted_at && n.deleted_at) act = 'Moved to Recycle Bin';
    else if (o.deleted_at && !n.deleted_at) act = 'Restored';
    else det = Object.keys(n).filter(k => !SKIP.has(k) && JSON.stringify(n[k]) !== JSON.stringify(o[k])).map(k => `${k.replace(/_/g, ' ')}: ${short(o[k])} → ${short(n[k])}`).join('; ');
  }
  return { when: new Date(r.at).toLocaleString('en-IN'), who: r.by_email || 'system', act, what: (TNAME[r.table_name] || r.table_name) + (name ? ': ' + name : ''), det };
}
const short = v => { const s = v == null || v === '' ? '-' : typeof v === 'object' ? JSON.stringify(v) : String(v); return s.length > 60 ? s.slice(0, 57) + '...' : s; };
async function loadLog() {
  let q = sb.from('audit_log').select('*').order('id', { ascending: false }).limit(300);
  if ($('lgu').value) q = q.eq('by_email', $('lgu').value);
  if ($('lgt').value) q = q.eq('table_name', $('lgt').value);
  else q = q.neq('table_name', 'pins');
  if ($('lgf').value) q = q.gte('at', $('lgf').value + 'T00:00:00+05:30');
  if ($('lgto').value) q = q.lte('at', $('lgto').value + 'T23:59:59+05:30');
  try { LOG = (await must(q)).map(logRow); } catch (e) { $('lgb').innerHTML = `<tr><td colspan="5" class="od">${esc(e.message || e)}</td></tr>`; return; }
  $('lgb').innerHTML = LOG.map(l => `<tr><td>${esc(l.when)}</td><td>${esc(l.who)}</td><td><span class="chip ${l.act == 'Deleted' || l.act == 'Moved to Recycle Bin' ? 'bad' : l.act == 'Added' || l.act == 'Restored' ? 'ok' : ''}">${l.act}</span></td><td class="wr">${esc(l.what)}</td><td class="wr" style="min-width:260px">${esc(l.det)}</td></tr>`).join('') || '<tr><td colspan="5" class="note">No activity found.</td></tr>';
}
function expLog() {
  if (need()) return;
  const ws = XLSX.utils.aoa_to_sheet([['When', 'Who', 'Action', 'What', 'Details'], ...LOG.map(l => [l.when, l.who, l.act, l.what, l.det])]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Activity Log'); XLSX.writeFile(wb, 'Activity_Log.xlsx');
}
