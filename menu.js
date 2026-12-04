/* เมนูหลัก: จอใหญ่ = แถบเมนูจัดกลุ่ม (กดแล้วมีเมนูย่อย), มือถือ = แถบล่าง 5 ปุ่ม + แผ่นเมนูทั้งหมด
   ต้องโหลดก่อน app.js เพื่อให้ลิงก์ .admin-only และ #nav a พร้อมก่อน app.js เริ่มทำงาน */
(function () {
  const I = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2"/><path d="M8 9h5M8 13h5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    gallery: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
    krathong: '<path d="M3 14h18l-3 5H6z"/><path d="M12 14V7"/><path d="M12 4c1.2 1.2 1.2 2.6 0 3.6-1.2-1-1.2-2.4 0-3.6z"/><path d="M7 14c0-3 2-5 5-5s5 2 5 5"/>',
    finance: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M16 15h2"/>',
    dues: '<circle cx="9" cy="9" r="5"/><path d="M14.5 6.5A5 5 0 1 1 12 18"/><path d="M9 7v4M7.5 9h3"/>',
    duty: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 12.5l2 2 4-4"/>',
    committee: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14c2.8 0 5 2.2 5 5"/>',
    certs: '<circle cx="12" cy="9" r="5"/><path d="M9 13l-2 8 5-3 5 3-2-8"/>',
    vote: '<path d="M4 13h16v7H4z"/><path d="M8 13V5h8v8"/><path d="M10 9l1.5 1.5L14 8"/>',
    feedback: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    members: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8"/><path d="M17 15l1.5 1.5L21 14"/>',
    more: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  };
  const icon = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

  // r = route, t = ชื่อเมนู, d = คำอธิบายสั้น
  const GROUPS = [
    { id: 'news', t: 'ข่าวสาร', items: [
      { r: 'news', t: 'ประกาศ', d: 'ข่าวและประกาศจากสภา' },
      { r: 'calendar', t: 'ปฏิทินงาน', d: 'กิจกรรมและวันสำคัญ' },
      { r: 'gallery', t: 'คลังภาพ', d: 'ภาพกิจกรรม' },
      { r: 'krathong', t: 'ลอยกระทง', d: 'ลอยกระทงออนไลน์' },
    ] },
    { id: 'money', t: 'การเงิน', items: [
      { r: 'finance', t: 'บัญชีสภา', d: 'รายรับ–รายจ่าย โปร่งใส' },
      { r: 'dues', t: 'เก็บเงินสมาชิก', d: 'ตารางเงินสภารายสัปดาห์' },
    ] },
    { id: 'work', t: 'งานสภา', items: [
      { r: 'duty', t: 'เช็คชื่อปฏิบัติงาน', d: 'เวรและยอดชั่วโมง' },
      { r: 'committee', t: 'ทำเนียบ', d: 'คณะกรรมการสภา' },
      { r: 'certs', t: 'เกียรติบัตร', d: 'คลังเกียรติบัตร' },
    ] },
    { id: 'voice', t: 'มีส่วนร่วม', items: [
      { r: 'vote', t: 'โหวต', d: 'ร่วมลงคะแนน' },
      { r: 'feedback', t: 'ความคิดเห็น', d: 'ส่งเรื่องถึงสภา' },
    ] },
  ];
  const ADMIN = { r: 'members', t: 'ผู้ใช้และสิทธิ์', d: 'บัญชีผู้บันทึกและสิทธิ์' };
  const TABS = ['home', 'news', 'finance', 'vote']; // แถบล่างมือถือ (+ ปุ่ม "เมนู")
  const ALL = [{ r: 'home', t: 'หน้าแรก' }, ...GROUPS.flatMap(g => g.items), ADMIN];
  const byR = Object.fromEntries(ALL.map(x => [x.r, x]));
  // ชื่อยาวบนการ์ดเมนูมือถือ: ขึ้นบรรทัดใหม่ตรงคำ ไม่ตัดกลางคำ
  const BREAK = { duty: 'เช็คชื่อ\nปฏิบัติงาน', members: 'ผู้ใช้\nและสิทธิ์' };
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- แถบเมนูจอใหญ่ ---------- */
  const nav = document.getElementById('nav');
  nav.innerHTML = `<a href="#home" data-route="home" class="nav-top">หน้าแรก</a>` + GROUPS.map(g => `
    <div class="nav-group" data-group="${g.id}">
      <button type="button" class="nav-btn" aria-expanded="false" aria-controls="np-${g.id}">${g.t}<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      <div class="nav-panel" id="np-${g.id}">${g.items.map(x => `
        <a href="#${x.r}" data-route="${x.r}">${icon(x.r)}<span><b>${esc(x.t)}</b><small>${esc(x.d)}</small></span></a>`).join('')}
      </div>
    </div>`).join('') + `<a href="#members" data-route="members" class="nav-top admin-only" hidden>ผู้ใช้และสิทธิ์</a>`;

  const closePanels = (except) => nav.querySelectorAll('.nav-group.open').forEach(g => {
    if (g === except) return;
    g.classList.remove('open'); g.querySelector('.nav-btn').setAttribute('aria-expanded', 'false');
  });
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('.nav-btn');
    if (b) {
      const g = b.parentElement;
      // เมาส์ที่ชี้อยู่แล้วเมนูเปิดเอง → กดแล้วให้เปิดค้าง ไม่ใช่ปิด
      const open = g.dataset.hover === '1' ? true : !g.classList.contains('open');
      closePanels(g);
      g.classList.toggle('open', open); b.setAttribute('aria-expanded', String(open));
      if (open && e.detail === 0) g.querySelector('.nav-panel a').focus({ preventScroll: true }); // เปิดด้วยแป้นพิมพ์
    } else if (e.target.closest('a')) closePanels();
  });
  // เมาส์: ชี้แล้วเปิด ไม่ต้องกด
  if (matchMedia('(hover: hover)').matches) nav.querySelectorAll('.nav-group').forEach(g => {
    let t;
    g.addEventListener('mouseenter', () => { clearTimeout(t); g.dataset.hover = '1'; closePanels(g); g.classList.add('open'); g.querySelector('.nav-btn').setAttribute('aria-expanded', 'true'); });
    g.addEventListener('mouseleave', () => { g.dataset.hover = ''; t = setTimeout(() => { g.classList.remove('open'); g.querySelector('.nav-btn').setAttribute('aria-expanded', 'false'); }, 180); });
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#nav')) closePanels(); });
  nav.addEventListener('keydown', (e) => {
    const g = e.target.closest('.nav-group');
    if (e.key === 'Escape' && g) { closePanels(); g.querySelector('.nav-btn').focus(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && g && g.classList.contains('open')) {
      e.preventDefault();
      const links = [...g.querySelectorAll('.nav-panel a')], i = links.indexOf(document.activeElement);
      links[(i + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
    }
  });

  /* ---------- มือถือ: แถบล่าง + แผ่นเมนู ---------- */
  const tabbar = document.createElement('nav');
  tabbar.className = 'tabbar'; tabbar.setAttribute('aria-label', 'เมนูลัด');
  tabbar.innerHTML = TABS.map(r => `<a href="#${r}" data-route="${r}">${icon(r)}<span>${esc(byR[r].t === 'บัญชีสภา' ? 'บัญชี' : byR[r].t)}</span></a>`).join('') +
    `<button type="button" id="tbMore" aria-haspopup="dialog" aria-controls="msheet">${icon('more')}<span>เมนู</span></button>`;
  const sheet = document.createElement('div');
  sheet.className = 'msheet'; sheet.id = 'msheet'; sheet.hidden = true;
  sheet.innerHTML = `<div class="msheet-bg" data-close></div>
    <div class="msheet-card" role="dialog" aria-modal="true" aria-label="เมนูทั้งหมด">
      <div class="msheet-grip" aria-hidden="true"></div>
      <div class="msheet-head"><b>เมนูทั้งหมด</b><button type="button" class="msheet-x" data-close aria-label="ปิดเมนู">✕</button></div>
      <div class="msheet-body">
        <div class="msheet-acct" id="msAcct"></div>
        ${GROUPS.map(g => `<section><h3>${g.t}</h3><div class="mgrid">${g.items.map(tile).join('')}</div></section>`).join('')}
        <section class="admin-only" hidden><h3>ผู้ดูแล</h3><div class="mgrid">${tile(ADMIN)}</div></section>
      </div>
    </div>`;
  function tile(x) { return `<a href="#${x.r}" data-route="${x.r}">${icon(x.r)}<span>${esc(BREAK[x.r] || x.t)}</span></a>`; }
  document.body.append(tabbar, sheet);

  let lastFocus = null;
  function openSheet() {
    lastFocus = document.activeElement;
    renderAcct();
    sheet.hidden = false; document.body.classList.add('sheet-open');
    requestAnimationFrame(() => sheet.classList.add('show'));
    sheet.querySelector('.msheet-x').focus({ preventScroll: true });
  }
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.classList.remove('show'); document.body.classList.remove('sheet-open');
    setTimeout(() => { sheet.hidden = true; }, 200);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  document.getElementById('tbMore').onclick = openSheet;
  sheet.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target.closest('a')) closeSheet();
    const act = e.target.closest('[data-act]');
    if (act) { closeSheet(); const b = document.getElementById(act.dataset.act); if (b) b.click(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  // ส่วนบัญชีผู้ใช้ในแผ่นเมนู ใช้ปุ่มเดิมใน #authBox (เข้าสู่ระบบ / เปลี่ยนรหัส / ออก)
  function renderAcct() {
    const box = document.getElementById('msAcct'), chip = document.querySelector('#authBox .user-chip');
    box.innerHTML = chip
      ? `<div class="acct-who">${chip.innerHTML}</div><button class="btn btn-ghost btn-sm" data-act="btnPw">เปลี่ยนรหัสผ่าน</button><button class="btn btn-ghost btn-sm" data-act="btnLogout">ออกจากระบบ</button>`
      : `<span class="hint">สำหรับกรรมการสภาที่ได้รับสิทธิ์บันทึกข้อมูล</span><button class="btn btn-gold btn-sm" data-act="btnLogin">เข้าสู่ระบบ</button>`;
  }

  /* ---------- ไฮไลต์เมนูของหน้าปัจจุบัน ---------- */
  function mark() {
    const r = (location.hash || '#home').slice(1).split('/')[0] || 'home';
    document.querySelectorAll('#nav a, .tabbar a, .msheet a').forEach(a => {
      const on = a.dataset.route === r;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    nav.querySelectorAll('.nav-group').forEach(g => g.querySelector('.nav-btn').classList.toggle('on', !!g.querySelector('a.on')));
    // อยู่ในหน้าที่ไม่มีบนแถบล่าง → ไฮไลต์ปุ่ม "เมนู"
    document.getElementById('tbMore').classList.toggle('on', !!byR[r] && !TABS.includes(r));
    closePanels(); closeSheet();
  }
  window.addEventListener('hashchange', mark);
  // app.js สลับคลาส .on ของ #nav a เองด้วย — เรียกซ้ำหลัง app.js เพื่อให้ปุ่มกลุ่มถูกต้อง
  document.addEventListener('DOMContentLoaded', mark);
  mark();
})();
