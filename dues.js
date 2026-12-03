// ระบบเก็บเงินสมาชิกสภา — รอบเก็บเงิน + ประวัติการรับเงินแยกตามวัน (ทุกคนดูได้ บันทึกได้เฉพาะสิทธิ์ "บันทึกบัญชี")
(() => {
  'use strict';
  const SC = window.SC;
  const { $, $$, esc, toast, openDialog, dlgHead, submitting, iso, can } = SC;
  const du = { loaded: false, members: [], dues: [], pay: [], view: '', tab: 'rounds', filter: 'all' };

  const money = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const baht = (n) => `฿${money(n)}`;
  const today = () => iso(new Date());
  const longDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  const memberById = (id) => du.members.find(m => m.id === id) || { id, name: '(ไม่พบรายชื่อ)', classroom: '', position: '' };
  const dueById = (id) => du.dues.find(d => d.id === id);
  const live = () => du.pay.filter(p => p.status !== 'void');
  const memberQ = (m) => [m.name, m.classroom, m.position].join(' ').toLowerCase();
  const classSort = (a, b) => String(a.classroom).localeCompare(String(b.classroom), 'th', { numeric: true }) || String(a.name).localeCompare(String(b.name), 'th');

  /* ================= คำนวณ ================= */
  function paidOf(dueId, memberId) {
    return live().filter(p => p.dueId === dueId && p.memberId === memberId).reduce((s, p) => s + p.amount, 0);
  }
  // สถานะของสมาชิกในรอบหนึ่ง
  function stateOf(d, memberId) {
    const paid = paidOf(d.id, memberId);
    const owe = d.amount > 0 ? Math.max(0, Math.round((d.amount - paid) * 100) / 100) : 0;
    const key = d.amount > 0 ? (owe === 0 ? 'full' : paid > 0 ? 'part' : 'none') : (paid > 0 ? 'full' : 'none');
    const label = { full: d.amount > 0 ? 'จ่ายครบ' : 'จ่ายแล้ว', part: `ค้าง ${baht(owe)}`, none: d.amount > 0 ? 'ยังไม่จ่าย' : 'ยังไม่จ่าย' }[key];
    return { paid, owe, key, label };
  }
  function dueSummary(d) {
    let full = 0, owe = 0, collected = 0;
    d.memberIds.forEach(id => { const s = stateOf(d, id); if (s.key === 'full') full++; owe += s.owe; collected += s.paid; });
    return { full, owe, collected, total: d.memberIds.length, expected: d.amount * d.memberIds.length };
  }

  async function load(get = SC.apiGet) {
    const data = await get('dues');
    du.members = data.members;
    du.dues = data.dues;
    du.pay = data.payments;
    du.loaded = true;
  }
  async function refresh() { await load(); render(); }

  /* ================= เส้นทาง ================= */
  document.addEventListener('sc:dues', async (e) => {
    du.view = e.detail;
    du.filter = 'all';
    const view = du.view;
    if (!du.loaded) await SC.prime(load);
    if (du.loaded) render();
    else $('#duesView').innerHTML = '<p class="empty">กำลังโหลดข้อมูล…</p>';
    try { await load(); if (view === du.view) render(); } catch (err) { if (!du.loaded) $('#duesView').innerHTML = `<p class="empty">โหลดข้อมูลไม่สำเร็จ: ${esc(err.message)}</p>`; else toast(err.message, true); }
  });
  document.addEventListener('sc:auth', () => {
    $('#btnNewDue').hidden = !can('finance');
    if (du.loaded && !$('#page-dues').hidden) render();
  });
  $('#btnNewDue').addEventListener('click', () => dueForm());

  function render() {
    $('#btnNewDue').hidden = !can('finance');
    const d = du.view && dueById(du.view);
    if (d) return renderDue(d);
    renderHome();
  }

  /* ================= หน้ารวม ================= */
  function renderHome() {
    const lv = live();
    const collected = lv.reduce((s, p) => s + p.amount, 0);
    const owe = du.dues.reduce((s, d) => s + dueSummary(d).owe, 0);
    const todaySum = lv.filter(p => p.date === today()).reduce((s, p) => s + p.amount, 0);
    const open = du.dues.filter(d => d.status !== 'closed').length;
    $('#duesView').innerHTML = `
      <div class="stats">
        <div class="stat stat-balance"><span>เก็บได้ทั้งหมด</span><strong>${baht(collected)}</strong></div>
        <div class="stat"><span>ยอดค้างชำระรวม</span><strong class="c-out">${baht(owe)}</strong></div>
        <div class="stat"><span>รับเงินวันนี้</span><strong class="c-in">${baht(todaySum)}</strong></div>
        <div class="stat"><span>รอบที่เปิดเก็บอยู่</span><strong>${open} รอบ</strong></div>
      </div>
      <div class="tabs" role="tablist">
        <button role="tab" data-tab="rounds">รายการเก็บเงิน</button>
        <button role="tab" data-tab="daily">ประวัติรับเงินรายวัน</button>
        <button role="tab" data-tab="people">ยอดรายคน</button>
      </div>
      <div id="duesTab"></div>`;
    $$('#duesView .tabs button').forEach(b => (b.onclick = () => { du.tab = b.dataset.tab; renderTab(); }));
    renderTab();
  }

  function renderTab() {
    $$('#duesView .tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === du.tab));
    if (du.tab === 'daily') return renderDaily($('#duesTab'), du.pay);
    if (du.tab === 'people') return renderPeople();
    renderRounds();
  }

  function renderRounds() {
    const list = [...du.dues].sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || b.date.localeCompare(a.date));
    $('#duesTab').innerHTML = list.length ? `<div class="duty-grid">${list.map(d => {
      const s = dueSummary(d);
      const pct = s.total ? Math.round(s.full * 100 / s.total) : 0;
      return `<a class="duty-card ${d.status === 'closed' ? 'ph-ended' : ''}" href="#dues/${esc(d.id)}">
        <div class="dc-top"><span class="badge ph">${d.status === 'closed' ? 'ปิดรอบแล้ว' : 'กำลังเก็บ'}</span><span class="badge mode">${d.amount > 0 ? `คนละ ${baht(d.amount)}` : 'ตามสมัครใจ'}</span></div>
        <h3>${esc(d.title)}</h3>
        <p class="dc-meta">${SC.thDate(d.date)} · ${s.total} คน</p>
        <div class="progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
        <div class="dc-foot"><span>จ่ายแล้ว ${s.full}/${s.total} คน</span><b>${baht(s.collected)}${s.owe ? ` · ค้าง ${baht(s.owe)}` : ''}</b></div>
      </a>`;
    }).join('')}</div>` : `<div class="card empty-state"><p class="empty">ยังไม่มีรายการเก็บเงิน</p>${can('finance') ? '<p class="hint" style="text-align:center">กด “+ สร้างรายการเก็บเงิน” เพื่อเริ่ม</p>' : ''}</div>`;
  }

  // ประวัติการรับเงิน แยกตามวัน (วันล่าสุดก่อน)
  function renderDaily(box, pays, inRound) {
    const months = [...new Set(pays.map(p => p.date.slice(0, 7)))].sort().reverse();
    const sel = box.dataset.month && months.includes(box.dataset.month) ? box.dataset.month : '';
    const shown = pays.filter(p => !sel || p.date.startsWith(sel));
    const days = [...new Set(shown.map(p => p.date))].sort().reverse();
    const monthName = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }); };
    box.innerHTML = `
      ${inRound ? '' : `<div class="toolbar">
        <select class="dues-month" aria-label="เลือกเดือน"><option value="">ทุกเดือน</option>${months.map(m => `<option value="${m}" ${m === sel ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select>
        <input type="search" class="dues-q" placeholder="ค้นหาชื่อ / ชั้น / รายการ" aria-label="ค้นหา">
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm dues-csv">ดาวน์โหลด CSV</button>
      </div>`}
      ${days.length ? days.map(day => {
        const rows = shown.filter(p => p.date === day).sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
        const sum = rows.filter(p => p.status !== 'void').reduce((s, p) => s + p.amount, 0);
        return `<div class="card dues-day">
          <div class="card-head"><h2>${longDate(day)}</h2><span class="dues-daysum">${rows.filter(p => p.status !== 'void').length} รายการ · รวม <b>${baht(sum)}</b></span></div>
          <div class="table-wrap"><table class="ledger plain">
            <thead><tr><th>ชื่อ-สกุล</th><th>ชั้น</th>${inRound ? '' : '<th>รายการ</th>'}<th class="num">จำนวนเงิน</th><th>หมายเหตุ</th><th>ผู้รับเงิน</th>${can('finance') ? '<th></th>' : ''}</tr></thead>
            <tbody>${rows.map(p => {
              const m = memberById(p.memberId), d = dueById(p.dueId);
              const name = m.name !== '(ไม่พบรายชื่อ)' ? m.name : p.memberName || m.name;
              return `<tr class="${p.status === 'void' ? 'void' : ''}" data-q="${esc([name, m.classroom, d ? d.title : ''].join(' ').toLowerCase())}">
                <td>${esc(name)}</td><td>${esc(m.classroom)}</td>
                ${inRound ? '' : `<td>${d ? `<a href="#dues/${esc(d.id)}">${esc(d.title)}</a>` : '—'}</td>`}
                <td class="num c-in">${money(p.amount)}</td>
                <td>${esc(p.note)}${p.status === 'void' ? ` <span class="badge">ยกเลิก: ${esc(p.voidReason)}</span>` : ''}</td>
                <td class="hint">${esc(p.recordedByName)}</td>
                ${can('finance') ? `<td>${p.status === 'void' ? '' : `<button class="btn-link danger" data-void="${esc(p.id)}">ยกเลิก</button>`}</td>` : ''}
              </tr>`;
            }).join('')}</tbody>
          </table></div>
        </div>`;
      }).join('') : '<div class="card"><p class="empty">ยังไม่มีประวัติการรับเงิน</p></div>'}`;
    const ms = $('.dues-month', box);
    if (ms) ms.onchange = () => { box.dataset.month = ms.value; renderDaily(box, pays, inRound); };
    const q = $('.dues-q', box);
    if (q) q.oninput = () => {
      const v = q.value.trim().toLowerCase();
      $$('tbody tr', box).forEach(tr => (tr.hidden = v && !tr.dataset.q.includes(v)));
      $$('.dues-day', box).forEach(c => (c.hidden = v && !$$('tbody tr', c).some(tr => !tr.hidden)));
    };
    const csv = $('.dues-csv', box);
    if (csv) csv.onclick = () => downloadCsv(`ประวัติรับเงินสมาชิก-${sel || 'ทั้งหมด'}-${today()}.csv`,
      [['วันที่', 'ชื่อ-สกุล', 'ชั้น', 'รายการ', 'จำนวนเงิน', 'หมายเหตุ', 'ผู้รับเงิน', 'สถานะ'],
        ...[...shown].sort((a, b) => a.date.localeCompare(b.date)).map(p => {
          const m = memberById(p.memberId), d = dueById(p.dueId);
          return [p.date, m.name !== '(ไม่พบรายชื่อ)' ? m.name : p.memberName, m.classroom, d ? d.title : '', p.amount, p.note, p.recordedByName, p.status === 'void' ? 'ยกเลิก: ' + p.voidReason : 'ปกติ'];
        })]);
    box.onclick = (e) => { const b = e.target.closest('[data-void]'); if (b) voidPay(b.dataset.void); };
  }

  function renderPeople() {
    const rows = du.members.filter(m => m.active || du.dues.some(d => d.memberIds.includes(m.id))).map(m => {
      const mine = du.dues.filter(d => d.memberIds.includes(m.id));
      const st = mine.map(d => stateOf(d, m.id));
      const extra = live().filter(p => p.memberId === m.id && !mine.some(d => d.id === p.dueId)).reduce((s, p) => s + p.amount, 0);
      return { m, n: mine.length, need: mine.reduce((s, d) => s + d.amount, 0), paid: st.reduce((s, x) => s + x.paid, 0) + extra, owe: st.reduce((s, x) => s + x.owe, 0) };
    }).sort((a, b) => b.owe - a.owe || classSort(a.m, b.m));
    $('#duesTab').innerHTML = `<div class="card">
      <div class="toolbar"><h2 class="card-title">ยอดเงินรายคน</h2><span class="spacer"></span>
        <input type="search" id="pplQ" placeholder="ค้นหาชื่อ / ชั้น" aria-label="ค้นหา">
        <button class="btn btn-ghost btn-sm" id="pplCsv">ดาวน์โหลด CSV</button></div>
      <p class="hint">เรียงจากคนที่ค้างมากที่สุด · กดที่ชื่อเพื่อดูแต่ละรายการ</p>
      <div class="table-wrap"><table class="ledger plain">
        <thead><tr><th>#</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th class="num">รายการ</th><th class="num">ต้องจ่าย</th><th class="num">จ่ายแล้ว</th><th class="num">ค้าง</th></tr></thead>
        <tbody id="pplBody">${rows.map((r, i) => `<tr data-q="${esc(memberQ(r.m))}">
          <td>${i + 1}</td><td><button class="btn-link tot-name" data-mid="${esc(r.m.id)}">${esc(r.m.name)}</button></td><td>${esc(r.m.classroom)}</td>
          <td class="num">${r.n}</td><td class="num">${money(r.need)}</td><td class="num c-in">${money(r.paid)}</td>
          <td class="num">${r.owe ? `<b class="c-out">${money(r.owe)}</b>` : '<span class="rate good">ครบ</span>'}</td></tr>`).join('')}</tbody>
      </table></div></div>`;
    $('#pplQ').oninput = (e) => { const v = e.target.value.trim().toLowerCase(); $$('#pplBody tr').forEach(tr => (tr.hidden = v && !tr.dataset.q.includes(v))); };
    $('#pplBody').onclick = (e) => { const b = e.target.closest('[data-mid]'); if (b) memberDialog(b.dataset.mid); };
    $('#pplCsv').onclick = () => downloadCsv(`ยอดเงินรายคน-${today()}.csv`, [['ลำดับ', 'ชื่อ-สกุล', 'ชั้น', 'ตำแหน่ง', 'จำนวนรายการ', 'ต้องจ่าย', 'จ่ายแล้ว', 'ค้าง'],
      ...rows.map((r, i) => [i + 1, r.m.name, r.m.classroom, r.m.position, r.n, r.need, r.paid, r.owe])]);
  }

  function memberDialog(id) {
    const m = memberById(id);
    const mine = du.dues.filter(d => d.memberIds.includes(id)).sort((a, b) => b.date.localeCompare(a.date));
    openDialog(`${dlgHead(esc(m.name))}
      <div class="dlg-body">
        <p class="hint">${esc([m.classroom, m.position].filter(Boolean).join(' · '))}</p>
        ${mine.length ? `<ul class="tot-duties">${mine.map(d => {
          const s = stateOf(d, id);
          const dates = live().filter(p => p.dueId === d.id && p.memberId === id).map(p => SC.thDate(p.date));
          return `<li><a href="#dues/${esc(d.id)}" data-close><b>${esc(d.title)}</b><small>${d.amount > 0 ? `คนละ ${baht(d.amount)}` : 'ตามสมัครใจ'}${dates.length ? ' · จ่ายเมื่อ ' + dates.join(', ') : ''}</small></a>
            <span class="pill pay-${s.key}">${s.label}${s.key === 'full' && d.amount <= 0 ? ' ' + baht(s.paid) : ''}</span></li>`;
        }).join('')}</ul>` : '<p class="empty">ไม่มีรายการที่ต้องจ่าย</p>'}
        <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>ปิด</button></div>
      </div>`);
  }

  /* ================= รายละเอียดรอบเก็บเงิน ================= */
  function renderDue(d) {
    const s = dueSummary(d);
    const editable = can('finance') && d.status !== 'closed';
    const rows = d.memberIds.map(id => ({ m: memberById(id), st: stateOf(d, id) })).sort((a, b) => classSort(a.m, b.m));
    $('#duesView').innerHTML = `
      <a href="#dues" class="back-link">← รายการเก็บเงินทั้งหมด</a>
      <div class="card duty-info">
        <div class="di-head">
          <div>
            <div class="dc-top"><span class="badge ph">${d.status === 'closed' ? 'ปิดรอบแล้ว' : 'กำลังเก็บ'}</span><span class="badge mode">${d.amount > 0 ? `คนละ ${baht(d.amount)}` : 'ตามสมัครใจ'}</span></div>
            <h2>${esc(d.title)}</h2>
          </div>
          ${can('finance') ? `<div class="head-actions">
            <button class="btn btn-ghost btn-sm" id="btnDueStatus">${d.status === 'closed' ? 'เปิดรอบอีกครั้ง' : 'ปิดรอบ'}</button>
            <button class="btn btn-ghost btn-sm" id="btnDueEdit">แก้ไข</button><button class="btn btn-ghost btn-sm danger" id="btnDueDel">ลบ</button></div>` : ''}
        </div>
        ${d.detail ? `<p class="di-detail">${esc(d.detail)}</p>` : ''}
        <dl class="di-meta">
          <div><dt>วันที่เริ่มเก็บ</dt><dd>${SC.thDate(d.date)}</dd></div>
          <div><dt>จำนวนเงิน</dt><dd>${d.amount > 0 ? `คนละ ${baht(d.amount)}` : 'ตามสมัครใจ'}</dd></div>
          <div><dt>สมาชิก</dt><dd>${s.total} คน</dd></div>
          <div><dt>สร้างโดย</dt><dd>${esc(d.createdByName)}</dd></div>
        </dl>
      </div>
      <div class="stats">
        <div class="stat stat-balance"><span>เก็บได้แล้ว</span><strong>${baht(s.collected)}</strong></div>
        <div class="stat"><span>${d.amount > 0 ? 'จ่ายครบ' : 'จ่ายแล้ว'}</span><strong class="c-in">${s.full}/${s.total} คน</strong></div>
        <div class="stat"><span>ยอดค้าง</span><strong class="c-out">${d.amount > 0 ? baht(s.owe) : '—'}</strong></div>
        <div class="stat"><span>ยอดที่ควรได้</span><strong>${d.amount > 0 ? baht(s.expected) : '—'}</strong></div>
      </div>
      <div class="card">
        <div class="toolbar">
          <h2 class="card-title">รายชื่อผู้จ่าย</h2><span class="spacer"></span>
          <div class="dues-seg" role="group" aria-label="กรอง">${[['all', 'ทั้งหมด'], ['owe', 'ยังไม่ครบ'], ['full', 'จ่ายแล้ว']].map(([k, v]) => `<button class="${du.filter === k ? 'on' : ''}" data-f="${k}">${v}</button>`).join('')}</div>
          <input type="search" id="dueQ" placeholder="ค้นหาชื่อ / ชั้น" aria-label="ค้นหา">
          <button class="btn btn-ghost btn-sm" id="dueCsv">CSV</button>
        </div>
        ${editable ? `<div class="sheet-tools dues-tools">
          <label class="hint">วันที่รับเงิน <input type="date" id="payDate" value="${today()}" max="${today()}"></label>
          ${d.amount > 0 ? `<button class="btn-link" id="pickOwe">เลือกทุกคนที่ยังไม่ครบ</button><button class="btn-link" id="pickNone">ไม่เลือก</button>
          <span class="spacer"></span><button class="btn btn-in btn-sm" id="btnPayPicked" disabled>รับเงินคนที่เลือก</button>` : '<span class="hint">รายการตามสมัครใจ: กด “รับเงิน” ที่ชื่อแล้วใส่จำนวนเงิน</span>'}
        </div>` : d.status === 'closed' && can('finance') ? '<p class="hint">รอบนี้ปิดแล้ว — กด “เปิดรอบอีกครั้ง” ถ้าต้องรับเงินเพิ่ม</p>' : ''}
        <ol class="sheet" id="dueList">${rows.map((r, i) => `
          <li class="sheet-row" data-st="${r.st.key}" data-q="${esc(memberQ(r.m))}">
            ${editable && d.amount > 0 ? `<input type="checkbox" class="pay-pick" value="${esc(r.m.id)}" ${r.st.owe ? '' : 'disabled'} aria-label="เลือก ${esc(r.m.name)}">` : `<span class="idx">${i + 1}</span>`}
            <div class="who"><b>${esc(r.m.name)}</b><small>${esc([r.m.classroom, r.m.position].filter(Boolean).join(' · '))}</small></div>
            <div class="st-view"><span class="pill pay-${r.st.key}">${r.st.label}</span>${r.st.paid && (r.st.key !== 'full' || d.amount <= 0) ? ` <small class="hint">จ่ายแล้ว ${baht(r.st.paid)}</small>` : ''}</div>
            ${editable && (r.st.owe || d.amount <= 0) ? `<button class="btn btn-ghost btn-sm" data-pay="${esc(r.m.id)}">รับเงิน</button>` : '<span></span>'}
          </li>`).join('')}</ol>
      </div>
      <h2 class="dues-h">ประวัติการรับเงินรอบนี้ (แยกตามวัน)</h2>
      <div id="dueDaily"></div>`;
    const apply = () => {
      const v = $('#dueQ').value.trim().toLowerCase();
      $$('#dueList li').forEach(li => (li.hidden = (v && !li.dataset.q.includes(v)) || (du.filter === 'owe' && li.dataset.st === 'full') || (du.filter === 'full' && li.dataset.st !== 'full')));
    };
    $$('.dues-seg [data-f]').forEach(b => (b.onclick = () => { du.filter = b.dataset.f; $$('.dues-seg [data-f]').forEach(x => x.classList.toggle('on', x === b)); apply(); }));
    $('#dueQ').oninput = apply;
    apply();
    renderDaily($('#dueDaily'), du.pay.filter(p => p.dueId === d.id), true);
    $('#dueCsv').onclick = () => downloadCsv(`เก็บเงิน-${d.title}-${today()}.csv`, [['ลำดับ', 'ชื่อ-สกุล', 'ชั้น', 'ตำแหน่ง', 'ต้องจ่าย', 'จ่ายแล้ว', 'ค้าง', 'สถานะ', 'วันที่จ่าย'],
      ...rows.map((r, i) => [i + 1, r.m.name, r.m.classroom, r.m.position, d.amount, r.st.paid, r.st.owe, r.st.label,
        live().filter(p => p.dueId === d.id && p.memberId === r.m.id).map(p => p.date).join(' ')])]);
    if (can('finance')) {
      $('#btnDueEdit').onclick = () => dueForm(d);
      $('#btnDueStatus').onclick = async (e) => {
        const closing = d.status !== 'closed';
        if (closing && !confirm(`ปิดรอบ “${d.title}” ?\nหลังปิดรอบจะรับเงินเพิ่มไม่ได้ จนกว่าจะเปิดรอบอีกครั้ง`)) return;
        e.target.disabled = true;
        try { await SC.authed({ action: 'setDueStatus', id: d.id, status: closing ? 'closed' : 'open' }); toast(closing ? 'ปิดรอบแล้ว' : 'เปิดรอบอีกครั้งแล้ว'); await refresh(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
      };
      $('#btnDueDel').onclick = async () => {
        if (!confirm(`ลบรายการ “${d.title}” ?`)) return;
        try { await SC.authed({ action: 'deleteDue', id: d.id }); toast('ลบรายการแล้ว'); location.hash = '#dues'; } catch (err) { toast(err.message, true); }
      };
    }
    if (!editable) return;
    const picked = () => $$('.pay-pick:checked').map(c => c.value);
    const sync = () => { const b = $('#btnPayPicked'); if (!b) return; const n = picked().length; b.disabled = !n; b.textContent = n ? `รับเงิน ${n} คน (${baht(picked().reduce((s, id) => s + stateOf(d, id).owe, 0))})` : 'รับเงินคนที่เลือก'; };
    $('#dueList').addEventListener('change', sync);
    if ($('#pickOwe')) {
      $('#pickOwe').onclick = () => { $$('#dueList li').forEach(li => { const c = $('.pay-pick', li); if (c && !c.disabled && !li.hidden) c.checked = true; }); sync(); };
      $('#pickNone').onclick = () => { $$('.pay-pick').forEach(c => (c.checked = false)); sync(); };
      $('#btnPayPicked').onclick = async (e) => {
        const ids = picked(), date = $('#payDate').value;
        if (!date) return toast('กรุณาเลือกวันที่รับเงิน', true);
        const total = ids.reduce((s, id) => s + stateOf(d, id).owe, 0);
        if (!confirm(`บันทึกรับเงิน ${ids.length} คน รวม ${baht(total)}\nวันที่ ${longDate(date)} ?`)) return;
        e.target.disabled = true;
        try {
          await SC.authed({ action: 'recordDues', dueId: d.id, date, items: ids.map(id => ({ memberId: id, amount: stateOf(d, id).owe })) });
          toast(`บันทึกรับเงิน ${ids.length} คนแล้ว`); await refresh();
        } catch (err) { toast(err.message, true); e.target.disabled = false; }
      };
    }
    $('#dueList').onclick = (e) => { const b = e.target.closest('[data-pay]'); if (b) payForm(d, b.dataset.pay); };
  }

  function payForm(d, memberId) {
    const m = memberById(memberId), st = stateOf(d, memberId);
    const def = d.amount > 0 ? st.owe : '';
    openDialog(`${dlgHead('รับเงิน')}
      <form class="dlg-body" id="fPay">
        <p><b>${esc(m.name)}</b> <span class="hint">${esc(m.classroom)}</span><br><span class="hint">${esc(d.title)}${d.amount > 0 ? ` · ค้าง ${baht(st.owe)}` : ''}</span></p>
        <div class="row2">
          <div class="field"><label for="pa">จำนวนเงิน (บาท)</label><input id="pa" name="amount" type="number" min="0.01" step="0.01" max="${d.amount > 0 ? st.owe : 100000}" value="${def}" required></div>
          <div class="field"><label for="pd">วันที่รับเงิน</label><input id="pd" name="date" type="date" value="${($('#payDate') || {}).value || today()}" max="${today()}" required></div>
        </div>
        <div class="field"><label for="pn">หมายเหตุ <small>(ไม่บังคับ)</small></label><input id="pn" name="note" maxlength="200" placeholder="เช่น จ่ายงวดแรก, โอนผ่านบัญชี"></div>
        <p class="err"></p>
        <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>ยกเลิก</button><button type="submit" class="btn btn-in">บันทึกรับเงิน</button></div>
      </form>`);
    $('#fPay').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      submitting(f, async () => {
        await SC.authed({ action: 'recordDues', dueId: d.id, date: f.date.value, items: [{ memberId, amount: Number(f.amount.value), note: f.note.value }] });
        SC.dialog.close(); toast('บันทึกรับเงินแล้ว'); await refresh();
      });
    };
  }

  async function voidPay(id) {
    const p = du.pay.find(x => x.id === id);
    if (!p) return;
    const reason = prompt(`ยกเลิกรายการรับเงินของ ${memberById(p.memberId).name} ${baht(p.amount)} ?\nกรุณาระบุเหตุผล (รายการจะยังแสดงในประวัติแบบขีดฆ่า)`);
    if (reason == null) return;
    if (!reason.trim()) return toast('กรุณาระบุเหตุผลการยกเลิก', true);
    try { await SC.authed({ action: 'voidDuesPayment', id, reason }); toast('ยกเลิกรายการแล้ว'); await refresh(); } catch (err) { toast(err.message, true); }
  }

  /* ================= ฟอร์มสร้าง/แก้ไขรายการเก็บเงิน ================= */
  function dueForm(d) {
    if (!can('finance')) return toast('ต้องเข้าสู่ระบบด้วยบัญชีที่มีสิทธิ์บันทึกบัญชี', true);
    const active = du.members.filter(m => m.active || (d && d.memberIds.includes(m.id))).sort(classSort);
    if (!active.length) return toast('ยังไม่มีรายชื่อสมาชิก — เพิ่มได้ที่หน้าเช็คชื่อปฏิบัติงาน › รายชื่อสมาชิก', true);
    const v = d || { title: '', date: today(), amount: '', detail: '', memberIds: active.filter(m => m.active).map(m => m.id) };
    openDialog(`${dlgHead(d ? 'แก้ไขรายการเก็บเงิน' : 'สร้างรายการเก็บเงิน')}
      <form class="dlg-body" id="fDue">
        <div class="field"><label for="du1">ชื่อรายการ</label><input id="du1" name="title" maxlength="150" value="${esc(v.title)}" placeholder="เช่น ค่าเสื้อสภานักเรียน, ค่าบำรุงสภา ภาคเรียนที่ 2" required></div>
        <div class="row2">
          <div class="field"><label for="du2">วันที่เริ่มเก็บ</label><input id="du2" name="date" type="date" value="${v.date}" required></div>
          <div class="field"><label for="du3">จำนวนเงินต่อคน (บาท)</label><input id="du3" name="amount" type="number" min="0" step="0.01" value="${v.amount}" placeholder="ใส่ 0 = ตามสมัครใจ" required></div>
        </div>
        <div class="field"><label for="du4">รายละเอียด <small>(ไม่บังคับ)</small></label><textarea id="du4" name="detail" maxlength="1000" placeholder="กำหนดส่ง ช่องทางการจ่าย ฯลฯ">${esc(v.detail)}</textarea></div>
        <div class="field">
          <label>สมาชิกที่ต้องจ่าย <small id="duSel"></small></label>
          <div class="pick-tools"><input type="search" id="duSearch" placeholder="ค้นหาชื่อ / ชั้น"><button type="button" class="btn-link" id="duAll">เลือกทั้งหมด</button><button type="button" class="btn-link" id="duNone">ไม่เลือก</button></div>
          <div class="member-pick">${active.map(m => `<label data-q="${esc(memberQ(m))}"><input type="checkbox" name="mid" value="${esc(m.id)}" ${v.memberIds.includes(m.id) ? 'checked' : ''}>
            <span>${esc(m.name)}<small>${esc([m.classroom, m.position].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div>
        </div>
        <p class="err"></p>
        <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>ยกเลิก</button><button type="submit" class="btn btn-gold">${d ? 'บันทึกการแก้ไข' : 'สร้างรายการ'}</button></div>
      </form>`, 'dlg-wide');
    const f = $('#fDue');
    const picked = () => $$('input[name=mid]:checked', f).map(i => i.value);
    const info = () => ($('#duSel').textContent = `(เลือก ${picked().length} คน)`);
    f.addEventListener('change', info); info();
    $('#duSearch').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('.member-pick label', f).forEach(l => (l.hidden = q && !l.dataset.q.includes(q))); };
    $('#duAll').onclick = () => { $$('.member-pick label:not([hidden]) input', f).forEach(i => (i.checked = true)); info(); };
    $('#duNone').onclick = () => { $$('input[name=mid]', f).forEach(i => (i.checked = false)); info(); };
    f.onsubmit = (e) => {
      e.preventDefault();
      submitting(f, async () => {
        if (!picked().length) throw new Error('กรุณาเลือกสมาชิกอย่างน้อย 1 คน');
        const r = await SC.authed({ action: 'saveDue', id: d ? d.id : '', title: f.elements.title.value, date: f.date.value, amount: Number(f.amount.value), detail: f.detail.value, memberIds: picked() });
        SC.dialog.close();
        toast(d ? 'แก้ไขรายการแล้ว' : 'สร้างรายการเก็บเงินแล้ว');
        if (location.hash === '#dues/' + r.id) refresh(); else location.hash = '#dues/' + r.id;
      });
    };
  }

  function downloadCsv(name, lines) {
    const csv = '﻿' + lines.map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    a.click(); URL.revokeObjectURL(a.href);
  }

  /* ============ โหมดทดลอง ============ */
  const ext = SC.demoExt;
  function demoDb(db) {
    if (db.dues) return db.dues;
    const members = ext.duty(db).members;
    const off = (n) => { const t = new Date(); t.setDate(t.getDate() + n); return iso(t); };
    const ids = members.map(m => m.id), now = new Date().toISOString(), who = 'นางสาวตัวอย่าง ใจดี';
    const dues = [
      { id: SC.uid(), title: 'ค่าเสื้อสภานักเรียน', date: off(-12), amount: 250, detail: 'เสื้อโปโลสภานักเรียน ส่งภายในสิ้นเดือน', memberIds: ids, status: 'open', createdByName: who },
      { id: SC.uid(), title: 'ค่าบำรุงสภา ภาคเรียนที่ 2', date: off(-5), amount: 20, detail: '', memberIds: ids, status: 'open', createdByName: who },
      { id: SC.uid(), title: 'ร่วมทำบุญกฐินโรงเรียน', date: off(-30), amount: 0, detail: 'ตามสมัครใจ', memberIds: ids, status: 'closed', createdByName: who },
    ];
    const pay = [];
    const add = (due, mi, date, amount, note = '') => pay.push({ id: SC.uid(), date, dueId: due.id, memberId: ids[mi], memberName: members[mi].name, amount, note, recordedByName: who, recordedAt: now, status: 'active', voidReason: '', voidByName: '' });
    [0, 1, 2, 3].forEach(i => add(dues[0], i, off(-10), 250));
    add(dues[0], 4, off(-3), 100, 'จ่ายงวดแรก');
    [5, 6].forEach(i => add(dues[0], i, off(0), 250));
    [0, 1, 2, 4, 6].forEach(i => add(dues[1], i, off(-4), 20));
    add(dues[1], 7, off(0), 20);
    [[0, 50], [1, 100], [3, 20], [5, 40]].forEach(([i, a]) => add(dues[2], i, off(-28), a));
    return (db.dues = { dues, pay });
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  ext.dues = (db) => { const x = demoDb(db); return clone({ members: ext.duty(db).members, dues: x.dues.filter(d => d.status !== 'deleted'), payments: x.pay }); };
  ext.saveDue = (db, b, sess) => {
    const u = sess('finance'), x = demoDb(db);
    if (!String(b.title || '').trim()) throw new Error('กรุณาระบุชื่อรายการเก็บเงิน');
    if (!(Number(b.amount) >= 0)) throw new Error('จำนวนเงินต่อคนไม่ถูกต้อง');
    if (!(b.memberIds || []).length) throw new Error('กรุณาเลือกสมาชิกอย่างน้อย 1 คน');
    const v = { title: b.title.trim(), date: b.date, amount: Math.round(Number(b.amount) * 100) / 100, detail: String(b.detail || '').trim(), memberIds: b.memberIds.map(String) };
    if (b.id) { Object.assign(x.dues.find(d => d.id === b.id), v); return { id: b.id }; }
    const id = SC.uid(); x.dues.push({ id, ...v, status: 'open', createdByName: u.name }); return { id };
  };
  ext.setDueStatus = (db, b, sess) => { sess('finance'); demoDb(db).dues.find(d => d.id === b.id).status = b.status === 'closed' ? 'closed' : 'open'; return true; };
  ext.deleteDue = (db, b, sess) => {
    sess('finance'); const x = demoDb(db);
    if (x.pay.some(p => p.dueId === b.id && p.status !== 'void')) throw new Error('รอบนี้มีการรับเงินแล้ว — ยกเลิกรายการรับเงินทั้งหมดก่อน หรือกด “ปิดรอบ” แทน');
    x.dues.find(d => d.id === b.id).status = 'deleted'; return true;
  };
  ext.recordDues = (db, b, sess) => {
    const u = sess('finance'), x = demoDb(db), d = x.dues.find(t => t.id === b.dueId && t.status !== 'deleted');
    if (!d) throw new Error('ไม่พบรอบเก็บเงิน');
    if (d.status === 'closed') throw new Error('รอบนี้ปิดแล้ว — กด “เปิดรอบอีกครั้ง” ก่อนรับเงิน');
    const items = (b.items || []).filter(i => d.memberIds.includes(i.memberId));
    items.forEach(i => { if (!(Number(i.amount) > 0)) throw new Error('จำนวนเงินไม่ถูกต้อง'); });
    const members = ext.duty(db).members;
    items.forEach(i => x.pay.push({ id: SC.uid(), date: b.date, dueId: d.id, memberId: i.memberId, memberName: (members.find(m => m.id === i.memberId) || {}).name || '', amount: Number(i.amount), note: String(i.note || ''), recordedByName: u.name, recordedAt: new Date().toISOString(), status: 'active', voidReason: '', voidByName: '' }));
    return { saved: items.length };
  };
  ext.voidDuesPayment = (db, b, sess) => {
    const u = sess('finance'), p = demoDb(db).pay.find(t => t.id === b.id);
    if (!p) throw new Error('ไม่พบรายการ');
    if (p.status === 'void') throw new Error('รายการนี้ถูกยกเลิกแล้ว');
    Object.assign(p, { status: 'void', voidReason: String(b.reason || '').trim(), voidByName: u.name }); return true;
  };
})();
