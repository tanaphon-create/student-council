// ระบบเก็บเงินสมาชิกสภา — รอบเก็บเงิน + ประวัติการรับเงินแยกตามวัน (ทุกคนดูได้ บันทึกได้เฉพาะสิทธิ์ "บันทึกบัญชี")
(() => {
  'use strict';
  const SC = window.SC;
  const { $, $$, esc, toast, openDialog, dlgHead, submitting, iso, can } = SC;
  const du = { loaded: false, members: [], dues: [], pay: [], view: '', tab: 'rounds', filter: 'all', draft: null, tool: 'pay' };

  const money = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const baht = (n) => `฿${money(n)}`;
  const today = () => iso(new Date());
  const longDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  const memberById = (id) => du.members.find(m => m.id === id) || { id, name: '(ไม่พบรายชื่อ)', classroom: '', position: '' };
  const dueById = (id) => du.dues.find(d => d.id === id);
  const live = () => du.pay.filter(p => p.status === 'active');
  const exempts = () => du.pay.filter(p => p.status === 'exempt');
  const moneyRows = () => du.pay.filter(p => p.status !== 'exempt');
  const memberQ = (m) => [m.name, m.classroom, m.position].join(' ').toLowerCase();
  // สมาชิกที่พ้นสภาพแล้ว (ลาออก/ย้าย) ไปอยู่ท้ายตาราง ชื่อสีแดง
  const isGone = (m) => !m.active;
  const rowSort = (a, b) => (isGone(a.m) - isGone(b.m)) || classSort(a.m, b.m);
  const classSort = (a, b) => String(a.classroom).localeCompare(String(b.classroom), 'th', { numeric: true }) || String(a.name).localeCompare(String(b.name), 'th');

  const amountLabel = (d) => d.mode === 'weekly' ? `สัปดาห์ละ ${baht(d.amount)}` : d.amount > 0 ? `คนละ ${baht(d.amount)}` : 'ตามสมัครใจ';

  /* ================= คำนวณ ================= */
  function paidOf(dueId, memberId) {
    return live().filter(p => p.dueId === dueId && p.memberId === memberId).reduce((s, p) => s + p.amount, 0);
  }
  // สถานะของสมาชิกในรอบหนึ่ง
  // สัปดาห์ที่ถึงกำหนดแล้วและไม่ได้ยกเว้น
  const dueWeeks = (d, memberId) => d.weeks.filter(w => w <= today() && !exempts().some(p => p.dueId === d.id && p.memberId === memberId && p.period === w));
  function stateOf(d, memberId) {
    const paid = paidOf(d.id, memberId);
    const expected = d.mode === 'weekly' ? d.amount * dueWeeks(d, memberId).length : d.amount;
    const owe = expected > 0 ? Math.max(0, Math.round((expected - paid) * 100) / 100) : 0;
    const key = d.amount > 0 ? (owe === 0 ? 'full' : paid > 0 ? 'part' : 'none') : (paid > 0 ? 'full' : 'none');
    const label = { full: d.amount > 0 ? 'จ่ายครบ' : 'จ่ายแล้ว', part: `ค้าง ${baht(owe)}`, none: d.mode === 'weekly' && owe ? `ค้าง ${baht(owe)}` : 'ยังไม่จ่าย' }[key];
    return { paid, owe, key, label, expected };
  }
  function dueSummary(d) {
    let full = 0, owe = 0, collected = 0;
    d.memberIds.forEach(id => { const s = stateOf(d, id); if (s.key === 'full') full++; owe += s.owe; collected += s.paid; });
    const expected = d.mode === 'weekly' ? d.memberIds.reduce((t, id) => t + stateOf(d, id).expected, 0) : d.amount * d.memberIds.length;
    return { full, owe, collected, total: d.memberIds.length, expected };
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
    $('#btnNewDue').hidden = !can('dues');
    if (du.loaded && !$('#page-dues').hidden) render();
  });
  $('#btnNewDue').addEventListener('click', () => dueForm());

  function render() {
    $('#btnNewDue').hidden = !can('dues');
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
    if (du.tab === 'daily') return renderDaily($('#duesTab'), moneyRows());
    if (du.tab === 'people') return renderPeople();
    renderRounds();
  }

  function renderRounds() {
    const list = [...du.dues].sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || b.date.localeCompare(a.date));
    $('#duesTab').innerHTML = list.length ? `<div class="duty-grid">${list.map(d => {
      const s = dueSummary(d);
      const pct = s.total ? Math.round(s.full * 100 / s.total) : 0;
      return `<a class="duty-card ${d.status === 'closed' ? 'ph-ended' : ''}" href="#dues/${esc(d.id)}">
        <div class="dc-top"><span class="badge ph">${d.status === 'closed' ? 'ปิดรอบแล้ว' : 'กำลังเก็บ'}</span><span class="badge mode">${amountLabel(d)}</span></div>
        <h3>${esc(d.title)}</h3>
        <p class="dc-meta">${SC.thDate(d.date)} · ${s.total} คน${d.mode === 'weekly' ? ` · ${d.weeks.length} สัปดาห์` : ''}</p>
        <div class="progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
        <div class="dc-foot"><span>จ่ายแล้ว ${s.full}/${s.total} คน</span><b>${baht(s.collected)}${s.owe ? ` · ค้าง ${baht(s.owe)}` : ''}</b></div>
      </a>`;
    }).join('')}</div>` : `<div class="card empty-state"><p class="empty">ยังไม่มีรายการเก็บเงิน</p>${can('dues') ? '<p class="hint" style="text-align:center">กด “+ สร้างรายการเก็บเงิน” เพื่อเริ่ม</p>' : ''}</div>`;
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
            <thead><tr><th>ชื่อ-สกุล</th><th>ชั้น</th>${inRound ? '' : '<th>รายการ</th>'}<th class="num">จำนวนเงิน</th><th>หมายเหตุ</th><th>ผู้รับเงิน</th>${can('dues') ? '<th></th>' : ''}</tr></thead>
            <tbody>${rows.map(p => {
              const m = memberById(p.memberId), d = dueById(p.dueId);
              const name = m.name !== '(ไม่พบรายชื่อ)' ? m.name : p.memberName || m.name;
              return `<tr class="${p.status === 'void' ? 'void' : ''}" data-q="${esc([name, m.classroom, d ? d.title : ''].join(' ').toLowerCase())}">
                <td>${esc(name)}</td><td>${esc(m.classroom)}</td>
                ${inRound ? '' : `<td>${d ? `<a href="#dues/${esc(d.id)}">${esc(d.title)}</a>` : '—'}</td>`}
                <td class="num c-in">${money(p.amount)}</td>
                <td>${esc(p.note)}${p.status === 'void' ? ` <span class="badge">ยกเลิก: ${esc(p.voidReason)}</span>` : ''}</td>
                <td class="hint">${esc(p.recordedByName)}</td>
                ${can('dues') ? `<td>${p.status === 'void' ? '' : `<button class="btn-link danger" data-void="${esc(p.id)}">ยกเลิก</button>`}</td>` : ''}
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
      return { m, n: mine.length, need: st.reduce((s, x) => s + x.expected, 0), paid: st.reduce((s, x) => s + x.paid, 0) + extra, owe: st.reduce((s, x) => s + x.owe, 0) };
    }).sort((a, b) => (isGone(a.m) - isGone(b.m)) || b.owe - a.owe || classSort(a.m, b.m));
    $('#duesTab').innerHTML = `<div class="card">
      <div class="toolbar"><h2 class="card-title">ยอดเงินรายคน</h2><span class="spacer"></span>
        <input type="search" id="pplQ" placeholder="ค้นหาชื่อ / ชั้น" aria-label="ค้นหา">
        <button class="btn btn-ghost btn-sm" id="pplCsv">ดาวน์โหลด CSV</button></div>
      <p class="hint">เรียงจากคนที่ค้างมากที่สุด · กดที่ชื่อเพื่อดูแต่ละรายการ</p>
      <div class="table-wrap"><table class="ledger plain">
        <thead><tr><th>#</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th class="num">รายการ</th><th class="num">ต้องจ่าย</th><th class="num">จ่ายแล้ว</th><th class="num">ค้าง</th></tr></thead>
        <tbody id="pplBody">${rows.map((r, i) => `<tr data-q="${esc(memberQ(r.m))}" class="${isGone(r.m) ? 'm-gone' : ''}">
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
          return `<li><a href="#dues/${esc(d.id)}" data-close><b>${esc(d.title)}</b><small>${amountLabel(d)}${d.mode === 'weekly' ? ` · จ่ายแล้ว ${dates.length} สัปดาห์` : dates.length ? ' · จ่ายเมื่อ ' + dates.join(', ') : ''}</small></a>
            <span class="pill pay-${s.key}">${s.label}${s.key === 'full' && d.amount <= 0 ? ' ' + baht(s.paid) : ''}</span></li>`;
        }).join('')}</ul>` : '<p class="empty">ไม่มีรายการที่ต้องจ่าย</p>'}
        <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>ปิด</button></div>
      </div>`);
  }

  /* ================= รายละเอียดรอบเก็บเงิน ================= */
  function renderDue(d) {
    if (d.mode === 'weekly') return renderWeekly(d);
    const s = dueSummary(d);
    const editable = can('dues') && d.status !== 'closed';
    const rows = d.memberIds.map(id => ({ m: memberById(id), st: stateOf(d, id) })).sort(rowSort);
    $('#duesView').innerHTML = `
      <a href="#dues" class="back-link">← รายการเก็บเงินทั้งหมด</a>
      <div class="card duty-info">
        <div class="di-head">
          <div>
            <div class="dc-top"><span class="badge ph">${d.status === 'closed' ? 'ปิดรอบแล้ว' : 'กำลังเก็บ'}</span><span class="badge mode">${d.amount > 0 ? `คนละ ${baht(d.amount)}` : 'ตามสมัครใจ'}</span></div>
            <h2>${esc(d.title)}</h2>
          </div>
          ${can('dues') ? `<div class="head-actions">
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
        </div>` : d.status === 'closed' && can('dues') ? '<p class="hint">รอบนี้ปิดแล้ว — กด “เปิดรอบอีกครั้ง” ถ้าต้องรับเงินเพิ่ม</p>' : ''}
        <ol class="sheet" id="dueList">${rows.map((r, i) => `
          <li class="sheet-row ${isGone(r.m) ? 'm-gone' : ''}" data-st="${r.st.key}" data-q="${esc(memberQ(r.m))}">
            ${editable && d.amount > 0 ? `<input type="checkbox" class="pay-pick" value="${esc(r.m.id)}" ${r.st.owe ? '' : 'disabled'} aria-label="เลือก ${esc(r.m.name)}">` : `<span class="idx">${i + 1}</span>`}
            <div class="who"><b>${esc(r.m.name)}</b><small>${esc([r.m.classroom, r.m.position, isGone(r.m) ? 'พ้นสภาพ' : ''].filter(Boolean).join(' · '))}</small></div>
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
    renderDaily($('#dueDaily'), moneyRows().filter(p => p.dueId === d.id), true);
    $('#dueCsv').onclick = () => downloadCsv(`เก็บเงิน-${d.title}-${today()}.csv`, [['ลำดับ', 'ชื่อ-สกุล', 'ชั้น', 'ตำแหน่ง', 'ต้องจ่าย', 'จ่ายแล้ว', 'ค้าง', 'สถานะ', 'วันที่จ่าย'],
      ...rows.map((r, i) => [i + 1, r.m.name, r.m.classroom, r.m.position, d.amount, r.st.paid, r.st.owe, r.st.label,
        live().filter(p => p.dueId === d.id && p.memberId === r.m.id).map(p => p.date).join(' ')])]);
    if (can('dues')) {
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

  /* ================= ตารางเก็บเงินรายสัปดาห์ ================= */
  const parseD = (x) => { const [y, m, dd] = x.split('-').map(Number); return new Date(y, m - 1, dd); };
  const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  // "3–7" (จันทร์–ศุกร์ ของสัปดาห์นั้น) และชื่อเดือนของวันแรก
  function weekLabel(w) {
    const a = parseD(w), fri = new Date(a);
    fri.setDate(a.getDate() + Math.max(0, 5 - (a.getDay() || 7)));
    return { short: `${a.getDate()}–${fri.getDate()}`, month: `${MONTHS[a.getMonth()]} ${String(a.getFullYear() + 543).slice(2)}`,
      long: `${a.getDate()} ${MONTHS[a.getMonth()]} – ${fri.getDate()} ${MONTHS[fri.getMonth()]}` };
  }
  const nextMonday = (w) => { const t = parseD(w); t.setDate(t.getDate() + 7 - ((t.getDay() + 6) % 7)); return iso(t); };
  const mondayOf = (x) => { const t = parseD(x); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return iso(t); };
  const cellKey = (memberId, w) => memberId + '|' + w;

  function cellRec(d, memberId, w) {
    return du.pay.find(p => p.dueId === d.id && p.memberId === memberId && p.period === w && p.status !== 'void');
  }
  // สถานะที่จะแสดง (รวมการแก้ไขที่ยังไม่บันทึก)
  function cellState(d, memberId, w) {
    const k = cellKey(memberId, w), dr = du.draft && du.draft[k], rec = cellRec(d, memberId, w);
    if (dr === 'pay') return 'new-paid';
    if (dr === 'exempt') return 'new-exempt';
    if (dr === 'clear') return 'clear';
    return rec ? (rec.status === 'active' ? 'paid' : 'exempt') : w > today() ? 'future' : 'empty';
  }

  function renderWeekly(d) {
    if (!du.draft || du.draft._due !== d.id) du.draft = { _due: d.id };
    const s = dueSummary(d);
    const editable = can('dues') && d.status !== 'closed';
    const rows = d.memberIds.map(id => ({ m: memberById(id), st: stateOf(d, id) })).sort(rowSort);
    const weeks = d.weeks;
    const months = [];
    weeks.forEach(w => { const mo = weekLabel(w).month; const last = months[months.length - 1]; if (last && last.mo === mo) last.n++; else months.push({ mo, n: 1 }); });
    const paidIn = (w) => d.memberIds.filter(id => { const r = cellRec(d, id, w); return r && r.status === 'active'; }).length;
    $('#duesView').innerHTML = `
      <a href="#dues" class="back-link">← รายการเก็บเงินทั้งหมด</a>
      <div class="card duty-info">
        <div class="di-head">
          <div>
            <div class="dc-top"><span class="badge ph">${d.status === 'closed' ? 'ปิดรอบแล้ว' : 'กำลังเก็บ'}</span><span class="badge mode">${amountLabel(d)}</span></div>
            <h2>${esc(d.title)}</h2>
          </div>
          ${can('dues') ? `<div class="head-actions">
            ${editable ? '<button class="btn btn-gold btn-sm" id="btnAddWeek">+ เพิ่มสัปดาห์</button>' : ''}
            <button class="btn btn-ghost btn-sm" id="btnDueStatus">${d.status === 'closed' ? 'เปิดรอบอีกครั้ง' : 'ปิดรอบ'}</button>
            <button class="btn btn-ghost btn-sm" id="btnDueEdit">แก้ไข</button><button class="btn btn-ghost btn-sm danger" id="btnDueDel">ลบ</button></div>` : ''}
        </div>
        ${d.detail ? `<p class="di-detail">${esc(d.detail)}</p>` : ''}
      </div>
      <div class="stats">
        <div class="stat stat-balance"><span>เก็บได้แล้ว</span><strong>${baht(s.collected)}</strong></div>
        <div class="stat"><span>จ่ายครบถึงสัปดาห์นี้</span><strong class="c-in">${s.full}/${s.total} คน</strong></div>
        <div class="stat"><span>ยอดค้าง</span><strong class="c-out">${baht(s.owe)}</strong></div>
        <div class="stat"><span>จำนวนสัปดาห์</span><strong>${weeks.length} สัปดาห์</strong></div>
      </div>
      <div class="card">
        <div class="toolbar">
          <h2 class="card-title">ตารางเก็บเงินรายสัปดาห์</h2><span class="spacer"></span>
          <div class="dues-seg" role="group" aria-label="กรอง">${[['all', 'ทั้งหมด'], ['owe', 'มีค้าง'], ['full', 'ครบแล้ว']].map(([k, v]) => `<button class="${du.filter === k ? 'on' : ''}" data-f="${k}">${v}</button>`).join('')}</div>
          <input type="search" id="dueQ" placeholder="ค้นหาชื่อ / ชั้น" aria-label="ค้นหา">
          <button class="btn btn-ghost btn-sm" id="dueCsv">CSV</button>
        </div>
        <div class="wk-legend"><span><i class="wk paid"></i>จ่ายแล้ว</span><span><i class="wk empty"></i>ยังไม่จ่าย</span><span><i class="wk exempt"></i>ยกเว้น (ลาออก/ย้าย)</span><span><i class="wk future"></i>ยังไม่ถึงสัปดาห์</span></div>
        ${editable ? `<div class="sheet-tools dues-tools">
          <span class="hint">กดช่องเพื่อ</span>
          <div class="dues-seg" id="wkTool">${[['pay', '✓ รับเงิน'], ['exempt', 'ยกเว้น']].map(([k, v]) => `<button class="${du.tool === k ? 'on' : ''}" data-tool="${k}">${v}</button>`).join('')}</div>
          <label class="hint">วันที่รับเงิน <input type="date" id="payDate" value="${today()}" max="${today()}"></label>
          <span class="hint">· กดหัวสัปดาห์ = ทั้งคอลัมน์ · กดยอดค้าง = ทุกสัปดาห์ของคนนั้น</span>
        </div>` : ''}
        ${weeks.length ? `<div class="table-wrap wk-wrap"><table class="wk-grid">
          <thead>
            <tr><th class="wk-sticky" colspan="2" rowspan="2">ชื่อ-สกุล</th>${months.map(x => `<th colspan="${x.n}" class="wk-month">${x.mo}</th>`).join('')}<th rowspan="2" class="num">จ่าย</th><th rowspan="2" class="num">ค้าง</th></tr>
            <tr>${weeks.map(w => `<th class="wk-h ${w > today() ? 'future' : ''}" ${editable ? `data-col="${w}" role="button" tabindex="0"` : ''} title="${weekLabel(w).long} · จ่ายแล้ว ${paidIn(w)} คน">${weekLabel(w).short}</th>`).join('')}</tr>
          </thead>
          <tbody id="wkBody">${rows.map((r, i) => `
            <tr data-q="${esc(memberQ(r.m))}" data-st="${r.st.key}" data-m="${esc(r.m.id)}" class="${isGone(r.m) ? 'm-gone' : ''}">
              <td class="wk-sticky wk-i">${i + 1}</td>
              <td class="wk-sticky wk-n"><b>${esc(r.m.name)}</b><small>${esc(r.m.classroom)}${isGone(r.m) ? ' · พ้นสภาพ' : ''}</small></td>
              ${weeks.map(w => `<td><button type="button" class="wk ${cellState(d, r.m.id, w)}" data-w="${w}" ${editable ? '' : 'disabled'} aria-label="${esc(r.m.name)} ${weekLabel(w).long}"></button></td>`).join('')}
              <td class="num">${weeks.filter(w => { const x = cellRec(d, r.m.id, w); return x && x.status === 'active'; }).length}</td>
              <td class="num">${r.st.owe ? `<b class="c-out ${editable ? 'wk-owe' : ''}" ${editable ? 'role="button" tabindex="0"' : ''}>${money(r.st.owe)}</b>` : '<span class="rate good">ครบ</span>'}</td>
            </tr>`).join('')}</tbody>
        </table></div>` : `<p class="empty">ยังไม่มีสัปดาห์${editable ? ' — กด “+ เพิ่มสัปดาห์”' : ''}</p>`}
        ${editable ? '<div class="wk-save" id="wkSave" hidden><span id="wkSum"></span><span class="spacer"></span><button class="btn btn-ghost btn-sm" id="wkUndo">ยกเลิกการแก้ไข</button><button class="btn btn-in" id="wkSaveBtn">บันทึก</button></div>' : ''}
      </div>
      <h2 class="dues-h">ประวัติการรับเงิน (แยกตามวัน)</h2>
      <div id="dueDaily"></div>`;

    const apply = () => {
      const v = $('#dueQ').value.trim().toLowerCase();
      $$('#wkBody tr').forEach(tr => (tr.hidden = (v && !tr.dataset.q.includes(v)) || (du.filter === 'owe' && tr.dataset.st === 'full') || (du.filter === 'full' && tr.dataset.st !== 'full')));
    };
    $$('.toolbar .dues-seg [data-f]').forEach(b => (b.onclick = () => { du.filter = b.dataset.f; $$('.toolbar .dues-seg [data-f]').forEach(x => x.classList.toggle('on', x === b)); apply(); }));
    $('#dueQ').oninput = apply;
    apply();
    renderDaily($('#dueDaily'), moneyRows().filter(p => p.dueId === d.id), true);
    $('#dueCsv').onclick = () => downloadCsv(`${d.title}-${today()}.csv`, [['ลำดับ', 'ชื่อ-สกุล', 'ชั้น', ...weeks.map(w => weekLabel(w).long), 'จ่าย(สัปดาห์)', 'จ่ายแล้ว(บาท)', 'ค้าง(บาท)'],
      ...rows.map((r, i) => [i + 1, r.m.name, r.m.classroom, ...weeks.map(w => { const x = cellRec(d, r.m.id, w); return x ? (x.status === 'active' ? '✓' : 'ยกเว้น') : ''; }),
        weeks.filter(w => { const x = cellRec(d, r.m.id, w); return x && x.status === 'active'; }).length, r.st.paid, r.st.owe])]);
    if (can('dues')) {
      $('#btnDueEdit').onclick = () => dueForm(d);
      $('#btnDueStatus').onclick = async (e) => {
        const closing = d.status !== 'closed';
        if (closing && !confirm(`ปิดรายการ “${d.title}” ?\nหลังปิดจะแก้ตารางไม่ได้ จนกว่าจะเปิดอีกครั้ง`)) return;
        e.target.disabled = true;
        try { await SC.authed({ action: 'setDueStatus', id: d.id, status: closing ? 'closed' : 'open' }); toast(closing ? 'ปิดรายการแล้ว' : 'เปิดรายการอีกครั้งแล้ว'); await refresh(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
      };
      $('#btnDueDel').onclick = async () => {
        if (!confirm(`ลบรายการ “${d.title}” ?`)) return;
        try { await SC.authed({ action: 'deleteDue', id: d.id }); toast('ลบรายการแล้ว'); location.hash = '#dues'; } catch (err) { toast(err.message, true); }
      };
    }
    if (!editable) return;
    $('#btnAddWeek').onclick = () => weekForm(d);
    $$('#wkTool [data-tool]').forEach(b => (b.onclick = () => { du.tool = b.dataset.tool; $$('#wkTool [data-tool]').forEach(x => x.classList.toggle('on', x === b)); }));

    const dr = du.draft;
    const toggle = (memberId, w, only) => {
      const k = cellKey(memberId, w), rec = cellRec(d, memberId, w);
      const want = du.tool === 'exempt' ? 'exempt' : 'pay';
      if (dr[k]) { if (only !== 'set') delete dr[k]; return; }
      if (only === 'unset') return;
      if (!rec) dr[k] = want;
      else if (only !== 'set' && ((rec.status === 'active') === (want === 'pay'))) dr[k] = 'clear'; // กดซ้ำช่องเดิม = เอาออก
    };
    const paint = () => {
      $$('#wkBody tr').forEach(tr => $$('.wk', tr).forEach(b => (b.className = 'wk ' + cellState(d, tr.dataset.m, b.dataset.w))));
      const vals = Object.entries(dr).filter(([k]) => k !== '_due');
      const n = { pay: 0, exempt: 0, clear: 0 };
      vals.forEach(([, v]) => n[v]++);
      $('#wkSave').hidden = !vals.length;
      $('#wkSum').innerHTML = [n.pay && `รับเงิน <b>${n.pay}</b> ช่อง (${baht(n.pay * d.amount)})`, n.exempt && `ยกเว้น <b>${n.exempt}</b> ช่อง`, n.clear && `เอาออก <b>${n.clear}</b> ช่อง`].filter(Boolean).join(' · ');
    };
    $('#wkBody').onclick = (e) => {
      const b = e.target.closest('.wk'), owe = e.target.closest('.wk-owe');
      const tr = e.target.closest('tr');
      if (b) { toggle(tr.dataset.m, b.dataset.w); paint(); }
      if (owe) {
        const empties = weeks.filter(w => w <= today() && !cellRec(d, tr.dataset.m, w));
        const all = empties.every(w => dr[cellKey(tr.dataset.m, w)]);
        empties.forEach(w => toggle(tr.dataset.m, w, all ? 'unset' : 'set'));
        paint();
      }
    };
    $$('.wk-h[data-col]').forEach(h => (h.onclick = () => {
      const w = h.dataset.col;
      const ids = $$('#wkBody tr').filter(tr => !tr.hidden).map(tr => tr.dataset.m).filter(id => !cellRec(d, id, w));
      const all = ids.length && ids.every(id => dr[cellKey(id, w)]);
      ids.forEach(id => toggle(id, w, all ? 'unset' : 'set'));
      paint();
    }));
    $('#wkUndo').onclick = () => { du.draft = { _due: d.id }; renderWeekly(d); };
    $('#wkSaveBtn').onclick = async (e) => {
      const date = $('#payDate').value;
      if (!date) return toast('กรุณาเลือกวันที่รับเงิน', true);
      const cells = Object.entries(dr).filter(([k]) => k !== '_due').map(([k, v]) => { const [memberId, period] = k.split('|'); return { memberId, period, v }; });
      const body = {
        action: 'saveDueGrid', dueId: d.id, date,
        paid: cells.filter(c => c.v === 'pay').map(({ memberId, period }) => ({ memberId, period })),
        exempt: cells.filter(c => c.v === 'exempt').map(({ memberId, period }) => ({ memberId, period, note: 'ยกเว้น' })),
        clear: cells.filter(c => c.v === 'clear').map(c => cellRec(d, c.memberId, c.period).id),
      };
      e.target.disabled = true;
      try {
        await SC.authed(body);
        toast('บันทึกตารางแล้ว');
        du.draft = null;
        await refresh();
      } catch (err) { toast(err.message, true); e.target.disabled = false; }
    };
    paint();
  }

  function weekForm(d) {
    const last = d.weeks[d.weeks.length - 1];
    const def = last ? nextMonday(last) : mondayOf(today());
    openDialog(`${dlgHead('เพิ่มสัปดาห์')}
      <form class="dlg-body" id="fWeek">
        <div class="field"><label for="wk1">วันแรกของสัปดาห์ที่เก็บเงิน</label><input id="wk1" name="week" type="date" value="${def}" required>
          <small id="wkInfo"></small></div>
        <p class="hint">สัปดาห์ที่ไม่ได้เก็บ (เช่น ปิดภาคเรียน) ข้ามไปได้เลย ไม่ต้องเพิ่ม</p>
        ${d.weeks.length ? `<details class="wk-remove"><summary>ลบสัปดาห์ที่เพิ่มผิด</summary>
          <div class="row2"><select id="wkDel">${[...d.weeks].reverse().map(w => `<option value="${w}">${weekLabel(w).long}</option>`).join('')}</select>
          <button type="button" class="btn btn-ghost btn-sm danger" id="wkDelBtn">ลบสัปดาห์นี้</button></div></details>` : ''}
        <p class="err"></p>
        <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>ยกเลิก</button><button type="submit" class="btn btn-gold">เพิ่มสัปดาห์</button></div>
      </form>`);
    const f = $('#fWeek');
    const info = () => ($('#wkInfo').textContent = f.week.value ? `สัปดาห์ ${weekLabel(f.week.value).long}` : '');
    f.week.oninput = info; info();
    f.onsubmit = (e) => {
      e.preventDefault();
      submitting(f, async () => {
        await SC.authed({ action: 'addDueWeek', id: d.id, week: f.week.value });
        SC.dialog.close(); toast('เพิ่มสัปดาห์แล้ว'); await refresh();
      });
    };
    const del = $('#wkDelBtn');
    if (del) del.onclick = async () => {
      const w = $('#wkDel').value;
      if (!confirm(`ลบสัปดาห์ ${weekLabel(w).long} ออกจากตาราง?`)) return;
      try { await SC.authed({ action: 'removeDueWeek', id: d.id, week: w }); SC.dialog.close(); toast('ลบสัปดาห์แล้ว'); await refresh(); } catch (err) { toast(err.message, true); }
    };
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
    if (!can('dues')) return toast('ต้องเข้าสู่ระบบด้วยบัญชีที่มีสิทธิ์เก็บเงินสมาชิก', true);
    const active = du.members.filter(m => m.active || (d && d.memberIds.includes(m.id))).sort(classSort);
    if (!active.length) return toast('ยังไม่มีรายชื่อสมาชิก — เพิ่มได้ที่หน้าเช็คชื่อปฏิบัติงาน › รายชื่อสมาชิก', true);
    const v = d || { title: '', date: today(), amount: '', detail: '', mode: 'once', memberIds: active.filter(m => m.active).map(m => m.id) };
    openDialog(`${dlgHead(d ? 'แก้ไขรายการเก็บเงิน' : 'สร้างรายการเก็บเงิน')}
      <form class="dlg-body" id="fDue">
        ${d ? '' : `<div class="field"><label>รูปแบบการเก็บ</label>
          <div class="mode-pick">
            <label><input type="radio" name="mode" value="once" checked><span><b>เก็บครั้งเดียว</b><small>เช่น ค่าเสื้อ ค่าบำรุง</small></span></label>
            <label><input type="radio" name="mode" value="weekly"><span><b>เก็บรายสัปดาห์</b><small>ตารางชื่อ × สัปดาห์ เหมือนชีต</small></span></label>
          </div></div>`}
        <div class="field"><label for="du1">ชื่อรายการ</label><input id="du1" name="title" maxlength="150" value="${esc(v.title)}" placeholder="เช่น ค่าเสื้อสภานักเรียน, ค่าบำรุงสภา ภาคเรียนที่ 2" required></div>
        <div class="row2">
          <div class="field"><label for="du2">วันที่เริ่มเก็บ</label><input id="du2" name="date" type="date" value="${v.date}" required></div>
          <div class="field"><label for="du3" id="du3l">${v.mode === 'weekly' ? 'จำนวนเงินต่อคนต่อสัปดาห์ (บาท)' : 'จำนวนเงินต่อคน (บาท)'}</label><input id="du3" name="amount" type="number" min="0" step="0.01" value="${v.amount}" placeholder="ใส่ 0 = ตามสมัครใจ" required></div>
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
    const info = () => {
      $('#duSel').textContent = `(เลือก ${picked().length} คน)`;
      if (f.mode) $('#du3l').textContent = f.mode.value === 'weekly' ? 'จำนวนเงินต่อคนต่อสัปดาห์ (บาท)' : 'จำนวนเงินต่อคน (บาท)';
    };
    f.addEventListener('change', info); info();
    $('#duSearch').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('.member-pick label', f).forEach(l => (l.hidden = q && !l.dataset.q.includes(q))); };
    $('#duAll').onclick = () => { $$('.member-pick label:not([hidden]) input', f).forEach(i => (i.checked = true)); info(); };
    $('#duNone').onclick = () => { $$('input[name=mid]', f).forEach(i => (i.checked = false)); info(); };
    f.onsubmit = (e) => {
      e.preventDefault();
      submitting(f, async () => {
        if (!picked().length) throw new Error('กรุณาเลือกสมาชิกอย่างน้อย 1 คน');
        const r = await SC.authed({ action: 'saveDue', id: d ? d.id : '', title: f.elements.title.value, date: f.date.value, amount: Number(f.amount.value), detail: f.detail.value, memberIds: picked(), mode: f.mode ? f.mode.value : d.mode });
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
    const wk = [-35, -28, -21, -14, -7, 0].map(n => { const t = new Date(); t.setDate(t.getDate() + n - ((t.getDay() + 6) % 7)); return iso(t); });
    const weekly = { id: SC.uid(), title: 'เงินสภารายสัปดาห์', date: wk[0], amount: 5, detail: 'เก็บทุกสัปดาห์ คนละ 5 บาท', memberIds: ids, status: 'open', createdByName: who, mode: 'weekly', weeks: wk };
    dues.unshift(weekly);
    ids.forEach((id, mi) => wk.forEach((w, wi) => {
      if (mi === 7 && wi >= 3) return pay.push({ id: SC.uid(), date: w, dueId: weekly.id, memberId: id, memberName: members[mi].name, amount: 0, note: 'ลาออก', recordedByName: who, recordedAt: now, status: 'exempt', voidReason: '', voidByName: '', period: w });
      if ((mi * 7 + wi * 3) % 11 < 9 - wi) pay.push({ id: SC.uid(), date: w, dueId: weekly.id, memberId: id, memberName: members[mi].name, amount: 5, note: '', recordedByName: who, recordedAt: now, status: 'active', voidReason: '', voidByName: '', period: w });
    }));
    dues.forEach(d => { d.mode = d.mode || 'once'; d.weeks = d.weeks || []; });
    return (db.dues = { dues, pay });
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  ext.dues = (db) => { const x = demoDb(db); return clone({ members: ext.duty(db).members, dues: x.dues.filter(d => d.status !== 'deleted'), payments: x.pay }); };
  ext.saveDue = (db, b, sess) => {
    const u = sess('dues'), x = demoDb(db);
    if (!String(b.title || '').trim()) throw new Error('กรุณาระบุชื่อรายการเก็บเงิน');
    if (!(Number(b.amount) >= 0)) throw new Error('จำนวนเงินต่อคนไม่ถูกต้อง');
    if (!(b.memberIds || []).length) throw new Error('กรุณาเลือกสมาชิกอย่างน้อย 1 คน');
    const v = { title: b.title.trim(), date: b.date, amount: Math.round(Number(b.amount) * 100) / 100, detail: String(b.detail || '').trim(), memberIds: b.memberIds.map(String) };
    if (b.id) { Object.assign(x.dues.find(d => d.id === b.id), v); return { id: b.id }; }
    const id = SC.uid(), mode = b.mode === 'weekly' ? 'weekly' : 'once';
    const t = new Date(b.date); t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    x.dues.push({ id, ...v, status: 'open', createdByName: u.name, mode, weeks: mode === 'weekly' ? [iso(t)] : [] }); return { id };
  };
  ext.setDueStatus = (db, b, sess) => { sess('dues'); demoDb(db).dues.find(d => d.id === b.id).status = b.status === 'closed' ? 'closed' : 'open'; return true; };
  ext.deleteDue = (db, b, sess) => {
    sess('dues'); const x = demoDb(db);
    if (x.pay.some(p => p.dueId === b.id && p.status !== 'void')) throw new Error('รอบนี้มีการรับเงินแล้ว — ยกเลิกรายการรับเงินทั้งหมดก่อน หรือกด “ปิดรอบ” แทน');
    x.dues.find(d => d.id === b.id).status = 'deleted'; return true;
  };
  ext.recordDues = (db, b, sess) => {
    const u = sess('dues'), x = demoDb(db), d = x.dues.find(t => t.id === b.dueId && t.status !== 'deleted');
    if (!d) throw new Error('ไม่พบรอบเก็บเงิน');
    if (d.status === 'closed') throw new Error('รอบนี้ปิดแล้ว — กด “เปิดรอบอีกครั้ง” ก่อนรับเงิน');
    const items = (b.items || []).filter(i => d.memberIds.includes(i.memberId));
    items.forEach(i => { if (!(Number(i.amount) > 0)) throw new Error('จำนวนเงินไม่ถูกต้อง'); });
    const members = ext.duty(db).members;
    items.forEach(i => x.pay.push({ id: SC.uid(), date: b.date, dueId: d.id, memberId: i.memberId, memberName: (members.find(m => m.id === i.memberId) || {}).name || '', amount: Number(i.amount), note: String(i.note || ''), recordedByName: u.name, recordedAt: new Date().toISOString(), status: 'active', voidReason: '', voidByName: '' }));
    return { saved: items.length };
  };
  ext.addDueWeek = (db, b, sess) => {
    sess('dues'); const d = demoDb(db).dues.find(t => t.id === b.id);
    if (d.weeks.includes(b.week)) throw new Error('มีสัปดาห์นี้ในตารางแล้ว');
    d.weeks.push(b.week); d.weeks.sort(); return { weeks: d.weeks };
  };
  ext.removeDueWeek = (db, b, sess) => {
    sess('dues'); const x = demoDb(db), d = x.dues.find(t => t.id === b.id);
    if (x.pay.some(p => p.dueId === d.id && p.period === b.week && p.status === 'active')) throw new Error('สัปดาห์นี้มีคนจ่ายเงินแล้ว — เอาช่องที่จ่ายออกก่อนจึงลบสัปดาห์ได้');
    d.weeks = d.weeks.filter(w => w !== b.week); return { weeks: d.weeks };
  };
  ext.saveDueGrid = (db, b, sess) => {
    const u = sess('dues'), x = demoDb(db), d = x.dues.find(t => t.id === b.dueId);
    if (d.status === 'closed') throw new Error('รายการนี้ปิดแล้ว');
    const now = new Date().toISOString(), members = ext.duty(db).members;
    (b.clear || []).forEach(id => { const p = x.pay.find(t => t.id === id); if (p) Object.assign(p, { status: 'void', voidReason: 'แก้ไขในตาราง', voidByName: u.name }); });
    const taken = (c) => x.pay.some(p => p.dueId === d.id && p.memberId === c.memberId && p.period === c.period && p.status !== 'void');
    const add = (c, o) => { if (!taken(c)) x.pay.push({ id: SC.uid(), dueId: d.id, memberId: c.memberId, memberName: (members.find(m => m.id === c.memberId) || {}).name || '', note: '', recordedByName: u.name, recordedAt: now, voidReason: '', voidByName: '', period: c.period, ...o }); };
    (b.paid || []).forEach(c => add(c, { date: b.date, amount: d.amount, status: 'active' }));
    (b.exempt || []).forEach(c => add(c, { date: c.period, amount: 0, status: 'exempt', note: c.note || 'ยกเว้น' }));
    return true;
  };
  ext.voidDuesPayment = (db, b, sess) => {
    const u = sess('dues'), p = demoDb(db).pay.find(t => t.id === b.id);
    if (!p) throw new Error('ไม่พบรายการ');
    if (p.status === 'void') throw new Error('รายการนี้ถูกยกเลิกแล้ว');
    Object.assign(p, { status: 'void', voidReason: String(b.reason || '').trim(), voidByName: u.name }); return true;
  };
})();
