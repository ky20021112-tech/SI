// Shah Investments - Physical entries
// Three views: Change of Broker (cob, in index.html), Financial and Non-Financial transactions.
// Financial / non-financial entries are kept in TX (database table txn_entries).

let TX = [], peV = 'cob', txRows = [], txKind = 'fin';
const FIN_T = ['New Purchase', 'Additional Purchase', 'SIP Registration', 'SIP Cancellation', 'Redemption', 'SWP', 'STP', 'Switch', 'Other'];
const NFT_T = ['Change of Mobile', 'Change of Email', 'Change of Mobile and Email', 'Change of Bank', 'Change of Nominee', 'New KYC', 'KYC Modification', 'PAN Update', 'Signature Update', 'Transmission', 'Folio Consolidation', 'Minor to Major', 'FATCA Update', 'Other'];
const isOth = t => /^Other\b/.test(t || ''), othName = t => isOth(t) ? String(t).replace(/^Other:?\s*/, '') : '';
const TX_ST = ['Pending', 'Completed', 'Rejected'];
const twoSch = t => t == 'Switch' || t == 'STP';          // needs source and target scheme
const noQty = t => t == 'SIP Cancellation';               // amount / units not needed
const txU = b => b.un !== '' && b.un != null;
const txQty = b => txU(b) ? (+b.un).toLocaleString('en-IN', { maximumFractionDigits: 4 }) + ' units' : b.amt !== '' && b.amt != null ? inr(b.amt) : '-';
const cLabel = c => `${c.n} (${c.pan})`;
const cFromLabel = v => { v = String(v || '').trim(); const m = v.match(/\(([A-Z]{5}[0-9]{4}[A-Z])\)\s*$/i), p = m ? m[1].toUpperCase() : v.toUpperCase(); return C.find(c => c.pan == p) || C.filter(c => c.n.toLowerCase() == v.toLowerCase()).length == 1 && C.find(c => c.n.toLowerCase() == v.toLowerCase()) || null; };

// ---- Switch between the three views
function peView(v) { peV = v; drawPE(); }
function drawPE() {
  save();
  ['cob', 'fin', 'nft'].forEach(k => { $('pv-' + k).className = peV == k ? 'p' : 's'; });
  $('pe-cob').style.display = peV == 'cob' ? '' : 'none';
  $('pe-tx').style.display = peV == 'cob' ? 'none' : '';
  if (peV == 'cob') return drawCOB();
  drawTX();
}

// ---- List of financial / non-financial entries
function drawTX() {
  const k = peV, fin = k == 'fin', types = fin ? FIN_T : NFT_T, td = today();
  const curT = $('txt').value, curM = $('txm').value;
  $('txt').innerHTML = '<option value="">All transaction types</option>' + types.map(t => `<option ${t == curT ? 'selected' : ''}>${t}</option>`).join('');
  const base = TX.filter(x => x.k == k && C.some(c => c.id == x.c));
  const ms = [...new Set(base.map(x => (x.sd || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  $('txm').innerHTML = '<option value="">All months</option>' + ms.map(m => `<option value="${m}" ${m == curM ? 'selected' : ''}>${new Date(m + '-01T00:00').toLocaleString('en-IN', { month: 'short', year: 'numeric' })}</option>`).join('');
  $('txq').placeholder = fin ? 'Search client, PAN, folio, scheme, remark...' : 'Search client, PAN, folio, remark...';
  $('txh').textContent = fin ? 'Financial transactions' : 'Non-financial transactions';
  const q = $('txq').value.trim().toLowerCase(), ty = $('txt').value, st = $('txs').value, mo = $('txm').value;
  const L = base.filter(x => { const c = C.find(y => y.id == x.c); return (!ty || x.ty == ty || (ty == 'Other' && isOth(x.ty))) && (!st || x.st == st || (st == 'old' && x.st == 'Pending' && dDiff(x.sd, td) > 15)) && (!mo || (x.sd || '').startsWith(mo)) && (!q || [c.n, c.pan, c.g, c.rm, x.ty, x.fo, x.sch, x.tg, x.rm].join(' ').toLowerCase().includes(q)); })
    .sort((a, b) => (b.sd || '').localeCompare(a.sd || '') || b.id - a.id);
  const P = base.filter(x => x.st == 'Pending');
  $('txk').innerHTML = [['Entries', base.length, ''], ['Pending', P.length, 'Pending'], ['Pending over 15 days', P.filter(x => dDiff(x.sd, td) > 15).length, 'old'], ['Completed', base.filter(x => x.st == 'Completed').length, 'Completed'], ['Rejected', base.filter(x => x.st == 'Rejected').length, 'Rejected']]
    .map(x => `<div onclick="$('txs').value='${x[2]}';drawTX()">${x[0]}<b>${x[1]}</b></div>`).join('');
  $('txhd').innerHTML = `<tr><th>Submitted</th><th>Client</th><th>Transaction</th><th>Folio</th>${fin ? '<th>Scheme</th><th>Amount / Units</th>' : '<th>Scheme</th>'}<th>Status</th><th>Remark</th><th></th></tr>`;
  const cols = fin ? 9 : 8;
  $('txb').innerHTML = L.map(x => {
    const c = C.find(y => y.id == x.c), chip = x.st == 'Completed' ? 'ok' : x.st == 'Rejected' ? 'bad' : '';
    const stc = x.st == 'Pending' ? `<span class="chip bad">Pending</span> <span class="note">${dDiff(x.sd, td)} day(s)</span><br><button data-p="cob.edit" class="s sm" onclick="txDone(${x.id})">Update status</button>` : `<span class="chip ${chip}">${x.st}</span><br><span class="note">${fd(x.dn)}${x.dn ? ' · ' + dDiff(x.sd, x.dn) + ' day(s)' : ''}</span>`;
    return `<tr><td>${fd(x.sd)}</td><td>${esc(c.n)}<br><span class="note">${c.pan} · ${c.g}</span></td><td>${esc(x.ty)}</td><td>${esc(x.fo) || '-'}</td><td class="wr" style="min-width:200px">${esc(x.sch) || '-'}${x.tg ? `<br><span class="note">➜ ${esc(x.tg)}</span>` : ''}</td>${fin ? `<td style="white-space:nowrap">${txQty(x)}</td>` : ''}<td style="white-space:nowrap">${stc}</td><td class="wr" style="min-width:140px">${esc(x.rm) || ''}</td><td style="white-space:nowrap"><button data-p="cob.edit" class="s sm" onclick="txEdit(${x.id})">Edit</button> <button data-p="cob.delete" class="s sm d" onclick="txDel(${x.id})">Delete</button></td></tr>`;
  }).join('') || `<tr><td colspan="${cols}" class="note">No entries found. Click + New entries.</td></tr>`;
}

// ---- Entry form: many clients / rows at once
function txBlank(p) { return { c: '', ty: p ? p.ty : '', sd: p ? p.sd : today(), fo: '', sch: '', tg: '', by: p ? p.by : 'a', amt: '', un: '', st: 'Pending', dn: '', rm: '' }; }
function txNew() {
  txKind = peV; txRows = [txBlank()]; const t = $('txt').value; txRows[0].ty = t || '';
  txReturn = () => txForm(`New ${txKind == 'fin' ? 'financial' : 'non-financial'} entries`);
  txReturn(); setTimeout(() => { const i = document.querySelector('.tx-c'); if (i) i.focus(); }, 50);
}
function txLists() {
  const sch = [...new Set([...TX.flatMap(x => [x.sch, x.tg]), ...CB.map(b => b.sch)].filter(Boolean))].sort();
  return `<datalist id="txsl">${sch.map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;
}
function txRowHtml(r, i, one) {
  const fin = txKind == 'fin', types = fin ? FIN_T : NFT_T, sel = (cls, opts, v, x = '') => `<select class="${cls}" ${x}>${opts.map(o => `<option value="${esc(o[0])}" ${o[0] == v ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  const f = (lb, body, w = '') => `<div ${w}><label>${lb}</label>${body}</div>`;
  return `<div class="card" style="padding:10px;margin-bottom:10px;border-left:4px solid var(--b)"><div class="row" style="justify-content:space-between;align-items:center"><b>${one ? 'Entry' : 'Row ' + (i + 1)}</b>${one ? '' : `<span><button class="s sm" onclick="txCopy(${i})">Copy</button> ${txRows.length > 1 ? `<button class="s sm d" onclick="txSync();txRows.splice(${i},1);txDraw()">Remove</button>` : ''}</span>`}</div>
  <div class="g" style="margin-top:6px">
  ${f(`Client name <a data-p="clients.add" href="#" style="float:right;font-weight:normal" onclick="txNewClient(${i});return false">+ New client</a>`, `<div style="position:relative"><input class="tx-c" autocomplete="off" placeholder="🔍 Search name, PAN or group..." value="${esc(r.c)}" onfocus="txDD(this)" oninput="txDD(this)" onkeydown="txKey(event,this)" onblur="setTimeout(()=>txDDhide(this),150)"><div class="txdd" style="display:none"></div></div>`, 'style="grid-column:span 2"')}
  ${f('Transaction', sel('tx-ty', [['', '- Select -'], ...types.map(t => [t, t])], isOth(r.ty) ? 'Other' : r.ty, 'onchange="txSync();txDraw()"'))}
  ${isOth(r.ty) ? f('Service name', `<input class="tx-ot" placeholder="Write the service name" value="${esc(othName(r.ty))}">`) : '<input class="tx-ot" type="hidden" value="">'}
  ${f('Date of submission', `<input class="tx-sd" type="date" max="${today()}" value="${r.sd}">`)}
  ${f('Folio number', `<input class="tx-fo" placeholder="${fin ? 'Folio no. or NEW' : 'Folio no.'}" value="${esc(r.fo)}">`)}
  ${f(twoSch(r.ty) ? 'Source scheme' : 'Scheme' + (fin ? '' : ' (optional)'), `<input class="tx-sch" list="txsl" autocomplete="off" value="${esc(r.sch)}">`, 'style="grid-column:span 2"')}
  ${twoSch(r.ty) ? f('Target scheme', `<input class="tx-tg" list="txsl" autocomplete="off" value="${esc(r.tg)}">`, 'style="grid-column:span 2"') : `<input class="tx-tg" type="hidden" value="">`}
  ${fin && !noQty(r.ty) ? f('Enter by', sel('tx-by', [['a', 'Amount (₹)'], ['u', 'Units']], r.by, 'onchange="txSync();txDraw()"')) + f(r.by == 'u' ? 'Units' : 'Amount (₹)', `<input class="tx-q" type="number" min="0" step="any" value="${esc(r.by == 'u' ? r.un : r.amt)}">`) : `<input class="tx-by" type="hidden" value="a"><input class="tx-q" type="hidden" value="">`}
  ${f('Status', sel('tx-st', TX_ST.map(s => [s, s]), r.st, `onchange="txStatus(${i},this)"`))}
  ${f('Done date', `<input class="tx-dn" type="date" max="${today()}" value="${r.dn}" onchange="txDoneDate(${i},this)">`)}
  ${f('Additional remark', `<input class="tx-rm" value="${esc(r.rm)}">`, 'style="grid-column:1/-1"')}
  </div></div>`;
}
function txDraw(one) { $('txr').innerHTML = txRows.map((r, i) => txRowHtml(r, i, one)).join(''); const c = $('txc'); if (c) c.textContent = txRows.length + ' row(s)'; }
function txSync() {
  const g = k => [...document.querySelectorAll('#txr .tx-' + k)].map(x => x.value.trim());
  const c = g('c'), ty0 = g('ty'), ot = g('ot'), ty = ty0.map((t, i) => t == 'Other' ? (ot[i] ? 'Other: ' + sp(ot[i]) : 'Other') : t), sd = g('sd'), fo = g('fo'), sch = g('sch'), tg = g('tg'), by = g('by'), q = g('q'), st = g('st'), dn = g('dn'), rm = g('rm');
  txRows = c.map((x, i) => { const r = { c: x, ty: ty[i], sd: sd[i], fo: fo[i], sch: sp(sch[i]), tg: sp(tg[i]), by: by[i] || 'a', amt: '', un: '', st: st[i], dn: dn[i], rm: rm[i] }; r[r.by == 'u' ? 'un' : 'amt'] = q[i]; return r; });
}
// Client picker: search Client Master and pick (same list as Change of Broker)
function txDD(el) {
  const q = el.value.trim().toLowerCase(), dd = el.nextElementSibling;
  const L = C.filter(c => !q || [c.n, c.pan, c.g, c.h, c.rm].join(' ').toLowerCase().includes(q) || cLabel(c).toLowerCase() == q).sort((a, b) => a.n.localeCompare(b.n)).slice(0, 8);
  dd.innerHTML = L.map(c => `<div data-v="${esc(cLabel(c))}" onmousedown="txPick(this)"><b>${esc(c.n)}</b> <span class="note">${c.pan} · ${esc(c.g)} - ${esc(c.h)}${c.rm ? ' · RM ' + esc(c.rm) : ''}</span></div>`).join('') || '<div class="note" style="cursor:default">No client found. Use + New client.</div>';
  dd.style.display = 'block';
}
function txPick(d) { const el = d.parentNode.previousElementSibling; el.value = d.dataset.v; d.parentNode.style.display = 'none'; const card = el.closest('.card'), n = card.querySelector('.tx-ty'); (n.value ? card.querySelector('.tx-fo') : n).focus(); }
function txDDhide(el) { const dd = el.nextElementSibling; if (dd) dd.style.display = 'none'; }
function txKey(e, el) { if (e.key == 'Enter') { e.preventDefault(); const f = el.nextElementSibling.querySelector('[data-v]'); if (f) txPick(f); } else if (e.key == 'Escape') txDDhide(el); }
function txForm(title, btn) {
  openM(`<h3>${title}</h3>${btn ? '' : `<p class="note">Add one row per transaction. Use <b>+ Add row</b> for the next client, or <b>Copy</b> to repeat the same client with another scheme.</p>`}${txLists()}<div id="txr"></div>
  ${btn ? '' : `<div class="row"><button class="s" onclick="txAdd()">+ Add row</button><span class="note" id="txc"></span></div><br>`}
  <button class="p" onclick="${btn || 'txSave()'}">${btn ? 'Update' : 'Save all'}</button> <button class="s" onclick="closeM()">Cancel</button>`, true);
  txDraw(!!btn);
}
let txReturn = null;
// New client from inside the entry form: onboard, then come back with all rows kept
function txNewClient(i) {
  txSync(); const back = txReturn;
  clientForm(0, {});
  afterOnb = id => { const c = C.find(x => x.id == id); txRows[i].c = cLabel(c); back(); toast('Client added. Continue the entry.'); };
  mBack = () => back();
}
function txAdd() { txSync(); txRows.push(txBlank(txRows[txRows.length - 1])); txDraw(); const all = document.querySelectorAll('#txr .tx-c'); all[all.length - 1].focus(); }
function txCopy(i) { txSync(); txRows.splice(i + 1, 0, { ...txRows[i], fo: txRows[i].fo, sch: '', tg: '', amt: '', un: '' }); txDraw(); document.querySelectorAll('#txr .tx-sch')[i + 1].focus(); }
function txStatus(i, el) { const box = el.closest('.card').querySelector('.tx-dn'); if (el.value == 'Pending') box.value = ''; else if (!box.value) box.value = today(); }
function txDoneDate(i, el) { const s = el.closest('.card').querySelector('.tx-st'); if (el.value && s.value == 'Pending') s.value = 'Completed'; if (!el.value) s.value = 'Pending'; }
function txCheck(r, n) {
  const fin = txKind == 'fin', c = cFromLabel(r.c);
  if (!r.c) return n + ': choose the client.';
  if (!c) return n + ': client "' + r.c + '" not found in Client Master. Pick from the list.';
  if (!r.ty) return n + ': choose the transaction.';
  if (r.ty == 'Other') return n + ': write the service name for Other.';
  if (!r.sd) return n + ': enter the date of submission.';
  if (r.sd > today()) return n + ': date of submission cannot be in the future.';
  if (fin && !r.fo) return n + ': enter the folio number (or NEW).';
  if (fin && !r.sch) return n + ': enter the ' + (twoSch(r.ty) ? 'source ' : '') + 'scheme.';
  if (twoSch(r.ty) && !r.tg) return n + ': enter the target scheme.';
  if (twoSch(r.ty) && r.tg.toLowerCase() == r.sch.toLowerCase()) return n + ': source and target scheme cannot be the same.';
  if (fin && !noQty(r.ty) && !(+(r.by == 'u' ? r.un : r.amt) > 0)) return n + ': enter the ' + (r.by == 'u' ? 'units.' : 'amount.');
  if (r.st != 'Pending' && !r.dn) return n + ': enter the done date.';
  if (r.dn && r.dn > today()) return n + ': done date cannot be in the future.';
  if (r.dn && r.dn < r.sd) return n + ': done date cannot be before the date of submission.';
  return '';
}
function txRec(r) {
  const c = cFromLabel(r.c), fin = txKind == 'fin', q = fin && !noQty(r.ty);
  return { c: c.id, k: txKind, ty: r.ty, sd: r.sd, fo: /^new$/i.test(r.fo) ? 'NEW' : r.fo, sch: r.sch, tg: twoSch(r.ty) ? r.tg : '', amt: q && r.by != 'u' ? +r.amt : '', un: q && r.by == 'u' ? +r.un : '', st: r.st, dn: r.st == 'Pending' ? '' : r.dn, rm: r.rm };
}
function txSave() {
  txSync();
  const rows = txRows.filter((r, i) => i == 0 || r.c || r.fo || r.sch || r.amt || r.un || r.rm); // ignore empty extra rows
  for (let i = 0; i < rows.length; i++) { const e = txCheck(rows[i], 'Row ' + (i + 1)); if (e) return alert(e); }
  const recs = rows.map(txRec), dup = recs.find(r => TX.some(x => x.c == r.c && x.ty == r.ty && x.sd == r.sd && x.fo == r.fo && x.sch.toLowerCase() == r.sch.toLowerCase()));
  if (dup && !confirm(`${dup.ty} for ${C.find(c => c.id == dup.c).n} (folio ${dup.fo || '-'}) on ${fd(dup.sd)} is already entered. Save anyway?`)) return;
  recs.forEach(r => TX.push({ id: newId(), ...r }));
  [...new Set(recs.map(r => r.c))].forEach(cid => A.push({ id: newId(), k: 'c', r: cid, type: 'Physical entry', date: today(), note: recs.filter(r => r.c == cid).map(r => r.ty + (r.sch ? ' - ' + r.sch + (r.tg ? ' ➜ ' + r.tg : '') : '') + (r.fo ? ' (folio ' + r.fo + ')' : '') + (r.amt !== '' || r.un !== '' ? ' ' + txQty(r) : '')).join('; ') }));
  closeM(); drawTX(); toast(recs.length + ' entr' + (recs.length > 1 ? 'ies' : 'y') + ' saved');
}

// ---- Edit one entry, quick status update, delete
function txEdit(id) {
  const x = TX.find(y => y.id == id), c = C.find(y => y.id == x.c); txKind = x.k;
  txRows = [{ ...x, c: cLabel(c), by: txU(x) ? 'u' : 'a', amt: x.amt === null ? '' : x.amt, un: x.un === null ? '' : x.un, dn: x.dn || '' }];
  txReturn = () => txForm('Edit entry - ' + esc(c.n), `txUpd(${id})`); txReturn();
}
function txUpd(id) { txSync(); const e = txCheck(txRows[0], 'Entry'); if (e) return alert(e); Object.assign(TX.find(y => y.id == id), txRec(txRows[0])); closeM(); drawTX(); toast('Entry updated'); }
function txDone(id) {
  const x = TX.find(y => y.id == id), c = C.find(y => y.id == x.c);
  openM(`<h3>Update status - ${esc(c.n)}</h3><p class="note">${esc(x.ty)}${x.sch ? ' · ' + esc(x.sch) : ''}${x.fo ? ' · Folio ' + esc(x.fo) : ''} · Submitted ${fd(x.sd)}</p>
  <div class="g"><div><label>Status</label><select id="txds"><option>Completed</option><option>Rejected</option></select></div><div><label>Done date</label><input type="date" id="txdd" min="${x.sd}" max="${today()}" value="${today()}"></div><div style="grid-column:1/-1"><label>Additional remark</label><input id="txdr" value="${esc(x.rm)}"></div></div><br>
  <button class="p" onclick="txDoneSave(${id})">Save</button> <button class="s" onclick="closeM()">Cancel</button>`);
}
function txDoneSave(id) {
  const x = TX.find(y => y.id == id), d = $('txdd').value, s = $('txds').value;
  if (!d) return alert('Choose the done date.'); if (d > today()) return alert('Done date cannot be in the future.'); if (d < x.sd) return alert('Done date cannot be before the date of submission.');
  Object.assign(x, { st: s, dn: d, rm: $('txdr').value.trim() });
  A.push({ id: newId(), k: 'c', r: x.c, type: 'Physical entry', date: d, note: `${x.ty} ${s.toLowerCase()}` + (x.sch ? ' - ' + x.sch : '') + (x.fo ? ' (folio ' + x.fo + ')' : '') });
  closeM(); drawTX(); toast('Status updated: ' + s);
}
function txDel(id) { if (!confirm('Delete this entry?')) return; TX = TX.filter(x => x.id != id); drawTX(); toast('Entry deleted'); }

function expTX() {
  if (need()) return; const fin = peV == 'fin';
  const L = TX.filter(x => x.k == peV && C.some(c => c.id == x.c)).sort((a, b) => (b.sd || '').localeCompare(a.sd || ''));
  const ws = XLSX.utils.aoa_to_sheet([['Date of Submission', 'Client', 'PAN', 'Group Code', 'RM', 'Transaction', 'Folio', ...(fin ? ['Source / Scheme', 'Target Scheme', 'Amount (₹)', 'Units'] : ['Scheme']), 'Status', 'Done Date', 'Days Taken', 'Remark'],
    ...L.map(x => { const c = C.find(y => y.id == x.c); return [fd(x.sd), c.n, c.pan, c.g, c.rm, x.ty, x.fo, ...(fin ? [x.sch, x.tg, txU(x) ? '' : x.amt, txU(x) ? +x.un : ''] : [x.sch]), x.st, fd(x.dn), x.dn ? dDiff(x.sd, x.dn) : '', x.rm]; })]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, fin ? 'Financial' : 'Non-Financial'); XLSX.writeFile(wb, fin ? 'Financial_Transactions.xlsx' : 'Non_Financial_Transactions.xlsx');
}
