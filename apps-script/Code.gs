/**
 * ระบบบัญชีสภานักเรียน โรงเรียนวังจันทร์วิทยา — ส่วนหลังบ้าน (Google Apps Script + Google Sheets)
 *
 * วิธีติดตั้ง (ดูละเอียดใน README.md):
 *   1) สร้าง Google Sheet ใหม่ > ส่วนขยาย > Apps Script > วางโค้ดนี้ทั้งหมด
 *   2) แก้ ADMIN_INITIAL_PASSWORD ด้านล่าง แล้วกดรันฟังก์ชัน setup หนึ่งครั้ง
 *   3) ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป
 *      ดำเนินการในฐานะ: ฉัน / ผู้มีสิทธิ์เข้าถึง: ทุกคน  แล้วนำ URL ไปใส่ใน config.js
 */

const ADMIN_USERNAME = 'admin';
const ADMIN_NAME = 'ผู้ดูแลระบบ';
const ADMIN_INITIAL_PASSWORD = 'ChangeMe-2569'; // แก้ก่อนรัน setup และเปลี่ยนอีกครั้งบนหน้าเว็บ

// ID ของ Google Sheet ที่เก็บข้อมูล (เว้นว่างถ้าสคริปต์ผูกกับชีตอยู่แล้ว)
const SPREADSHEET_ID = '';
const ss_ = () => SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActive();

const SHEET_TX = 'Transactions';
const SHEET_USERS = 'Users';
const SESSION_SECONDS = 6 * 60 * 60;
const MAX_FAILED_LOGINS = 5;
const LOCK_SECONDS = 10 * 60;

const SHEET_MEMBERS = 'Members';
const SHEET_DUTIES = 'Duties';
const SHEET_ATT = 'Attendance';
const SHEET_EVENTS = 'Events';
const SHEET_POLLS = 'Polls';
const SHEET_VOTES = 'Votes';
const SHEET_VOTERS = 'Voters';
const SHEET_CODES = 'VoteCodes';
const SHEET_FEEDBACK = 'Feedback';
const SHEET_PHOTOS = 'Photos';
const SHEET_ADVISORS = 'Advisors';
const SHEET_ALBUMS = 'Albums';
const SHEET_GPHOTOS = 'GalleryPhotos';
const SHEET_CERT_EVENTS = 'CertEvents';
const SHEET_CERTS = 'CertFiles';
const SHEET_NEWS = 'News';
const SHEET_KRATHONG = 'Krathongs';
const SHEET_DUES = 'Dues';
const SHEET_DUES_PAY = 'DuesPayments';

const TX_HEADERS = ['id', 'no', 'date', 'type', 'amount', 'source', 'detail',
  'recorderUsername', 'recorderName', 'createdAt', 'status', 'voidReason', 'voidByName', 'voidAt'];
// perms: สิทธิ์คั่นด้วยจุลภาค finance = บันทึกบัญชี, dues = เก็บเงินสมาชิก, attendance = หัวหน้าเช็คชื่อ,
// calendar = บันทึกปฏิทินงาน (ประธานนักเรียน/ครู), feedback = ตอบรับความคิดเห็น, gallery = คลังภาพ,
// certs = คลังเกียรติบัตร, news = ประกาศข่าว — admin ได้ทุกสิทธิ์
const USER_HEADERS = ['username', 'name', 'position', 'role', 'salt', 'hash', 'active', 'createdAt', 'perms'];
const MEMBER_HEADERS = ['id', 'name', 'classroom', 'position', 'active', 'createdAt', 'studentId'];
const DUTY_HEADERS = ['id', 'title', 'detail', 'startDate', 'endDate', 'days', 'timeStart', 'timeEnd',
  'mode', 'memberIds', 'status', 'createdByName', 'createdAt', 'updatedAt', 'doneAt', 'doneByName'];
const ATT_HEADERS = ['dutyId', 'date', 'memberId', 'status', 'note', 'checkedByName', 'checkedAt'];
const ATT_STATUSES = ['present', 'late', 'leave', 'absent'];
const EVENT_HEADERS = ['id', 'title', 'detail', 'date', 'endDate', 'timeStart', 'timeEnd', 'location', 'category',
  'status', 'createdByName', 'createdAt', 'updatedByName', 'updatedAt'];
const EVENT_CATEGORIES = ['meeting', 'activity', 'work', 'special', 'other'];
// voterMode: device = ทุกคน 1 ครั้งต่อเครื่อง, member = สมาชิกสภายืนยันด้วยเลขประจำตัว, code = รหัสโหวตใช้ครั้งเดียว
// showResults: live = เห็นผลระหว่างโหวต, closed = เห็นผลเมื่อปิดโหวต · status: draft | open | closed | deleted
const POLL_HEADERS = ['id', 'title', 'detail', 'options', 'maxChoices', 'voterMode', 'showResults', 'status', 'closeAt',
  'createdByName', 'createdAt', 'updatedAt'];
const POLL_MODES = ['device', 'member', 'code'];
// ผลโหวต (Votes) กับรายชื่อผู้ที่โหวตแล้ว (Voters) แยกชีตกัน จึงไม่ผูกว่าใครเลือกอะไร
const VOTE_HEADERS = ['pollId', 'choices', 'votedDate'];
const VOTER_HEADERS = ['pollId', 'voterKey', 'votedAt'];
const CODE_HEADERS = ['pollId', 'code', 'used', 'usedAt', 'createdAt'];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// รับฟังความคิดเห็น: ชื่อ/ชั้น/ช่องทางติดต่อของผู้ส่ง เห็นเฉพาะผู้มีสิทธิ์ feedback ไม่แสดงสาธารณะ
const FEEDBACK_HEADERS = ['id', 'code', 'category', 'subject', 'detail', 'name', 'classroom', 'contact', 'status',
  'reply', 'repliedByName', 'repliedAt', 'public', 'createdAt', 'updatedAt'];
const FEEDBACK_CATEGORIES = ['suggest', 'complain', 'praise', 'question', 'other'];
const FEEDBACK_STATUSES = ['new', 'progress', 'done', 'rejected'];
const FEEDBACK_PER_HOUR = 5;
// รูปกรรมการ: เว็บย่อเป็นรูปจัตุรัสเล็กแล้วส่งมาเป็น data URL เก็บในชีต (ช่องละไม่เกิน 50,000 ตัวอักษร)
const PHOTO_HEADERS = ['memberId', 'data', 'updatedByName', 'updatedAt'];
const PHOTO_MAX = 45000;
// คลังภาพ: ไฟล์รูปเก็บใน Google Drive (คลังภาพสภานักเรียน / ปี พ.ศ. / วันที่ ชื่อกิจกรรม) ส่วนชีตเก็บรูปย่อไว้แสดงเร็ว
const ALBUM_HEADERS = ['id', 'title', 'date', 'detail', 'folderId', 'status', 'createdByName', 'createdAt', 'updatedAt', 'coverId'];
const GPHOTO_HEADERS = ['id', 'albumId', 'fileId', 'thumb', 'public', 'createdByName', 'createdAt'];
const GALLERY_ROOT_NAME = 'คลังภาพสภานักเรียน';
const GALLERY_MAX_BYTES = 8 * 1024 * 1024;
// คลังเกียรติบัตร: จัดเป็นงาน/กิจกรรม — ไฟล์ PDF/รูปเก็บใน Drive (คลังเกียรติบัตรสภานักเรียน / ปี พ.ศ. / วันที่ ชื่องาน)
const CERT_EVENT_HEADERS = ['id', 'title', 'date', 'issuer', 'category', 'detail', 'folderId', 'status', 'createdByName', 'createdAt', 'updatedAt'];
const CERT_HEADERS = ['id', 'eventId', 'recipient', 'fileId', 'mime', 'thumb', 'public', 'createdByName', 'createdAt'];
const CERT_CATEGORIES = ['award', 'join', 'thanks', 'other'];
const CERT_ROOT_NAME = 'คลังเกียรติบัตรสภานักเรียน';
const CERT_MAX_BYTES = 10 * 1024 * 1024;
// ประกาศ/ข่าวประชาสัมพันธ์: รูปประกอบเก็บใน Drive (ประกาศสภานักเรียน / ปี พ.ศ.) ชีตเก็บรูปย่อไว้แสดงเร็ว
const NEWS_HEADERS = ['id', 'title', 'body', 'category', 'pinned', 'link', 'showUntil', 'imageFileId', 'thumb', 'public', 'status',
  'createdByName', 'createdAt', 'updatedAt'];
const NEWS_CATEGORIES = ['general', 'event', 'urgent', 'recruit'];
const NEWS_ROOT_NAME = 'ประกาศสภานักเรียน';
// ลอยกระทงออนไลน์: ทุกคนลอยได้โดยไม่ต้องเข้าสู่ระบบ (จำกัดต่อเครื่อง) ผู้ดูแลซ่อนกระทงที่ไม่เหมาะสมได้
// number = เลขประจำตัวนักเรียน 5 หลัก เก็บไว้ให้ผู้ดูแลเท่านั้น ไม่ส่งออกให้คนทั่วไป
const KRATHONG_HEADERS = ['id', 'base', 'petal', 'flower', 'deco', 'number', 'wish', 'name', 'showWish', 'deviceId', 'status', 'createdAt', 'classroom'];
const KRATHONG_BASES = ['leaf', 'bread', 'lotus', 'coconut'];
const KRATHONG_LIMIT = 5; // ต่อเครื่องต่อชั่วโมง
// ครูที่ปรึกษา: แยกจากรายชื่อนักเรียน (ไม่เข้าระบบเช็คชื่อ) แสดงบนสุดของทำเนียบ
// เก็บเงินสมาชิก: Dues = รอบเก็บเงิน, DuesPayments = ทุกการรับเงินในตารางเดียว มีคอลัมน์วันที่ (อ่านในชีตได้เลย)
// mode: once = เก็บครั้งเดียว, weekly = เก็บรายสัปดาห์ (weeks = วันแรกของแต่ละสัปดาห์ คั่นด้วยจุลภาค)
const DUES_HEADERS = ['id', 'title', 'date', 'amount', 'detail', 'memberIds', 'status', 'createdByName', 'createdAt', 'updatedAt', 'mode', 'weeks'];
const DUES_PAY_HEADERS = ['id', 'date', 'dueId', 'dueTitle', 'memberId', 'studentId', 'memberName', 'classroom', 'amount', 'note',
  'recordedByName', 'recordedAt', 'status', 'voidReason', 'voidByName', 'voidAt', 'period'];
// status: active = รับเงินแล้ว, exempt = ยกเว้นสัปดาห์นั้น (เช่น ลาออก), void = ยกเลิก

const ADVISOR_HEADERS = ['id', 'name', 'position', 'sort', 'active', 'updatedByName', 'updatedAt'];

/* ---------- ติดตั้งครั้งแรก (รันซ้ำได้ ไม่ลบข้อมูลเดิม) ---------- */
function setup() {
  // โค้ดนี้เผยแพร่สาธารณะ จึงห้ามติดตั้งด้วยรหัสตัวอย่าง
  if (ADMIN_INITIAL_PASSWORD === 'ChangeMe-2569' || ADMIN_INITIAL_PASSWORD.length < 8) {
    throw new Error('กรุณาแก้ ADMIN_INITIAL_PASSWORD เป็นรหัสของคุณเอง (อย่างน้อย 8 ตัว) ก่อนรัน setup');
  }
  const ss = ss_();
  const ensure = (name, headers, plainText) => {
    const s = ss.getSheetByName(name) || ss.insertSheet(name);
    if (plainText) s.getRange('A:Z').setNumberFormat('@'); // กันชีตแปลงวันที่/เวลาเป็นรูปแบบอื่น
    s.getRange(1, 1, 1, headers.length).setValues([headers]);
    s.setFrozenRows(1);
    return s;
  };
  ensure(SHEET_TX, TX_HEADERS);
  const users = ensure(SHEET_USERS, USER_HEADERS);
  ensure(SHEET_MEMBERS, MEMBER_HEADERS, true);
  ensure(SHEET_DUTIES, DUTY_HEADERS, true);
  ensure(SHEET_ATT, ATT_HEADERS, true);
  ensure(SHEET_EVENTS, EVENT_HEADERS, true);
  ensure(SHEET_POLLS, POLL_HEADERS, true);
  ensure(SHEET_VOTES, VOTE_HEADERS, true);
  ensure(SHEET_VOTERS, VOTER_HEADERS, true);
  ensure(SHEET_CODES, CODE_HEADERS, true);
  ensure(SHEET_FEEDBACK, FEEDBACK_HEADERS, true);
  ensure(SHEET_PHOTOS, PHOTO_HEADERS, true);
  ensure(SHEET_ADVISORS, ADVISOR_HEADERS, true);
  ensure(SHEET_ALBUMS, ALBUM_HEADERS, true);
  ensure(SHEET_GPHOTOS, GPHOTO_HEADERS, true);
  ensure(SHEET_CERT_EVENTS, CERT_EVENT_HEADERS, true);
  ensure(SHEET_CERTS, CERT_HEADERS, true);
  // ชีตรุ่นแรก (ยังไม่เคยมีข้อมูล) ถูกแทนด้วย CertEvents + CertFiles
  const oldCerts = ss.getSheetByName('Certificates');
  if (oldCerts && oldCerts.getLastRow() <= 1) ss.deleteSheet(oldCerts);
  galleryRoot_(); // สร้างโฟลเดอร์คลังภาพใน Drive (ครั้งแรกจะขอสิทธิ์เข้าถึง Drive)
  certRoot_();
  ensure(SHEET_NEWS, NEWS_HEADERS, true);
  ensure(SHEET_KRATHONG, KRATHONG_HEADERS, true);
  ensure(SHEET_DUES, DUES_HEADERS, true);
  ensure(SHEET_DUES_PAY, DUES_PAY_HEADERS, true);
  newsRoot_();
  if (!findUser_(ADMIN_USERNAME)) {
    const salt = Utilities.getUuid();
    users.appendRow([ADMIN_USERNAME, ADMIN_NAME, 'ผู้ดูแลระบบ', 'admin', salt,
      hash_(salt, ADMIN_INITIAL_PASSWORD), true, new Date(), '']);
  }
  Logger.log('ติดตั้งเรียบร้อย ผู้ใช้เริ่มต้น: ' + ADMIN_USERNAME);
}

/* ---------- จุดรับคำขอ ---------- */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'list';
  try {
    if (action === 'list') return json_({ ok: true, data: listTransactions_() });
    if (action === 'duty') return json_({ ok: true, data: getDutyData_() });
    if (action === 'events') return json_({ ok: true, data: listEvents_() });
    if (action === 'polls') return json_({ ok: true, data: listPolls_(false) });
    if (action === 'feedback') return json_({ ok: true, data: publicFeedback_() });
    if (action === 'photos') return json_({ ok: true, data: listPhotos_() });
    if (action === 'advisors') return json_({ ok: true, data: listAdvisors_() });
    if (action === 'albums') return json_({ ok: true, data: listAlbums_() });
    if (action === 'album') return json_({ ok: true, data: getAlbum_(e.parameter.id) });
    if (action === 'gphoto') return json_({ ok: true, data: galleryPhotoData_(e.parameter.id) });
    if (action === 'krathongs') return json_({ ok: true, data: listKrathongs_() });
    if (action === 'krathongStatus') return json_({ ok: true, data: krathongStatus_() });
    if (action === 'dues') return json_({ ok: true, data: listDues_() });
    if (action === 'news') return json_({ ok: true, data: listNews_() });
    if (action === 'newsImage') return json_({ ok: true, data: newsImageData_(e.parameter.id) });
    if (action === 'certEvents') return json_({ ok: true, data: listCertEvents_() });
    if (action === 'certEvent') return json_({ ok: true, data: getCertEvent_(e.parameter.id) });
    if (action === 'certFile') return json_({ ok: true, data: certFileData_(e.parameter.id) });
    return json_({ ok: false, error: 'ไม่รู้จักคำสั่ง' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const handlers = {
      login: login_, logout: logout_, addTransaction: addTransaction_, voidTransaction: voidTransaction_,
      changePassword: changePassword_, listUsers: listUsers_, addUser: addUser_,
      resetPassword: resetPassword_, setUserActive: setUserActive_, setUserPerms: setUserPerms_,
      saveMember: saveMember_, bulkAddMembers: bulkAddMembers_, setMemberActive: setMemberActive_,
      saveDuty: saveDuty_, setDutyDone: setDutyDone_, deleteDuty: deleteDuty_, saveAttendance: saveAttendance_,
      saveEvent: saveEvent_, deleteEvent: deleteEvent_,
      vote: vote_, adminPolls: adminPolls_, savePoll: savePoll_, setPollStatus: setPollStatus_, deletePoll: deletePoll_,
      genVoteCodes: genVoteCodes_, listVoteCodes: listVoteCodes_,
      setMemberPhoto: setMemberPhoto_, saveAdvisor: saveAdvisor_, deleteAdvisor: deleteAdvisor_,
      submitFeedback: submitFeedback_, trackFeedback: trackFeedback_, listFeedback: listFeedback_, updateFeedback: updateFeedback_,
      saveAlbum: saveAlbum_, deleteAlbum: deleteAlbum_, uploadGalleryPhoto: uploadGalleryPhoto_,
      deleteGalleryPhoto: deleteGalleryPhoto_, syncAlbum: syncAlbum_, setGalleryThumb: setGalleryThumb_, setAlbumCover: setAlbumCover_,
      saveCertEvent: saveCertEvent_, deleteCertEvent: deleteCertEvent_,
      saveNews: saveNews_, deleteNews: deleteNews_,
      floatKrathong: floatKrathong_, hideKrathong: hideKrathong_, adminKrathongs: adminKrathongs_, deleteKrathong: deleteKrathong_,
      setKrathongOpen: setKrathongOpen_,
      saveDue: saveDue_, setDueStatus: setDueStatus_, addDueWeek: addDueWeek_, removeDueWeek: removeDueWeek_, saveDueGrid: saveDueGrid_, deleteDue: deleteDue_, recordDues: recordDues_, voidDuesPayment: voidDuesPayment_,
      uploadCert: uploadCert_, updateCert: updateCert_, deleteCert: deleteCert_,
    };
    const fn = handlers[body.action];
    if (!fn) throw new Error('ไม่รู้จักคำสั่ง');
    return json_({ ok: true, data: fn(body) });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/* ---------- บัญชี ---------- */
function listTransactions_() {
  const rows = readRows_(SHEET_TX, TX_HEADERS);
  return rows.map(r => ({
    id: r.id, no: r.no, date: toIsoDate_(r.date), type: r.type, amount: Number(r.amount),
    source: r.source, detail: r.detail, recorderName: r.recorderName,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : '',
    status: r.status || 'active', voidReason: r.voidReason, voidByName: r.voidByName,
    voidAt: r.voidAt ? new Date(r.voidAt).toISOString() : '',
  }));
}

function balance_() {
  return readRows_(SHEET_TX, TX_HEADERS)
    .filter(r => r.status !== 'void')
    .reduce((s, r) => s + (r.type === 'in' ? 1 : -1) * Number(r.amount), 0);
}

function addTransaction_(b) {
  const user = requireSession_(b.token, 'finance');
  const type = b.type === 'out' ? 'out' : b.type === 'in' ? 'in' : null;
  if (!type) throw new Error('ประเภทรายการไม่ถูกต้อง');
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!(amount > 0) || amount > 10000000) throw new Error('จำนวนเงินไม่ถูกต้อง');
  const source = clean_(b.source, 200);
  if (!source) throw new Error(type === 'in' ? 'กรุณาระบุว่าเงินมาจากไหน' : 'กรุณาระบุว่าจ่ายให้ใคร/ใช้ทำอะไร');
  const detail = clean_(b.detail, 1000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) throw new Error('วันที่ไม่ถูกต้อง');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (type === 'out' && amount > balance_() + 1e-9) {
      throw new Error('ยอดเงินคงเหลือไม่พอสำหรับการถอน');
    }
    const sheet = sheet_(SHEET_TX);
    const count = Math.max(sheet.getLastRow() - 1, 0);
    const no = (type === 'in' ? 'IN-' : 'OUT-') + String(count + 1).padStart(5, '0');
    const row = {
      id: Utilities.getUuid(), no, date: b.date, type, amount, source, detail,
      recorderUsername: user.username, recorderName: user.name, createdAt: new Date(),
      status: 'active', voidReason: '', voidByName: '', voidAt: '',
    };
    sheet.appendRow(TX_HEADERS.map(h => row[h]));
    sheet.getRange(sheet.getLastRow(), 3).setNumberFormat('@').setValue(b.date);
    return { id: row.id, no };
  } finally {
    lock.releaseLock();
  }
}

function voidTransaction_(b) {
  const user = requireSession_(b.token, true);
  const reason = clean_(b.reason, 300);
  if (!reason) throw new Error('กรุณาระบุเหตุผลการยกเลิก');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_(SHEET_TX);
    const ids = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 1).getValues().map(r => r[0]);
    const idx = ids.indexOf(b.id);
    if (idx < 0) throw new Error('ไม่พบรายการ');
    const rowNum = idx + 2;
    const statusCol = TX_HEADERS.indexOf('status') + 1;
    if (sheet.getRange(rowNum, statusCol).getValue() === 'void') throw new Error('รายการนี้ถูกยกเลิกแล้ว');
    sheet.getRange(rowNum, statusCol, 1, 4).setValues([['void', reason, user.name, new Date()]]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- ผู้ใช้และการเข้าสู่ระบบ ---------- */
function login_(b) {
  const username = String(b.username || '').trim().toLowerCase();
  const cache = CacheService.getScriptCache();
  const failKey = 'fail_' + username;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= MAX_FAILED_LOGINS) throw new Error('ใส่รหัสผิดหลายครั้ง กรุณารอ 10 นาทีแล้วลองใหม่');
  const found = findUser_(username);
  if (!found || found.user.active !== true || hash_(found.user.salt, String(b.password || '')) !== found.user.hash) {
    cache.put(failKey, String(fails + 1), LOCK_SECONDS);
    throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }
  cache.remove(failKey);
  const token = Utilities.getUuid() + Utilities.getUuid();
  const profile = { username, name: found.user.name, position: found.user.position, role: found.user.role, perms: permsOf_(found.user) };
  cache.put('s_' + token, JSON.stringify(profile), SESSION_SECONDS);
  return Object.assign({ token }, profile);
}

function logout_(b) {
  CacheService.getScriptCache().remove('s_' + b.token);
  return true;
}

function changePassword_(b) {
  const user = requireSession_(b.token);
  const found = findUser_(user.username);
  if (hash_(found.user.salt, String(b.oldPassword || '')) !== found.user.hash) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  setPassword_(found.row, b.newPassword);
  return true;
}

function listUsers_(b) {
  requireSession_(b.token, true);
  return readRows_(SHEET_USERS, USER_HEADERS).map(u => ({
    username: u.username, name: u.name, position: u.position, role: u.role, active: u.active === true, perms: permsOf_(u),
  }));
}

function addUser_(b) {
  requireSession_(b.token, true);
  const username = String(b.username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Error('ชื่อผู้ใช้ต้องเป็น a-z, 0-9, . _ - ยาว 3–30 ตัว');
  if (findUser_(username)) throw new Error('มีชื่อผู้ใช้นี้แล้ว');
  const name = clean_(b.name, 100);
  if (!name) throw new Error('กรุณาระบุชื่อ-สกุล');
  checkPassword_(b.password);
  const salt = Utilities.getUuid();
  sheet_(SHEET_USERS).appendRow([username, name, clean_(b.position, 100), b.role === 'admin' ? 'admin' : 'member',
    salt, hash_(salt, b.password), true, new Date(), cleanPerms_(b.perms)]);
  return true;
}

function setUserPerms_(b) {
  const me = requireSession_(b.token, 'admin');
  const found = findUser_(String(b.username || '').toLowerCase());
  if (!found) throw new Error('ไม่พบผู้ใช้');
  const role = b.role === 'admin' ? 'admin' : 'member';
  if (found.user.username === me.username && role !== 'admin') throw new Error('ลดสิทธิ์ผู้ดูแลของตัวเองไม่ได้');
  const s = sheet_(SHEET_USERS);
  s.getRange(found.row, USER_HEADERS.indexOf('role') + 1).setValue(role);
  s.getRange(found.row, USER_HEADERS.indexOf('perms') + 1).setValue(cleanPerms_(b.perms));
  return true;
}

function resetPassword_(b) {
  requireSession_(b.token, true);
  const found = findUser_(String(b.username || '').toLowerCase());
  if (!found) throw new Error('ไม่พบผู้ใช้');
  setPassword_(found.row, b.newPassword);
  return true;
}

function setUserActive_(b) {
  const me = requireSession_(b.token, true);
  const found = findUser_(String(b.username || '').toLowerCase());
  if (!found) throw new Error('ไม่พบผู้ใช้');
  if (found.user.username === me.username) throw new Error('ปิดบัญชีของตัวเองไม่ได้');
  sheet_(SHEET_USERS).getRange(found.row, USER_HEADERS.indexOf('active') + 1).setValue(b.active === true);
  return true;
}

/* ---------- ตัวช่วย ---------- */
// need: true หรือ 'admin' = เฉพาะผู้ดูแล, 'finance' / 'attendance' = ต้องมีสิทธิ์นั้น
function requireSession_(token, need) {
  const raw = token && CacheService.getScriptCache().get('s_' + token);
  if (!raw) throw new Error('SESSION_EXPIRED');
  const user = JSON.parse(raw);
  const found = findUser_(user.username);
  if (!found || found.user.active !== true) throw new Error('บัญชีนี้ถูกปิดใช้งาน');
  const req = need === true ? 'admin' : need;
  if (req && !hasPerm_(found.user, req)) {
    throw new Error(req === 'admin' ? 'เฉพาะผู้ดูแลระบบเท่านั้น' : 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้');
  }
  return { username: user.username, name: found.user.name, role: found.user.role };
}

// ผู้ใช้เก่าที่ยังไม่มีคอลัมน์ perms และเป็น member ถือว่าบันทึกบัญชีได้ตามเดิม
function permsOf_(u) {
  if (u.role === 'admin') return ['finance', 'dues', 'attendance', 'calendar', 'feedback', 'gallery', 'certs', 'news'];
  const p = String(u.perms || '').trim();
  return p ? p.split(',').filter(x => x) : ['finance'];
}

function hasPerm_(u, need) {
  if (u.role === 'admin') return true;
  return need !== 'admin' && permsOf_(u).indexOf(need) >= 0;
}

function cleanPerms_(perms) {
  const list = (Array.isArray(perms) ? perms : []).filter(p => ['finance', 'dues', 'attendance', 'calendar', 'feedback', 'gallery', 'certs', 'news'].indexOf(p) >= 0);
  return list.length ? list.join(',') : 'none';
}

function setPassword_(rowNum, password) {
  checkPassword_(password);
  const salt = Utilities.getUuid();
  sheet_(SHEET_USERS).getRange(rowNum, USER_HEADERS.indexOf('salt') + 1, 1, 2).setValues([[salt, hash_(salt, password)]]);
}

function checkPassword_(p) {
  if (typeof p !== 'string' || p.length < 6) throw new Error('รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร');
}

function findUser_(username) {
  const rows = readRows_(SHEET_USERS, USER_HEADERS);
  const i = rows.findIndex(u => String(u.username).toLowerCase() === username);
  return i < 0 ? null : { user: rows[i], row: i + 2 };
}

function hash_(salt, password) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + password, Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

// ตัดความยาวและกันข้อความที่ขึ้นต้นด้วย = + - @ ไม่ให้ชีตตีความเป็นสูตร
function clean_(v, max) {
  let s = String(v == null ? '' : v).trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function sheet_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw new Error('ยังไม่ได้รัน setup');
  return s;
}

function readRows_(name, headers) {
  const s = sheet_(name);
  if (s.getLastRow() < 2) return [];
  const range = s.getRange(2, 1, s.getLastRow() - 1, headers.length);
  // ชีตแปลง "08:00" เป็นค่าเวลา (วันที่ 1899-12-30) เอง — อ่านคอลัมน์เวลาจากข้อความที่แสดงแทน
  const timeCols = headers.map((h, i) => /^time(Start|End)$/.test(h) ? i : -1).filter(i => i >= 0);
  const shown = timeCols.length ? range.getDisplayValues() : null;
  return range.getValues().map((r, k) => {
    timeCols.forEach(i => { r[i] = hhmm_(shown[k][i]) || (r[i] instanceof Date ? Utilities.formatDate(r[i], s.getParent().getSpreadsheetTimeZone(), 'HH:mm') : ''); });
    return Object.fromEntries(headers.map((h, i) => [h, r[i]]));
  });
}

function hhmm_(v) {
  const m = String(v).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
  if (!m) return '';
  let h = Number(m[1]);
  if (m[3] && /p/i.test(m[3]) && h < 12) h += 12;
  if (m[3] && /a/i.test(m[3]) && h === 12) h = 0;
  return String(h).padStart(2, '0') + ':' + m[2];
}

// ใส่ ' นำหน้าให้ชีตเก็บเวลาเป็นข้อความ ไม่แปลงเป็นวันที่
const timeCell_ = (t) => t ? "'" + t : '';

function toIsoDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- เช็คชื่อปฏิบัติงาน ---------- */
function getDutyData_() {
  const members = readRows_(SHEET_MEMBERS, MEMBER_HEADERS).map(m => ({
    id: str_(m.id), name: str_(m.name), classroom: str_(m.classroom), position: str_(m.position), active: str_(m.active) !== 'false',
    studentId: str_(m.studentId),
  }));
  const duties = readRows_(SHEET_DUTIES, DUTY_HEADERS).filter(d => d.status !== 'deleted').map(dutyOut_);
  const attendance = readRows_(SHEET_ATT, ATT_HEADERS).map(a => ({
    dutyId: str_(a.dutyId), date: str_(a.date), memberId: str_(a.memberId), status: str_(a.status),
    note: str_(a.note), checkedByName: str_(a.checkedByName), checkedAt: str_(a.checkedAt),
  }));
  return { members, duties, attendance };
}

function dutyOut_(d) {
  return {
    id: str_(d.id), title: str_(d.title), detail: str_(d.detail), startDate: str_(d.startDate), endDate: str_(d.endDate),
    days: str_(d.days).split(',').filter(x => x !== '').map(Number), timeStart: str_(d.timeStart), timeEnd: str_(d.timeEnd),
    mode: str_(d.mode) || 'daily', memberIds: str_(d.memberIds).split(',').filter(x => x),
    createdByName: str_(d.createdByName), createdAt: str_(d.createdAt),
    status: str_(d.status) === 'done' ? 'done' : 'active', doneAt: str_(d.doneAt), doneByName: str_(d.doneByName),
  };
}

function saveMember_(b) {
  requireSession_(b.token, 'attendance');
  const m = memberIn_(b);
  checkStudentIds_([m], b.id);
  const sheet = sheet_(SHEET_MEMBERS);
  if (b.id) {
    const row = findRow_(SHEET_MEMBERS, b.id);
    sheet.getRange(row, 2, 1, 3).setValues([[m.name, m.classroom, m.position]]);
    sheet.getRange(row, MEMBER_HEADERS.indexOf('studentId') + 1).setValue(m.studentId);
    return { id: b.id };
  }
  const id = Utilities.getUuid();
  sheet.appendRow([id, m.name, m.classroom, m.position, 'true', new Date().toISOString(), m.studentId]);
  return { id };
}

function bulkAddMembers_(b) {
  requireSession_(b.token, 'attendance');
  const lines = Array.isArray(b.members) ? b.members.slice(0, 300) : [];
  const now = new Date().toISOString();
  const list = lines.map(memberIn_);
  checkStudentIds_(list, '');
  const rows = list.map(m => [Utilities.getUuid(), m.name, m.classroom, m.position, 'true', now, m.studentId]);
  if (!rows.length) throw new Error('ไม่มีรายชื่อที่จะเพิ่ม');
  const sheet = sheet_(SHEET_MEMBERS);
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, MEMBER_HEADERS.length).setValues(rows);
  return { added: rows.length };
}

function memberIn_(m) {
  const name = clean_(m.name, 100);
  if (!name) throw new Error('กรุณาระบุชื่อ-สกุล');
  const studentId = String(m.studentId == null ? '' : m.studentId).trim();
  if (!/^[0-9A-Za-z-]{0,15}$/.test(studentId)) throw new Error('เลขประจำตัวนักเรียนไม่ถูกต้อง: ' + studentId);
  return { name, classroom: clean_(m.classroom, 30), position: clean_(m.position, 100), studentId };
}

// เลขประจำตัวต้องไม่ซ้ำกับสมาชิกคนอื่น (เว้นว่างได้)
function checkStudentIds_(list, selfId) {
  const taken = {};
  readRows_(SHEET_MEMBERS, MEMBER_HEADERS).forEach(r => {
    if (str_(r.studentId) && str_(r.id) !== String(selfId || '')) taken[str_(r.studentId)] = str_(r.name);
  });
  list.forEach(m => {
    if (!m.studentId) return;
    if (taken[m.studentId]) throw new Error('เลขประจำตัว ' + m.studentId + ' ซ้ำกับ ' + taken[m.studentId]);
    taken[m.studentId] = m.name;
  });
}

function setMemberActive_(b) {
  requireSession_(b.token, 'attendance');
  const row = findRow_(SHEET_MEMBERS, b.id);
  sheet_(SHEET_MEMBERS).getRange(row, MEMBER_HEADERS.indexOf('active') + 1).setValue(b.active === true ? 'true' : 'false');
  return true;
}

function saveDuty_(b) {
  const user = requireSession_(b.token, 'attendance');
  const title = clean_(b.title, 150);
  if (!title) throw new Error('กรุณาระบุชื่องาน');
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(b.startDate) || !re.test(b.endDate) || b.endDate < b.startDate) throw new Error('ช่วงวันที่ไม่ถูกต้อง');
  if ((new Date(b.endDate) - new Date(b.startDate)) / 864e5 > 400) throw new Error('ช่วงงานยาวเกิน 1 ปี');
  const days = (Array.isArray(b.days) ? b.days : []).map(Number).filter(n => n >= 0 && n <= 6);
  if (!days.length) throw new Error('กรุณาเลือกวันปฏิบัติงานอย่างน้อย 1 วัน');
  const t = /^(\d{2}:\d{2})?$/;
  if (!t.test(b.timeStart || '') || !t.test(b.timeEnd || '')) throw new Error('เวลาไม่ถูกต้อง');
  const memberIds = (Array.isArray(b.memberIds) ? b.memberIds : []).map(String);
  if (!memberIds.length) throw new Error('กรุณาเลือกสมาชิกอย่างน้อย 1 คน');
  const known = readRows_(SHEET_MEMBERS, MEMBER_HEADERS).map(m => str_(m.id));
  if (memberIds.some(id => known.indexOf(id) < 0)) throw new Error('พบรายชื่อสมาชิกที่ไม่มีในระบบ');
  const now = new Date().toISOString();
  const values = {
    title, detail: clean_(b.detail, 1000), startDate: b.startDate, endDate: b.endDate, days: days.join(','),
    timeStart: timeCell_(b.timeStart), timeEnd: timeCell_(b.timeEnd), mode: b.mode === 'overall' ? 'overall' : 'daily',
    memberIds: memberIds.join(','), updatedAt: now,
  };
  const sheet = sheet_(SHEET_DUTIES);
  if (b.id) {
    const row = findRow_(SHEET_DUTIES, b.id);
    const cur = sheet.getRange(row, 1, 1, DUTY_HEADERS.length).getValues()[0];
    sheet.getRange(row, 1, 1, DUTY_HEADERS.length).setValues([DUTY_HEADERS.map((h, i) => h in values ? values[h] : cur[i])]);
    return { id: b.id };
  }
  const id = Utilities.getUuid();
  Object.assign(values, { id, status: 'active', createdByName: user.name, createdAt: now, doneAt: '', doneByName: '' });
  sheet.appendRow(DUTY_HEADERS.map(h => values[h]));
  return { id };
}

// กดเสร็จสิ้นงาน (done = true) หรือเปิดงานอีกครั้ง (done = false)
function setDutyDone_(b) {
  const user = requireSession_(b.token, 'attendance');
  const row = findRow_(SHEET_DUTIES, b.id);
  const col = DUTY_HEADERS.indexOf('status') + 1;
  const sheet = sheet_(SHEET_DUTIES);
  if (String(sheet.getRange(row, col).getValue()) === 'deleted') throw new Error('ไม่พบงาน');
  sheet.getRange(row, col).setValue(b.done ? 'done' : 'active');
  sheet.getRange(row, DUTY_HEADERS.indexOf('doneAt') + 1, 1, 2).setValues([b.done ? [nowLocal_(), user.name] : ['', '']]);
  return true;
}

function deleteDuty_(b) {
  requireSession_(b.token, 'attendance');
  const row = findRow_(SHEET_DUTIES, b.id);
  sheet_(SHEET_DUTIES).getRange(row, DUTY_HEADERS.indexOf('status') + 1).setValue('deleted');
  return true;
}

// บันทึกผลเช็คชื่อของงานหนึ่งในวันหนึ่ง (date = 'ALL' สำหรับงานแบบเช็ครวม)
// status ว่าง = ล้างผลเช็คของคนนั้น
function saveAttendance_(b) {
  const user = requireSession_(b.token, 'attendance');
  const duty = readRows_(SHEET_DUTIES, DUTY_HEADERS).map(dutyOut_).filter(d => d.id === b.dutyId)[0];
  if (!duty) throw new Error('ไม่พบงาน');
  if (duty.status === 'done') throw new Error('งานนี้เสร็จสิ้นแล้ว — กด “เปิดงานอีกครั้ง” ก่อนแก้ผลเช็คชื่อ');
  const date = String(b.date || '');
  if (duty.mode === 'overall') {
    if (date !== 'ALL') throw new Error('งานนี้เป็นแบบเช็ครวม');
  } else {
    const d = new Date(date + 'T00:00:00');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < duty.startDate || date > duty.endDate || duty.days.indexOf(d.getDay()) < 0) {
      throw new Error('วันที่นี้ไม่อยู่ในตารางปฏิบัติงาน');
    }
  }
  const records = (Array.isArray(b.records) ? b.records : []).filter(r => duty.memberIds.indexOf(String(r.memberId)) >= 0);
  records.forEach(r => {
    if (r.status && ATT_STATUSES.indexOf(r.status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  });
  const touched = records.map(r => String(r.memberId));
  const now = new Date().toISOString();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_(SHEET_ATT);
    const n = Math.max(sheet.getLastRow() - 1, 0);
    const old = n ? sheet.getRange(2, 1, n, ATT_HEADERS.length).getValues() : [];
    const kept = old.filter(r => !(String(r[0]) === duty.id && String(r[1]) === date && touched.indexOf(String(r[2])) >= 0));
    const fresh = records.filter(r => r.status).map(r =>
      [duty.id, date, String(r.memberId), r.status, clean_(r.note, 200), user.name, now]);
    const all = kept.concat(fresh);
    if (n) sheet.getRange(2, 1, n, ATT_HEADERS.length).clearContent();
    if (all.length) sheet.getRange(2, 1, all.length, ATT_HEADERS.length).setValues(all);
    return { saved: fresh.length };
  } finally {
    lock.releaseLock();
  }
}

function findRow_(name, id) {
  const s = sheet_(name);
  const ids = s.getLastRow() < 2 ? [] : s.getRange(2, 1, s.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(id));
  if (i < 0) throw new Error('ไม่พบข้อมูล');
  return i + 2;
}

function str_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return v == null ? '' : String(v);
}

/* ---------- ปฏิทินการปฏิบัติงาน ---------- */
function listEvents_() {
  return readRows_(SHEET_EVENTS, EVENT_HEADERS).filter(e => e.status !== 'deleted').map(e => ({
    id: str_(e.id), title: str_(e.title), detail: str_(e.detail), date: str_(e.date), endDate: str_(e.endDate) || str_(e.date),
    timeStart: str_(e.timeStart), timeEnd: str_(e.timeEnd), location: str_(e.location), category: str_(e.category) || 'other',
    createdByName: str_(e.createdByName), updatedByName: str_(e.updatedByName),
  }));
}

function saveEvent_(b) {
  const user = requireSession_(b.token, 'calendar');
  const title = clean_(b.title, 150);
  if (!title) throw new Error('กรุณาระบุชื่องาน');
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const endDate = b.endDate || b.date;
  if (!re.test(b.date || '') || !re.test(endDate) || endDate < b.date) throw new Error('วันที่ไม่ถูกต้อง');
  const t = /^(\d{2}:\d{2})?$/;
  if (!t.test(b.timeStart || '') || !t.test(b.timeEnd || '')) throw new Error('เวลาไม่ถูกต้อง');
  const now = new Date().toISOString();
  const values = {
    title, detail: clean_(b.detail, 1000), date: b.date, endDate, timeStart: timeCell_(b.timeStart), timeEnd: timeCell_(b.timeEnd),
    location: clean_(b.location, 150), category: EVENT_CATEGORIES.indexOf(b.category) >= 0 ? b.category : 'other',
    status: 'active', updatedByName: user.name, updatedAt: now,
  };
  const sheet = sheet_(SHEET_EVENTS);
  if (b.id) {
    const row = findRow_(SHEET_EVENTS, b.id);
    const cur = sheet.getRange(row, 1, 1, EVENT_HEADERS.length).getValues()[0];
    sheet.getRange(row, 1, 1, EVENT_HEADERS.length).setValues([EVENT_HEADERS.map((h, i) => h in values ? values[h] : cur[i])]);
    return { id: b.id };
  }
  const id = Utilities.getUuid();
  Object.assign(values, { id, createdByName: user.name, createdAt: now });
  sheet.appendRow(EVENT_HEADERS.map(h => values[h]));
  return { id };
}

function deleteEvent_(b) {
  requireSession_(b.token, 'calendar');
  const row = findRow_(SHEET_EVENTS, b.id);
  sheet_(SHEET_EVENTS).getRange(row, EVENT_HEADERS.indexOf('status') + 1).setValue('deleted');
  return true;
}

/* ---------- โหวต / สำรวจความเห็น ---------- */
const nowLocal_ = () => Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm");

function pollOut_(p) {
  let options = [];
  try { options = JSON.parse(str_(p.options) || '[]'); } catch (_) { /* ข้อมูลเสีย */ }
  let status = str_(p.status) || 'draft';
  const closeAt = str_(p.closeAt);
  if (status === 'open' && closeAt && nowLocal_() >= closeAt) status = 'closed'; // ปิดอัตโนมัติเมื่อถึงเวลา
  return {
    id: str_(p.id), title: str_(p.title), detail: str_(p.detail), options, maxChoices: Number(p.maxChoices) || 1,
    voterMode: POLL_MODES.indexOf(str_(p.voterMode)) >= 0 ? str_(p.voterMode) : 'device',
    showResults: str_(p.showResults) === 'closed' ? 'closed' : 'live', status, closeAt,
    createdByName: str_(p.createdByName), createdAt: str_(p.createdAt),
  };
}

// admin = true คืนทุกโพลพร้อมผลเสมอ, false = เฉพาะโพลที่เปิด/ปิดแล้ว และซ่อนผลตามที่ตั้งไว้
function listPolls_(admin) {
  const polls = readRows_(SHEET_POLLS, POLL_HEADERS).map(pollOut_)
    .filter(p => p.status !== 'deleted' && (admin || p.status !== 'draft'));
  const counts = {}, voters = {};
  readRows_(SHEET_VOTES, VOTE_HEADERS).forEach(v => {
    const id = str_(v.pollId);
    counts[id] = counts[id] || {};
    voters[id] = (voters[id] || 0) + 1;
    str_(v.choices).split(',').filter(x => x !== '').forEach(i => { counts[id][i] = (counts[id][i] || 0) + 1; });
  });
  let codes = {};
  if (admin) {
    readRows_(SHEET_CODES, CODE_HEADERS).forEach(c => {
      const id = str_(c.pollId);
      codes[id] = codes[id] || { total: 0, used: 0 };
      codes[id].total++;
      if (str_(c.used) === 'true') codes[id].used++;
    });
  }
  return polls.map(p => {
    const visible = admin || p.showResults === 'live' || p.status === 'closed';
    const c = counts[p.id] || {};
    return Object.assign(p, {
      voters: voters[p.id] || 0,
      counts: visible ? p.options.map((_, i) => c[i] || 0) : null,
      codes: admin ? (codes[p.id] || { total: 0, used: 0 }) : undefined,
    });
  });
}

function adminPolls_(b) {
  requireSession_(b.token, 'admin');
  return listPolls_(true);
}

function findPoll_(id) {
  const p = readRows_(SHEET_POLLS, POLL_HEADERS).map(pollOut_).filter(x => x.id === String(id) && x.status !== 'deleted')[0];
  if (!p) throw new Error('ไม่พบโพลนี้');
  return p;
}

function vote_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const poll = findPoll_(b.pollId);
    if (poll.status !== 'open') throw new Error(poll.status === 'closed' ? 'โพลนี้ปิดโหวตแล้ว' : 'โพลนี้ยังไม่เปิดโหวต');
    const picks = (Array.isArray(b.choices) ? b.choices : []).map(Number);
    if (!picks.length) throw new Error('กรุณาเลือกอย่างน้อย 1 ตัวเลือก');
    if (picks.length > poll.maxChoices) throw new Error('เลือกได้ไม่เกิน ' + poll.maxChoices + ' ตัวเลือก');
    if (picks.some(i => !(i >= 0 && i < poll.options.length && Math.floor(i) === i)) || new Set(picks).size !== picks.length) {
      throw new Error('ตัวเลือกไม่ถูกต้อง');
    }

    let key, codeRow = 0;
    if (poll.voterMode === 'member') {
      const sid = String(b.studentId || '').trim();
      const m = sid && readRows_(SHEET_MEMBERS, MEMBER_HEADERS).filter(x => str_(x.studentId) === sid && str_(x.active) !== 'false')[0];
      if (!m) throw new Error('ไม่พบเลขประจำตัวนี้ในรายชื่อสมาชิกสภานักเรียน');
      key = 'm:' + str_(m.id);
    } else if (poll.voterMode === 'code') {
      const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const rows = readRows_(SHEET_CODES, CODE_HEADERS);
      const i = rows.findIndex(c => str_(c.pollId) === poll.id && str_(c.code) === code);
      if (!code || i < 0) throw new Error('รหัสโหวตไม่ถูกต้อง');
      if (str_(rows[i].used) === 'true') throw new Error('รหัสนี้ถูกใช้โหวตไปแล้ว');
      key = 'c:' + code;
      codeRow = i + 2;
    } else {
      const dev = String(b.deviceId || '');
      if (!/^[A-Za-z0-9-]{8,64}$/.test(dev)) throw new Error('ไม่สามารถระบุเครื่องได้ กรุณาเปิดหน้าเว็บใหม่');
      key = 'd:' + dev;
    }
    const done = readRows_(SHEET_VOTERS, VOTER_HEADERS).some(v => str_(v.pollId) === poll.id && str_(v.voterKey) === key);
    if (done) throw new Error(poll.voterMode === 'member' ? 'เลขประจำตัวนี้โหวตไปแล้ว' : 'โหวตไปแล้ว โหวตซ้ำไม่ได้');

    const now = new Date().toISOString();
    if (codeRow) sheet_(SHEET_CODES).getRange(codeRow, CODE_HEADERS.indexOf('used') + 1, 1, 2).setValues([['true', now]]);
    sheet_(SHEET_VOTERS).appendRow([poll.id, key, now]);
    sheet_(SHEET_VOTES).appendRow([poll.id, picks.sort((x, y) => x - y).join(','), now.slice(0, 10)]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function savePoll_(b) {
  const user = requireSession_(b.token, 'admin');
  const title = clean_(b.title, 200);
  if (!title) throw new Error('กรุณาระบุหัวข้อโหวต');
  const closeAt = String(b.closeAt || '');
  if (closeAt && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(closeAt)) throw new Error('เวลาปิดโหวตไม่ถูกต้อง');
  const now = new Date().toISOString();
  const values = { title, detail: clean_(b.detail, 2000), closeAt, showResults: b.showResults === 'closed' ? 'closed' : 'live', updatedAt: now };
  const shape = () => {
    const options = (Array.isArray(b.options) ? b.options : []).map(o => clean_(o, 200)).filter(o => o);
    if (options.length < 2) throw new Error('ต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก');
    if (options.length > 30) throw new Error('ตัวเลือกได้ไม่เกิน 30 ตัวเลือก');
    if (new Set(options).size !== options.length) throw new Error('มีตัวเลือกซ้ำกัน');
    const maxChoices = Math.min(Math.max(Math.floor(Number(b.maxChoices) || 1), 1), options.length);
    return { options: JSON.stringify(options), maxChoices, voterMode: POLL_MODES.indexOf(b.voterMode) >= 0 ? b.voterMode : 'device' };
  };
  const sheet = sheet_(SHEET_POLLS);
  if (b.id) {
    const row = findRow_(SHEET_POLLS, b.id);
    const hasVotes = readRows_(SHEET_VOTERS, VOTER_HEADERS).some(v => str_(v.pollId) === String(b.id));
    if (!hasVotes) Object.assign(values, shape()); // มีคนโหวตแล้วแก้ตัวเลือกไม่ได้
    const cur = sheet.getRange(row, 1, 1, POLL_HEADERS.length).getValues()[0];
    sheet.getRange(row, 1, 1, POLL_HEADERS.length).setValues([POLL_HEADERS.map((h, i) => h in values ? values[h] : cur[i])]);
    return { id: b.id, locked: hasVotes };
  }
  const id = Utilities.getUuid();
  Object.assign(values, shape(), { id, status: b.open ? 'open' : 'draft', createdByName: user.name, createdAt: now });
  sheet.appendRow(POLL_HEADERS.map(h => values[h]));
  return { id };
}

function setPollStatus_(b) {
  requireSession_(b.token, 'admin');
  const status = b.status === 'open' ? 'open' : 'closed';
  const row = findRow_(SHEET_POLLS, b.id);
  const sheet = sheet_(SHEET_POLLS);
  sheet.getRange(row, POLL_HEADERS.indexOf('status') + 1).setValue(status);
  // เปิดใหม่หลังเลยเวลาปิด = ยกเลิกเวลาปิดอัตโนมัติเดิม
  const closeCol = POLL_HEADERS.indexOf('closeAt') + 1;
  if (status === 'open' && str_(sheet.getRange(row, closeCol).getValue()) && nowLocal_() >= str_(sheet.getRange(row, closeCol).getValue())) {
    sheet.getRange(row, closeCol).setValue('');
  }
  return true;
}

function deletePoll_(b) {
  requireSession_(b.token, 'admin');
  const row = findRow_(SHEET_POLLS, b.id);
  sheet_(SHEET_POLLS).getRange(row, POLL_HEADERS.indexOf('status') + 1).setValue('deleted');
  return true;
}

function genVoteCodes_(b) {
  requireSession_(b.token, 'admin');
  const poll = findPoll_(b.pollId);
  if (poll.voterMode !== 'code') throw new Error('โพลนี้ไม่ได้ใช้รหัสโหวต');
  const n = Math.floor(Number(b.count));
  if (!(n >= 1 && n <= 1000)) throw new Error('สร้างได้ครั้งละ 1–1000 รหัส');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const taken = {};
    readRows_(SHEET_CODES, CODE_HEADERS).forEach(c => { if (str_(c.pollId) === poll.id) taken[str_(c.code)] = true; });
    const now = new Date().toISOString(), rows = [];
    while (rows.length < n) {
      let code = '';
      for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (taken[code]) continue;
      taken[code] = true;
      rows.push([poll.id, code, 'false', '', now]);
    }
    const sheet = sheet_(SHEET_CODES);
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, CODE_HEADERS.length).setValues(rows);
    return { added: rows.length };
  } finally {
    lock.releaseLock();
  }
}

function listVoteCodes_(b) {
  requireSession_(b.token, 'admin');
  return readRows_(SHEET_CODES, CODE_HEADERS).filter(c => str_(c.pollId) === String(b.pollId))
    .map(c => ({ code: str_(c.code), used: str_(c.used) === 'true' }));
}

/* ---------- รูปกรรมการ ---------- */
function listPhotos_() {
  const out = {};
  readRows_(SHEET_PHOTOS, PHOTO_HEADERS).forEach(r => { if (str_(r.data)) out[str_(r.memberId)] = str_(r.data); });
  return out;
}

// data ว่าง = ลบรูป
function setMemberPhoto_(b) {
  const user = requireSession_(b.token, 'attendance');
  // ต้องเป็นสมาชิกหรือครูที่ปรึกษาที่มีอยู่จริง
  try { findRow_(SHEET_MEMBERS, b.memberId); } catch (_) { findRow_(SHEET_ADVISORS, b.memberId); }
  const data = String(b.data || '');
  if (data && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(data) || data.length > PHOTO_MAX)) {
    throw new Error('ไฟล์รูปไม่ถูกต้องหรือใหญ่เกินไป');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_(SHEET_PHOTOS);
    const ids = sheet.getLastRow() < 2 ? [] : sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
    const i = ids.indexOf(String(b.memberId));
    const row = [String(b.memberId), data, user.name, new Date().toISOString()];
    if (i >= 0) sheet.getRange(i + 2, 1, 1, PHOTO_HEADERS.length).setValues([row]);
    else if (data) sheet.appendRow(row);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- ครูที่ปรึกษา ---------- */
function listAdvisors_() {
  return readRows_(SHEET_ADVISORS, ADVISOR_HEADERS).filter(a => str_(a.active) !== 'false')
    .map(a => ({ id: str_(a.id), name: str_(a.name), position: str_(a.position), sort: Number(a.sort) || 0 }))
    .sort((x, y) => x.sort - y.sort || x.name.localeCompare(y.name));
}

function saveAdvisor_(b) {
  const user = requireSession_(b.token, 'attendance');
  const name = clean_(b.name, 100);
  if (!name) throw new Error('กรุณาระบุชื่อครู');
  const v = { name, position: clean_(b.position, 100) || 'ครูที่ปรึกษา', sort: Math.floor(Number(b.sort) || 0), active: 'true',
    updatedByName: user.name, updatedAt: new Date().toISOString() };
  const sheet = sheet_(SHEET_ADVISORS);
  if (b.id) {
    const row = findRow_(SHEET_ADVISORS, b.id);
    sheet.getRange(row, 1, 1, ADVISOR_HEADERS.length).setValues([ADVISOR_HEADERS.map(h => h === 'id' ? String(b.id) : v[h])]);
    return { id: b.id };
  }
  const id = Utilities.getUuid();
  sheet.appendRow(ADVISOR_HEADERS.map(h => h === 'id' ? id : v[h]));
  return { id };
}

function deleteAdvisor_(b) {
  requireSession_(b.token, 'attendance');
  const row = findRow_(SHEET_ADVISORS, b.id);
  sheet_(SHEET_ADVISORS).getRange(row, ADVISOR_HEADERS.indexOf('active') + 1).setValue('false');
  return true;
}

/* ---------- รับฟังความคิดเห็น ---------- */
function feedbackOut_(f, full) {
  const o = {
    id: str_(f.id), category: FEEDBACK_CATEGORIES.indexOf(str_(f.category)) >= 0 ? str_(f.category) : 'other',
    subject: str_(f.subject), detail: str_(f.detail), status: str_(f.status) || 'new', reply: str_(f.reply),
    repliedAt: str_(f.repliedAt), createdAt: str_(f.createdAt), public: str_(f.public) === 'true',
  };
  if (full) {
    Object.assign(o, { code: str_(f.code), name: str_(f.name), classroom: str_(f.classroom), contact: str_(f.contact),
      repliedByName: str_(f.repliedByName), updatedAt: str_(f.updatedAt) });
  }
  return o;
}

// เรื่องที่ผู้มีสิทธิ์เลือกเผยแพร่ (ไม่มีข้อมูลผู้ส่ง) + สถิติรวมเพื่อความโปร่งใส
function publicFeedback_() {
  const rows = readRows_(SHEET_FEEDBACK, FEEDBACK_HEADERS);
  const stats = { total: rows.length, new: 0, progress: 0, done: 0, rejected: 0 };
  rows.forEach(f => { const st = str_(f.status) || 'new'; if (st in stats) stats[st]++; });
  const items = rows.filter(f => str_(f.public) === 'true').map(f => feedbackOut_(f, false))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { stats, items };
}

function submitFeedback_(b) {
  if (b.website) throw new Error('ส่งไม่สำเร็จ'); // ช่องดักบอต
  const subject = clean_(b.subject, 150), detail = clean_(b.detail, 3000);
  if (!subject) throw new Error('กรุณาระบุหัวข้อ');
  if (detail.length < 5) throw new Error('กรุณาเขียนรายละเอียด');
  const dev = String(b.deviceId || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(dev)) throw new Error('ไม่สามารถระบุเครื่องได้ กรุณาเปิดหน้าเว็บใหม่');
  const cache = CacheService.getScriptCache(), ck = 'fb_' + dev;
  const sent = Number(cache.get(ck) || 0);
  if (sent >= FEEDBACK_PER_HOUR) throw new Error('ส่งได้ไม่เกิน ' + FEEDBACK_PER_HOUR + ' เรื่องต่อชั่วโมง กรุณาลองใหม่ภายหลัง');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const taken = {};
    readRows_(SHEET_FEEDBACK, FEEDBACK_HEADERS).forEach(f => { taken[str_(f.code)] = true; });
    let code;
    do {
      code = 'FB-';
      for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    } while (taken[code]);
    const now = new Date().toISOString();
    const v = {
      id: Utilities.getUuid(), code, category: FEEDBACK_CATEGORIES.indexOf(b.category) >= 0 ? b.category : 'other',
      subject, detail, name: clean_(b.name, 100), classroom: clean_(b.classroom, 30), contact: clean_(b.contact, 150),
      status: 'new', reply: '', repliedByName: '', repliedAt: '', public: 'false', createdAt: now, updatedAt: now,
    };
    sheet_(SHEET_FEEDBACK).appendRow(FEEDBACK_HEADERS.map(h => v[h]));
    cache.put(ck, String(sent + 1), 3600);
    return { code };
  } finally {
    lock.releaseLock();
  }
}

// ผู้ส่งใช้รหัสติดตามดูสถานะและคำตอบ
function trackFeedback_(b) {
  const codes = (Array.isArray(b.codes) ? b.codes : [b.code]).slice(0, 30)
    .map(c => String(c || '').toUpperCase().replace(/[^A-Z0-9-]/g, '')).filter(c => c);
  if (!codes.length) throw new Error('กรุณาใส่รหัสติดตามเรื่อง');
  const rows = readRows_(SHEET_FEEDBACK, FEEDBACK_HEADERS).filter(f => codes.indexOf(str_(f.code)) >= 0);
  if (!rows.length && !Array.isArray(b.codes)) throw new Error('ไม่พบรหัสติดตามเรื่องนี้');
  return rows.map(f => Object.assign(feedbackOut_(f, false), { code: str_(f.code) }));
}

function listFeedback_(b) {
  requireSession_(b.token, 'feedback');
  return readRows_(SHEET_FEEDBACK, FEEDBACK_HEADERS).map(f => feedbackOut_(f, true))
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

function updateFeedback_(b) {
  const user = requireSession_(b.token, 'feedback');
  const row = findRow_(SHEET_FEEDBACK, b.id);
  const sheet = sheet_(SHEET_FEEDBACK);
  const vals = sheet.getRange(row, 1, 1, FEEDBACK_HEADERS.length).getValues()[0];
  const cur = Object.fromEntries(FEEDBACK_HEADERS.map((h, i) => [h, vals[i]]));
  const reply = clean_(b.reply, 3000);
  const now = new Date().toISOString();
  const v = {
    status: FEEDBACK_STATUSES.indexOf(b.status) >= 0 ? b.status : str_(cur.status) || 'new',
    public: b.public === true ? 'true' : 'false', updatedAt: now, reply,
  };
  if (reply !== str_(cur.reply)) Object.assign(v, { repliedByName: reply ? user.name : '', repliedAt: reply ? now : '' });
  sheet.getRange(row, 1, 1, FEEDBACK_HEADERS.length).setValues([FEEDBACK_HEADERS.map(h => h in v ? v[h] : cur[h])]);
  return true;
}

/* ---------- กู้รหัสผู้ดูแล ---------- */
// ลืมรหัส admin: แก้ ADMIN_INITIAL_PASSWORD ด้านบน บันทึก แล้วรันฟังก์ชันนี้ (ปลดล็อกการใส่รหัสผิดด้วย)
function resetAdminPassword() {
  if (ADMIN_INITIAL_PASSWORD === 'ChangeMe-2569' || ADMIN_INITIAL_PASSWORD.length < 8) {
    throw new Error('กรุณาแก้ ADMIN_INITIAL_PASSWORD เป็นรหัสของคุณเอง (อย่างน้อย 8 ตัว) ก่อน');
  }
  const found = findUser_(ADMIN_USERNAME);
  if (!found) throw new Error('ไม่พบผู้ใช้ ' + ADMIN_USERNAME + ' กรุณารัน setup');
  setPassword_(found.row, ADMIN_INITIAL_PASSWORD);
  sheet_(SHEET_USERS).getRange(found.row, USER_HEADERS.indexOf('active') + 1).setValue(true);
  CacheService.getScriptCache().remove('fail_' + ADMIN_USERNAME);
  Logger.log('ตั้งรหัสผ่านของ ' + ADMIN_USERNAME + ' ใหม่เรียบร้อย');
}

/* ---------- คลังภาพ ---------- */
function galleryRoot_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('GALLERY_ROOT');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (_) { /* ถูกลบ สร้างใหม่ */ } }
  const f = DriveApp.createFolder(GALLERY_ROOT_NAME);
  props.setProperty('GALLERY_ROOT', f.getId());
  return f;
}

function childFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

// โฟลเดอร์ปี พ.ศ. ของวันที่กิจกรรม
const beYear_ = (date) => String(Number(String(date).slice(0, 4)) + 543);
const albumFolderName_ = (a) => `${a.date} ${a.title}`.replace(/[\/\\]/g, '-');

const albumOut_ = (a) => ({ id: str_(a.id), title: str_(a.title), date: str_(a.date), detail: str_(a.detail), folderId: str_(a.folderId), coverId: str_(a.coverId) });
const gphotoOut_ = (p) => ({ id: str_(p.id), fileId: str_(p.fileId), thumb: str_(p.thumb), public: str_(p.public) === 'true' });

function listAlbums_() {
  const photos = readRows_(SHEET_GPHOTOS, GPHOTO_HEADERS);
  const count = {}, first = {}, thumbs = {};
  photos.forEach(p => {
    const id = str_(p.albumId);
    count[id] = (count[id] || 0) + 1;
    if (str_(p.thumb)) { thumbs[str_(p.id)] = str_(p.thumb); if (!first[id]) first[id] = str_(p.thumb); }
  });
  // ปกอัลบั้ม: รูปที่เลือกไว้ ถ้าไม่ได้เลือก (หรือรูปถูกลบ) ใช้รูปแรก
  return readRows_(SHEET_ALBUMS, ALBUM_HEADERS).filter(a => str_(a.status) !== 'deleted')
    .map(a => Object.assign(albumOut_(a), { count: count[str_(a.id)] || 0, cover: thumbs[str_(a.coverId)] || first[str_(a.id)] || '' }));
}

function findAlbum_(id) {
  const a = readRows_(SHEET_ALBUMS, ALBUM_HEADERS).filter(x => str_(x.id) === String(id) && str_(x.status) !== 'deleted')[0];
  if (!a) throw new Error('ไม่พบอัลบั้ม');
  return albumOut_(a);
}

function getAlbum_(id) {
  const album = findAlbum_(id);
  album.photos = readRows_(SHEET_GPHOTOS, GPHOTO_HEADERS).filter(p => str_(p.albumId) === album.id).map(gphotoOut_);
  return album;
}

// รูปขนาดเต็มสำหรับดู/ดาวน์โหลด — เฉพาะไฟล์ที่ลงทะเบียนในคลังภาพเท่านั้น
function galleryPhotoData_(id) {
  const p = readRows_(SHEET_GPHOTOS, GPHOTO_HEADERS).filter(x => str_(x.id) === String(id))[0];
  if (!p) throw new Error('ไม่พบรูป');
  const blob = DriveApp.getFileById(str_(p.fileId)).getBlob();
  if (blob.getBytes().length > 15 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกินกว่าจะแสดงบนเว็บ กรุณาเปิดใน Google Drive');
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function saveAlbum_(b) {
  const user = requireSession_(b.token, 'gallery');
  const title = clean_(b.title, 120);
  if (!title) throw new Error('กรุณาระบุชื่อกิจกรรม');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) throw new Error('วันที่ไม่ถูกต้อง');
  const v = { title, date: b.date, detail: clean_(b.detail, 1000), updatedAt: new Date().toISOString() };
  const sheet = sheet_(SHEET_ALBUMS);
  if (b.id) {
    const cur = findAlbum_(b.id);
    const row = findRow_(SHEET_ALBUMS, b.id);
    const folder = DriveApp.getFolderById(cur.folderId);
    folder.setName(albumFolderName_(v));
    if (beYear_(cur.date) !== beYear_(v.date)) folder.moveTo(childFolder_(galleryRoot_(), beYear_(v.date)));
    const old = sheet.getRange(row, 1, 1, ALBUM_HEADERS.length).getValues()[0];
    sheet.getRange(row, 1, 1, ALBUM_HEADERS.length).setValues([ALBUM_HEADERS.map((h, i) => h in v ? v[h] : old[i])]);
    return { id: cur.id };
  }
  const folder = childFolder_(childFolder_(galleryRoot_(), beYear_(v.date)), albumFolderName_(v));
  const id = Utilities.getUuid();
  Object.assign(v, { id, folderId: folder.getId(), status: 'active', createdByName: user.name, createdAt: v.updatedAt });
  sheet.appendRow(ALBUM_HEADERS.map(h => v[h]));
  return { id };
}

// ลบอัลบั้ม: ย้ายโฟลเดอร์ไปถังขยะของ Drive (กู้คืนได้ภายใน 30 วัน)
function deleteAlbum_(b) {
  requireSession_(b.token, 'gallery');
  const a = findAlbum_(b.id);
  sheet_(SHEET_ALBUMS).getRange(findRow_(SHEET_ALBUMS, a.id), ALBUM_HEADERS.indexOf('status') + 1).setValue('deleted');
  try { DriveApp.getFolderById(a.folderId).setTrashed(true); } catch (_) { /* โฟลเดอร์ถูกลบไปแล้ว */ }
  return true;
}

// พยายามเปิดลิงก์ให้ทุกคนดูได้ — ถ้าโดเมนโรงเรียนไม่อนุญาต เว็บจะดึงรูปผ่านสคริปต์แทน
function shareFile_(file) {
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); return 'true'; } catch (_) { return 'false'; }
}

function cleanThumb_(t) {
  const thumb = String(t || '');
  if (thumb && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(thumb) || thumb.length > PHOTO_MAX)) throw new Error('รูปย่อไม่ถูกต้อง');
  return thumb;
}

// อัปโหลดทีละรูป: data = base64 ของ JPEG ที่ย่อแล้ว, thumb = รูปย่อ (data URL)
function uploadGalleryPhoto_(b) {
  const user = requireSession_(b.token, 'gallery');
  const a = findAlbum_(b.albumId);
  const data = String(b.data || '');
  if (!/^[A-Za-z0-9+\/=]+$/.test(data)) throw new Error('ไฟล์รูปไม่ถูกต้อง');
  const bytes = Utilities.base64Decode(data);
  if (bytes.length > GALLERY_MAX_BYTES) throw new Error('ไฟล์รูปใหญ่เกินไป');
  const name = clean_(b.name, 100).replace(/\.[^.]*$/, '') || 'photo';
  const file = DriveApp.getFolderById(a.folderId).createFile(Utilities.newBlob(bytes, 'image/jpeg', name + '.jpg'));
  const row = { id: Utilities.getUuid(), albumId: a.id, fileId: file.getId(), thumb: cleanThumb_(b.thumb), public: shareFile_(file),
    createdByName: user.name, createdAt: new Date().toISOString() };
  sheet_(SHEET_GPHOTOS).appendRow(GPHOTO_HEADERS.map(h => row[h]));
  return gphotoOut_(row);
}

function setAlbumCover_(b) {
  requireSession_(b.token, 'gallery');
  const a = findAlbum_(b.albumId);
  const p = readRows_(SHEET_GPHOTOS, GPHOTO_HEADERS).filter(x => str_(x.id) === String(b.photoId) && str_(x.albumId) === a.id)[0];
  if (!p) throw new Error('ไม่พบรูปในอัลบั้มนี้');
  sheet_(SHEET_ALBUMS).getRange(findRow_(SHEET_ALBUMS, a.id), ALBUM_HEADERS.indexOf('coverId') + 1).setValue(str_(p.id));
  return true;
}

function deleteGalleryPhoto_(b) {
  requireSession_(b.token, 'gallery');
  const row = findRow_(SHEET_GPHOTOS, b.id);
  const sheet = sheet_(SHEET_GPHOTOS);
  const fileId = String(sheet.getRange(row, GPHOTO_HEADERS.indexOf('fileId') + 1).getValue());
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (_) { /* ไฟล์ถูกลบไปแล้ว */ }
  sheet.deleteRow(row);
  return true;
}

// รูปที่ใส่ในโฟลเดอร์ Drive โดยตรง → ลงทะเบียนเข้าคลังภาพ (เว็บจะสร้างรูปย่อให้ภายหลัง)
function syncAlbum_(b) {
  const user = requireSession_(b.token, 'gallery');
  const a = findAlbum_(b.id);
  const have = {};
  readRows_(SHEET_GPHOTOS, GPHOTO_HEADERS).forEach(p => { have[str_(p.fileId)] = true; });
  const files = DriveApp.getFolderById(a.folderId).getFiles(), rows = [], now = new Date().toISOString();
  while (files.hasNext() && rows.length < 200) {
    const f = files.next();
    if (have[f.getId()] || !/^image\//.test(f.getMimeType())) continue;
    rows.push([Utilities.getUuid(), a.id, f.getId(), '', shareFile_(f), user.name, now]);
  }
  if (rows.length) { const s = sheet_(SHEET_GPHOTOS); s.getRange(s.getLastRow() + 1, 1, rows.length, GPHOTO_HEADERS.length).setValues(rows); }
  return { added: rows.length };
}

function setGalleryThumb_(b) {
  requireSession_(b.token, 'gallery');
  const row = findRow_(SHEET_GPHOTOS, b.id);
  sheet_(SHEET_GPHOTOS).getRange(row, GPHOTO_HEADERS.indexOf('thumb') + 1).setValue(cleanThumb_(b.thumb));
  return true;
}

/* ---------- คลังเกียรติบัตร ---------- */
function certRoot_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CERT_ROOT');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (_) { /* ถูกลบ สร้างใหม่ */ } }
  const f = DriveApp.createFolder(CERT_ROOT_NAME);
  props.setProperty('CERT_ROOT', f.getId());
  return f;
}

const certEventOut_ = (e) => ({
  id: str_(e.id), title: str_(e.title), date: str_(e.date), issuer: str_(e.issuer), detail: str_(e.detail), folderId: str_(e.folderId),
  category: CERT_CATEGORIES.indexOf(str_(e.category)) >= 0 ? str_(e.category) : 'other',
});
const certOut_ = (c) => ({ id: str_(c.id), recipient: str_(c.recipient), fileId: str_(c.fileId), mime: str_(c.mime), thumb: str_(c.thumb), public: str_(c.public) === 'true' });

// รายการงาน พร้อมจำนวน รูปปก และรายชื่อผู้ได้รับ (ใช้ค้นหาด้วยชื่อคนข้ามทุกงาน)
function listCertEvents_() {
  const by = {};
  readRows_(SHEET_CERTS, CERT_HEADERS).forEach(c => {
    const id = str_(c.eventId);
    const g = by[id] = by[id] || { count: 0, cover: '', names: [] };
    g.count++;
    g.names.push(str_(c.recipient));
    if (!g.cover && str_(c.thumb)) g.cover = str_(c.thumb);
  });
  return readRows_(SHEET_CERT_EVENTS, CERT_EVENT_HEADERS).filter(e => str_(e.status) !== 'deleted')
    .map(e => Object.assign(certEventOut_(e), by[str_(e.id)] || { count: 0, cover: '', names: [] }));
}

function findCertEvent_(id) {
  const e = readRows_(SHEET_CERT_EVENTS, CERT_EVENT_HEADERS).filter(x => str_(x.id) === String(id) && str_(x.status) !== 'deleted')[0];
  if (!e) throw new Error('ไม่พบงาน/กิจกรรม');
  return certEventOut_(e);
}

function getCertEvent_(id) {
  const ev = findCertEvent_(id);
  ev.certs = readRows_(SHEET_CERTS, CERT_HEADERS).filter(c => str_(c.eventId) === ev.id).map(certOut_);
  return ev;
}

function findCert_(id) {
  const c = readRows_(SHEET_CERTS, CERT_HEADERS).filter(x => str_(x.id) === String(id))[0];
  if (!c) throw new Error('ไม่พบเกียรติบัตร');
  return Object.assign(certOut_(c), { eventId: str_(c.eventId) });
}

// ไฟล์เต็มสำหรับดู/ดาวน์โหลด — เฉพาะไฟล์ที่ลงทะเบียนในคลังเท่านั้น
function certFileData_(id) {
  const blob = DriveApp.getFileById(findCert_(id).fileId).getBlob();
  if (blob.getBytes().length > 15 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกินกว่าจะแสดงบนเว็บ');
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

const certEventFolderName_ = (v) => `${v.date} ${v.title}`.replace(/[\/\\]/g, '-').slice(0, 180);
const certFileName_ = (recipient, mime) => String(recipient).replace(/[\/\\]/g, '-').slice(0, 150) + (mime === 'application/pdf' ? '.pdf' : '.jpg');

function saveCertEvent_(b) {
  const user = requireSession_(b.token, 'certs');
  const v = {
    title: clean_(b.title, 200), date: String(b.date || ''), issuer: clean_(b.issuer, 150), detail: clean_(b.detail, 1000),
    category: CERT_CATEGORIES.indexOf(b.category) >= 0 ? b.category : 'other', updatedAt: new Date().toISOString(),
  };
  if (!v.title) throw new Error('กรุณาระบุชื่องาน/กิจกรรม');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) throw new Error('วันที่ไม่ถูกต้อง');
  const sheet = sheet_(SHEET_CERT_EVENTS);
  if (b.id) {
    const cur = findCertEvent_(b.id);
    const row = findRow_(SHEET_CERT_EVENTS, cur.id);
    try {
      const folder = DriveApp.getFolderById(cur.folderId);
      folder.setName(certEventFolderName_(v));
      if (beYear_(cur.date) !== beYear_(v.date)) folder.moveTo(childFolder_(certRoot_(), beYear_(v.date)));
    } catch (_) { /* โฟลเดอร์ถูกลบใน Drive */ }
    const old = sheet.getRange(row, 1, 1, CERT_EVENT_HEADERS.length).getValues()[0];
    sheet.getRange(row, 1, 1, CERT_EVENT_HEADERS.length).setValues([CERT_EVENT_HEADERS.map((h, i) => h in v ? v[h] : old[i])]);
    return { id: cur.id };
  }
  const folder = childFolder_(childFolder_(certRoot_(), beYear_(v.date)), certEventFolderName_(v));
  const id = Utilities.getUuid();
  Object.assign(v, { id, folderId: folder.getId(), status: 'active', createdByName: user.name, createdAt: v.updatedAt });
  sheet.appendRow(CERT_EVENT_HEADERS.map(h => v[h]));
  return { id };
}

// ลบงาน: ย้ายโฟลเดอร์ทั้งงานไปถังขยะของ Drive (กู้คืนได้ภายใน 30 วัน)
function deleteCertEvent_(b) {
  requireSession_(b.token, 'certs');
  const ev = findCertEvent_(b.id);
  sheet_(SHEET_CERT_EVENTS).getRange(findRow_(SHEET_CERT_EVENTS, ev.id), CERT_EVENT_HEADERS.indexOf('status') + 1).setValue('deleted');
  try { DriveApp.getFolderById(ev.folderId).setTrashed(true); } catch (_) { /* โฟลเดอร์ถูกลบไปแล้ว */ }
  return true;
}

// อัปโหลดทีละไฟล์: data = base64 ของไฟล์ (PDF หรือ JPEG ที่ย่อแล้ว), thumb = รูปย่อหน้าแรก (data URL)
function uploadCert_(b) {
  const user = requireSession_(b.token, 'certs');
  const ev = findCertEvent_(b.eventId);
  const recipient = clean_(b.recipient, 150);
  if (!recipient) throw new Error('กรุณาระบุชื่อผู้ได้รับ');
  const mime = b.mime === 'application/pdf' ? 'application/pdf' : 'image/jpeg';
  const data = String(b.data || '');
  if (!/^[A-Za-z0-9+\/=]+$/.test(data)) throw new Error('ไฟล์ไม่ถูกต้อง');
  const bytes = Utilities.base64Decode(data);
  if (bytes.length > CERT_MAX_BYTES) throw new Error('ไฟล์ใหญ่เกิน 10 MB');
  const file = DriveApp.getFolderById(ev.folderId).createFile(Utilities.newBlob(bytes, mime, certFileName_(recipient, mime)));
  const row = { id: Utilities.getUuid(), eventId: ev.id, recipient, fileId: file.getId(), mime, thumb: cleanThumb_(b.thumb),
    public: shareFile_(file), createdByName: user.name, createdAt: new Date().toISOString() };
  sheet_(SHEET_CERTS).appendRow(CERT_HEADERS.map(h => row[h]));
  return certOut_(row);
}

// แก้ชื่อผู้ได้รับ
function updateCert_(b) {
  requireSession_(b.token, 'certs');
  const c = findCert_(b.id);
  const recipient = clean_(b.recipient, 150);
  if (!recipient) throw new Error('กรุณาระบุชื่อผู้ได้รับ');
  sheet_(SHEET_CERTS).getRange(findRow_(SHEET_CERTS, c.id), CERT_HEADERS.indexOf('recipient') + 1).setValue(recipient);
  try { DriveApp.getFileById(c.fileId).setName(certFileName_(recipient, c.mime)); } catch (_) { /* ไฟล์ถูกลบใน Drive */ }
  return true;
}

// ลบ: ย้ายไฟล์ไปถังขยะของ Drive (กู้คืนได้ภายใน 30 วัน)
function deleteCert_(b) {
  requireSession_(b.token, 'certs');
  const c = findCert_(b.id);
  try { DriveApp.getFileById(c.fileId).setTrashed(true); } catch (_) { /* ไฟล์ถูกลบไปแล้ว */ }
  sheet_(SHEET_CERTS).deleteRow(findRow_(SHEET_CERTS, c.id));
  return true;
}

/* ---------- ประกาศ/ข่าวประชาสัมพันธ์ ---------- */
function newsRoot_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('NEWS_ROOT');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (_) { /* ถูกลบ สร้างใหม่ */ } }
  const f = DriveApp.createFolder(NEWS_ROOT_NAME);
  props.setProperty('NEWS_ROOT', f.getId());
  return f;
}

const newsOut_ = (n) => ({
  id: str_(n.id), title: str_(n.title), body: str_(n.body),
  category: NEWS_CATEGORIES.indexOf(str_(n.category)) >= 0 ? str_(n.category) : 'general',
  pinned: str_(n.pinned) === 'true', link: str_(n.link), showUntil: str_(n.showUntil),
  imageFileId: str_(n.imageFileId), thumb: str_(n.thumb), public: str_(n.public) === 'true',
  createdByName: str_(n.createdByName), createdAt: str_(n.createdAt), updatedAt: str_(n.updatedAt),
});

// ส่งทุกประกาศที่ยังไม่ถูกลบ — หน้าเว็บซ่อนประกาศที่เลยวันแสดงผลเองสำหรับผู้อ่านทั่วไป
function listNews_() {
  return readRows_(SHEET_NEWS, NEWS_HEADERS).filter(n => str_(n.status) !== 'deleted').map(newsOut_);
}

function findNews_(id) {
  const n = readRows_(SHEET_NEWS, NEWS_HEADERS).filter(x => str_(x.id) === String(id) && str_(x.status) !== 'deleted')[0];
  if (!n) throw new Error('ไม่พบประกาศ');
  return newsOut_(n);
}

function newsImageData_(id) {
  const n = findNews_(id);
  if (!n.imageFileId) throw new Error('ประกาศนี้ไม่มีรูป');
  const blob = DriveApp.getFileById(n.imageFileId).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// image: base64 ของ JPEG ที่ย่อแล้ว (ไม่ส่ง = คงรูปเดิม), removeImage: true = ลบรูป
function saveNews_(b) {
  const user = requireSession_(b.token, 'news');
  const now = new Date().toISOString();
  const link = String(b.link || '').trim();
  if (link && !/^https?:\/\/\S+$/i.test(link)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://');
  const v = {
    title: clean_(b.title, 200), body: clean_(b.body, 5000),
    category: NEWS_CATEGORIES.indexOf(b.category) >= 0 ? b.category : 'general',
    pinned: b.pinned === true ? 'true' : 'false', link: link.slice(0, 500),
    showUntil: /^\d{4}-\d{2}-\d{2}$/.test(b.showUntil || '') ? b.showUntil : '', updatedAt: now,
  };
  if (!v.title) throw new Error('กรุณาระบุหัวข้อประกาศ');
  const cur = b.id ? findNews_(b.id) : null;
  const trash = (fileId) => { try { if (fileId) DriveApp.getFileById(fileId).setTrashed(true); } catch (_) { /* ถูกลบไปแล้ว */ } };
  if (b.image) {
    const data = String(b.image);
    if (!/^[A-Za-z0-9+\/=]+$/.test(data)) throw new Error('ไฟล์รูปไม่ถูกต้อง');
    const bytes = Utilities.base64Decode(data);
    if (bytes.length > GALLERY_MAX_BYTES) throw new Error('ไฟล์รูปใหญ่เกินไป');
    const folder = childFolder_(newsRoot_(), beYear_(now.slice(0, 10)));
    const file = folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', v.title.replace(/[\/\\]/g, '-').slice(0, 120) + '.jpg'));
    if (cur) trash(cur.imageFileId);
    Object.assign(v, { imageFileId: file.getId(), thumb: cleanThumb_(b.thumb), public: shareFile_(file) });
  } else if (b.removeImage && cur) {
    trash(cur.imageFileId);
    Object.assign(v, { imageFileId: '', thumb: '', public: 'false' });
  }
  const sheet = sheet_(SHEET_NEWS);
  if (cur) {
    const row = findRow_(SHEET_NEWS, cur.id);
    const old = sheet.getRange(row, 1, 1, NEWS_HEADERS.length).getValues()[0];
    sheet.getRange(row, 1, 1, NEWS_HEADERS.length).setValues([NEWS_HEADERS.map((h, i) => h in v ? v[h] : old[i])]);
    return { id: cur.id };
  }
  const id = Utilities.getUuid();
  Object.assign(v, { id, status: 'active', createdByName: user.name, createdAt: now });
  sheet.appendRow(NEWS_HEADERS.map(h => h in v ? v[h] : ''));
  return { id };
}

function deleteNews_(b) {
  requireSession_(b.token, 'news');
  const n = findNews_(b.id);
  sheet_(SHEET_NEWS).getRange(findRow_(SHEET_NEWS, n.id), NEWS_HEADERS.indexOf('status') + 1).setValue('deleted');
  try { if (n.imageFileId) DriveApp.getFileById(n.imageFileId).setTrashed(true); } catch (_) { /* ถูกลบไปแล้ว */ }
  return true;
}

/* ---------- ลอยกระทงออนไลน์ ---------- */
// กรองคำไม่สุภาพ (ชุดเดียวกับหน้าเว็บ krathong.js) — ตัดช่องว่าง/สัญลักษณ์และตัวอักษรซ้ำก่อนเทียบ
const RUDE_TONED_ = [/ควย/, /เหี้ย/, /เหี่ย(?!ว)/, /เชี่ย/, /สัส/, /สัด(?!ส)/, /เย็ด/, /เยด/, /(?<!เ)หี(?![บดย่])/, /มึง/, /แม่ง/, /ห่า(?!น)/, /ระยำ/, /[ชฉ]ิบหาย/,
  /จัญไร/, /ดอกทอง/, /ส้นตีน/, /เสือก/, /กะหรี่/, /เงี่ยน/, /จิ๋ม/, /ตอแหล/, /สถุน/, /ร่าน/, /(ไอ้|อี)(สัตว์|ควาย|เวร)/, /อีดอก/, /ชาติหมา/,
  /ปัญญาอ่อน/, /เชร็?ด/, /เหีย(?![วน])/];
const RUDE_LATIN_ = [/fu+c?k/, /fck/, /sh[i1]t/, /b[i1]tch/, /btch/, /dick(?!ens)/, /pussy/, /asshole/, /bastard/, /cunt/, /motherf/, /wtf/, /stfu/, /slut/, /whore/, /nigg/, /porn/];
function rudeWord_(text) {
  const raw = String(text || '').toLowerCase();
  const thai = raw.replace(/[^\u0E00-\u0E7F]/g, '').replace(/(.)\1+/g, '$1');
  const leet = { 0: 'o', '@': 'a', 4: 'a', 1: 'i', '!': 'i', 3: 'e', 5: 's', $: 's', 7: 't' };
  const latin = raw.replace(/[0@41!35$7]/g, c => leet[c]).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
  const spaced = raw.replace(/[^\u0E00-\u0E7Fa-z\s]/g, ' ');
  return RUDE_TONED_.some(re => re.test(thai)) || RUDE_LATIN_.some(re => re.test(latin)) || /(^|\s)กู(\s|$|จะ|ขอ|อยาก|ว่า)/.test(spaced);
}

const hexColor_ = (v, d) => /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : d;

// กระทงทุกใบ (แสดงบนแม่น้ำตามจำนวนจริง) — คำอธิษฐานส่งเฉพาะใบที่เจ้าของเลือกให้แสดง ไม่ส่งรหัสเครื่องออกไป
// เปิด/ปิดรับลอยกระทง (ค่าเริ่มต้น = เปิด) เก็บใน Script Properties
const krathongOpen_ = () => PropertiesService.getScriptProperties().getProperty('KRATHONG_OPEN') !== 'false';

// สถานะแบบเบา ๆ สำหรับหน้าแรก (ไม่ต้องอ่านกระทงทุกใบ)
function krathongStatus_() {
  const s = sheet_(SHEET_KRATHONG);
  return { open: krathongOpen_(), total: Math.max(s.getLastRow() - 1, 0) };
}

function setKrathongOpen_(b) {
  requireSession_(b.token, true);
  PropertiesService.getScriptProperties().setProperty('KRATHONG_OPEN', b.open === true ? 'true' : 'false');
  return { open: b.open === true };
}

function listKrathongs_() {
  const rows = readRows_(SHEET_KRATHONG, KRATHONG_HEADERS).filter(k => str_(k.status) !== 'hidden');
  return {
    open: krathongOpen_(),
    total: rows.length,
    items: rows.map(k => {
      const show = str_(k.showWish) === 'true';
      return { id: str_(k.id), base: str_(k.base), petal: str_(k.petal), flower: str_(k.flower), deco: str_(k.deco),
        name: str_(k.name), classroom: str_(k.classroom), wish: show ? str_(k.wish) : '', showWish: show, createdAt: str_(k.createdAt) };
    }),
  };
}

// ผู้ดูแลระบบ: รายการกระทงทั้งหมด พร้อมเลขประจำตัวและคำอธิษฐานที่เก็บเป็นความลับ
function adminKrathongs_(b) {
  requireSession_(b.token, true);
  return readRows_(SHEET_KRATHONG, KRATHONG_HEADERS).map(k => ({
    id: str_(k.id), number: str_(k.number), name: str_(k.name), classroom: str_(k.classroom), wish: str_(k.wish),
    showWish: str_(k.showWish) === 'true', hidden: str_(k.status) === 'hidden', createdAt: str_(k.createdAt),
  }));
}

// ผู้ดูแลระบบลบกระทงออกถาวร
function deleteKrathong_(b) {
  requireSession_(b.token, true);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { sheet_(SHEET_KRATHONG).deleteRow(findRow_(SHEET_KRATHONG, b.id)); } finally { lock.releaseLock(); }
  return true;
}

function floatKrathong_(b) {
  if (b.website) throw new Error('ลอยกระทงไม่สำเร็จ'); // ช่องดักบอต
  if (!krathongOpen_()) throw new Error('ขณะนี้ปิดรับลอยกระทงแล้ว ขอบคุณที่ร่วมกิจกรรมนะ 🪷');
  const dev = String(b.deviceId || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(dev)) throw new Error('ไม่สามารถระบุเครื่องได้ กรุณาเปิดหน้าเว็บใหม่');
  const cache = CacheService.getScriptCache(), ck = 'kt_' + dev;
  const sent = Number(cache.get(ck) || 0);
  if (sent >= KRATHONG_LIMIT) throw new Error('ลอยกระทงครบ ' + KRATHONG_LIMIT + ' ใบแล้ว ลองใหม่อีกครั้งในอีก 1 ชั่วโมง');
  const sid = String(b.number || '').trim();
  if (!/^\d{5}$/.test(sid)) throw new Error('กรุณากรอกเลขประจำตัวนักเรียน 5 หลัก');
  const name = clean_(b.name, 40);
  if (!name) throw new Error('กรุณากรอกชื่อ');
  const classroom = String(b.classroom || '').trim();
  if (!/^ม\.[1-6]\/([1-9]|1[0-9]|20)$/.test(classroom)) throw new Error('กรุณาเลือกชั้น เช่น ม.1/1');
  const wish = clean_(b.wish, 300);
  if (!wish) throw new Error('อย่าลืมเขียนคำอธิษฐานนะ');
  if (rudeWord_(b.wish) || rudeWord_(b.name)) throw new Error('ข้อความมีคำไม่สุภาพ กรุณาแก้ไขก่อนลอยกระทงนะ');
  const row = {
    id: Utilities.getUuid(), base: KRATHONG_BASES.indexOf(b.base) >= 0 ? b.base : 'leaf',
    petal: hexColor_(b.petal, '#f06292'), flower: hexColor_(b.flower, '#ffd54f'),
    deco: String(b.deco || '').split(',').filter(x => /^[a-z]{2,12}$/.test(x)).slice(0, 6).join(','),
    number: sid, wish, name, classroom,
    showWish: b.showWish === true ? 'true' : 'false', deviceId: dev, status: 'active', createdAt: new Date().toISOString(),
  };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { sheet_(SHEET_KRATHONG).appendRow(KRATHONG_HEADERS.map(h => row[h])); } finally { lock.releaseLock(); }
  cache.put(ck, String(sent + 1), 3600);
  return { id: row.id };
}

// ผู้ดูแลระบบ หรือผู้มีสิทธิ์ประกาศข่าว ซ่อนกระทงที่ข้อความไม่เหมาะสม
function hideKrathong_(b) {
  requireSession_(b.token, 'news');
  sheet_(SHEET_KRATHONG).getRange(findRow_(SHEET_KRATHONG, b.id), KRATHONG_HEADERS.indexOf('status') + 1).setValue('hidden');
  return true;
}

/* ---------- เก็บเงินสมาชิก ---------- */
// สร้างชีตให้เองถ้ายังไม่มี (ไม่ต้องรัน setup ใหม่)
function duesSheet_(name, headers) {
  const ss = ss_();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.getRange('A:Z').setNumberFormat('@');
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    s.setFrozenRows(1);
  } else if (s.getLastColumn() < headers.length) {
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold'); // เพิ่มคอลัมน์ใหม่ต่อท้าย
  }
  return s;
}

const money_ = (v) => Math.round(Number(v) * 100) / 100;

function listDues_() {
  duesSheet_(SHEET_DUES, DUES_HEADERS);
  duesSheet_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
  const members = readRows_(SHEET_MEMBERS, MEMBER_HEADERS).map(m => ({
    id: str_(m.id), name: str_(m.name), classroom: str_(m.classroom), position: str_(m.position), active: str_(m.active) !== 'false',
  }));
  const dues = readRows_(SHEET_DUES, DUES_HEADERS).filter(d => str_(d.status) !== 'deleted').map(d => ({
    id: str_(d.id), title: str_(d.title), date: str_(d.date), amount: Number(d.amount) || 0, detail: str_(d.detail),
    memberIds: str_(d.memberIds).split(',').filter(Boolean), status: str_(d.status) || 'open', createdByName: str_(d.createdByName),
    mode: str_(d.mode) === 'weekly' ? 'weekly' : 'once', weeks: str_(d.weeks).split(',').filter(Boolean),
  }));
  const payments = readRows_(SHEET_DUES_PAY, DUES_PAY_HEADERS).map(p => ({
    id: str_(p.id), date: str_(p.date), dueId: str_(p.dueId), memberId: str_(p.memberId), memberName: str_(p.memberName),
    amount: Number(p.amount) || 0, note: str_(p.note), recordedByName: str_(p.recordedByName), recordedAt: str_(p.recordedAt),
    status: str_(p.status) || 'active', voidReason: str_(p.voidReason), voidByName: str_(p.voidByName), period: str_(p.period),
  }));
  return { members, dues, payments };
}

function findDue_(id) {
  const d = readRows_(SHEET_DUES, DUES_HEADERS).filter(x => str_(x.id) === String(id) && str_(x.status) !== 'deleted')[0];
  if (!d) throw new Error('ไม่พบรอบเก็บเงิน');
  return d;
}

function saveDue_(b) {
  const user = requireSession_(b.token, 'dues');
  const sheet = duesSheet_(SHEET_DUES, DUES_HEADERS);
  const title = clean_(b.title, 150);
  if (!title) throw new Error('กรุณาระบุชื่อรายการเก็บเงิน');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) throw new Error('วันที่ไม่ถูกต้อง');
  const amount = money_(b.amount);
  if (!(amount >= 0) || amount > 100000) throw new Error('จำนวนเงินต่อคนไม่ถูกต้อง');
  const ids = (Array.isArray(b.memberIds) ? b.memberIds : []).map(String).filter(x => /^[\w-]{1,64}$/.test(x));
  if (!ids.length) throw new Error('กรุณาเลือกสมาชิกอย่างน้อย 1 คน');
  const mode = b.mode === 'weekly' ? 'weekly' : 'once';
  const now = new Date().toISOString();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (b.id) {
      const row = findRow_(SHEET_DUES, b.id);
      const cur = sheet.getRange(row, 1, 1, DUES_HEADERS.length).getValues()[0];
      const v = Object.fromEntries(DUES_HEADERS.map((h, i) => [h, cur[i]]));
      Object.assign(v, { title, date: b.date, amount, detail: clean_(b.detail, 1000), memberIds: ids.join(','), updatedAt: now });
      if (!v.mode) v.mode = mode;
      sheet.getRange(row, 1, 1, DUES_HEADERS.length).setValues([DUES_HEADERS.map(h => v[h])]);
      return { id: String(b.id) };
    }
    const id = Utilities.getUuid();
    const v = { id, title, date: b.date, amount, detail: clean_(b.detail, 1000), memberIds: ids.join(','), status: 'open',
      createdByName: user.name, createdAt: now, updatedAt: now, mode, weeks: mode === 'weekly' ? weekStart_(b.date) : '' };
    sheet.appendRow(DUES_HEADERS.map(h => v[h]));
    return { id };
  } finally {
    lock.releaseLock();
  }
}

function setDueStatus_(b) {
  requireSession_(b.token, 'dues');
  duesSheet_(SHEET_DUES, DUES_HEADERS);
  findDue_(b.id);
  const row = findRow_(SHEET_DUES, b.id);
  sheet_(SHEET_DUES).getRange(row, DUES_HEADERS.indexOf('status') + 1).setValue(b.status === 'closed' ? 'closed' : 'open');
  return true;
}

function deleteDue_(b) {
  requireSession_(b.token, 'dues');
  duesSheet_(SHEET_DUES, DUES_HEADERS);
  const paid = readRows_(SHEET_DUES_PAY, DUES_PAY_HEADERS).some(p => str_(p.dueId) === String(b.id) && str_(p.status) !== 'void');
  if (paid) throw new Error('รอบนี้มีการรับเงินแล้ว — ยกเลิกรายการรับเงินทั้งหมดก่อน หรือกด “ปิดรอบ” แทน');
  const row = findRow_(SHEET_DUES, b.id);
  sheet_(SHEET_DUES).getRange(row, DUES_HEADERS.indexOf('status') + 1).setValue('deleted');
  return true;
}

// บันทึกรับเงินหลายคนในครั้งเดียว: items = [{ memberId, amount, note }]
function recordDues_(b) {
  const user = requireSession_(b.token, 'dues');
  const sheet = duesSheet_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
  const due = findDue_(b.dueId);
  if (str_(due.status) === 'closed') throw new Error('รอบนี้ปิดแล้ว — กด “เปิดรอบอีกครั้ง” ก่อนรับเงิน');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) throw new Error('วันที่รับเงินไม่ถูกต้อง');
  const allowed = str_(due.memberIds).split(',');
  const items = (Array.isArray(b.items) ? b.items : []).filter(i => allowed.indexOf(String(i.memberId)) >= 0);
  if (!items.length) throw new Error('ไม่มีรายชื่อที่จะบันทึก');
  const members = {};
  readRows_(SHEET_MEMBERS, MEMBER_HEADERS).forEach(m => (members[str_(m.id)] = m));
  const now = new Date().toISOString();
  const rows = items.map(i => {
    const amount = money_(i.amount);
    if (!(amount > 0) || amount > 100000) throw new Error('จำนวนเงินไม่ถูกต้อง');
    const m = members[String(i.memberId)] || {};
    const v = { id: Utilities.getUuid(), date: b.date, dueId: str_(due.id), dueTitle: str_(due.title), memberId: String(i.memberId),
      studentId: str_(m.studentId), memberName: str_(m.name), classroom: str_(m.classroom), amount, note: clean_(i.note, 200),
      recordedByName: user.name, recordedAt: now, status: 'active', voidReason: '', voidByName: '', voidAt: '' };
    return DUES_PAY_HEADERS.map(h => v[h]);
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const start = sheet.getLastRow() + 1;
    sheet.getRange(start, 1, rows.length, DUES_PAY_HEADERS.length).setValues(rows);
    sheet.getRange(start, DUES_PAY_HEADERS.indexOf('amount') + 1, rows.length, 1).setNumberFormat('#,##0.00');
    return { saved: rows.length };
  } finally {
    lock.releaseLock();
  }
}

function voidDuesPayment_(b) {
  const user = requireSession_(b.token, 'dues');
  const reason = clean_(b.reason, 300);
  if (!reason) throw new Error('กรุณาระบุเหตุผลการยกเลิก');
  duesSheet_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const row = findRow_(SHEET_DUES_PAY, b.id);
    const col = DUES_PAY_HEADERS.indexOf('status') + 1;
    const s = sheet_(SHEET_DUES_PAY);
    if (s.getRange(row, col).getValue() === 'void') throw new Error('รายการนี้ถูกยกเลิกแล้ว');
    s.getRange(row, col, 1, 4).setValues([['void', reason, user.name, new Date().toISOString()]]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- เก็บเงินรายสัปดาห์ (ตารางชื่อ × สัปดาห์) ---------- */
// วันจันทร์ของสัปดาห์ที่มีวันนั้น
function weekStart_(iso) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function weeklyDue_(id) {
  const d = findDue_(id);
  if (str_(d.mode) !== 'weekly') throw new Error('รายการนี้ไม่ใช่การเก็บรายสัปดาห์');
  return d;
}

// เพิ่มสัปดาห์ใหม่ในตาราง — สมาชิกที่พ้นสภาพแล้วถูกยกเว้นให้อัตโนมัติ
function addDueWeek_(b) {
  const user = requireSession_(b.token, 'dues');
  duesSheet_(SHEET_DUES, DUES_HEADERS);
  const sheetPay = duesSheet_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.week || ''))) throw new Error('วันที่ไม่ถูกต้อง');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = weeklyDue_(b.id);
    const weeks = str_(d.weeks).split(',').filter(Boolean);
    const week = String(b.week);
    if (weeks.indexOf(week) >= 0) throw new Error('มีสัปดาห์นี้ในตารางแล้ว');
    weeks.push(week);
    weeks.sort();
    const row = findRow_(SHEET_DUES, b.id);
    sheet_(SHEET_DUES).getRange(row, DUES_HEADERS.indexOf('weeks') + 1).setValue(weeks.join(','));
    const inactive = {};
    readRows_(SHEET_MEMBERS, MEMBER_HEADERS).forEach(m => { if (str_(m.active) === 'false') inactive[str_(m.id)] = m; });
    const now = new Date().toISOString();
    const rows = str_(d.memberIds).split(',').filter(id => inactive[id]).map(id => duesRow_(d, inactive[id], id, {
      date: week, amount: 0, note: 'พ้นสภาพ', status: 'exempt', period: week, recordedByName: user.name, recordedAt: now }));
    if (rows.length) sheetPay.getRange(sheetPay.getLastRow() + 1, 1, rows.length, DUES_PAY_HEADERS.length).setValues(rows);
    return { weeks };
  } finally {
    lock.releaseLock();
  }
}

function removeDueWeek_(b) {
  requireSession_(b.token, 'dues');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = weeklyDue_(b.id);
    const used = readRows_(SHEET_DUES_PAY, DUES_PAY_HEADERS).some(p => str_(p.dueId) === str_(d.id) && str_(p.period) === String(b.week) && str_(p.status) === 'active');
    if (used) throw new Error('สัปดาห์นี้มีคนจ่ายเงินแล้ว — เอาช่องที่จ่ายออกก่อนจึงลบสัปดาห์ได้');
    const weeks = str_(d.weeks).split(',').filter(w => w && w !== String(b.week));
    sheet_(SHEET_DUES).getRange(findRow_(SHEET_DUES, b.id), DUES_HEADERS.indexOf('weeks') + 1).setValue(weeks.join(','));
    return { weeks };
  } finally {
    lock.releaseLock();
  }
}

function duesRow_(d, m, memberId, o) {
  const v = Object.assign({ id: Utilities.getUuid(), dueId: str_(d.id), dueTitle: str_(d.title), memberId: String(memberId),
    studentId: str_(m && m.studentId), memberName: str_(m && m.name), classroom: str_(m && m.classroom), note: '',
    voidReason: '', voidByName: '', voidAt: '' }, o);
  return DUES_PAY_HEADERS.map(h => v[h]);
}

// บันทึกการแก้ไขตารางรายสัปดาห์ทีเดียว: paid = [{memberId, period}] รับเงินคนละ amount,
// exempt = [{memberId, period, note}] ยกเว้น, clear = [paymentId] เอาช่องนั้นออก (บันทึกเป็นยกเลิก)
function saveDueGrid_(b) {
  const user = requireSession_(b.token, 'dues');
  const sheet = duesSheet_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) throw new Error('วันที่รับเงินไม่ถูกต้อง');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = weeklyDue_(b.dueId);
    if (str_(d.status) === 'closed') throw new Error('รายการนี้ปิดแล้ว — กด “เปิดรอบอีกครั้ง” ก่อนแก้ไข');
    const amount = money_(d.amount);
    const weeks = str_(d.weeks).split(',');
    const allowed = str_(d.memberIds).split(',');
    const members = {};
    readRows_(SHEET_MEMBERS, MEMBER_HEADERS).forEach(m => (members[str_(m.id)] = m));
    const existing = readRows_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
    const taken = {};
    existing.forEach(p => { if (str_(p.dueId) === str_(d.id) && str_(p.status) !== 'void' && str_(p.period)) taken[str_(p.memberId) + '|' + str_(p.period)] = true; });
    // เอาช่องออกก่อน เพื่อให้เปลี่ยนจาก "ยกเว้น" เป็น "จ่ายแล้ว" ได้ในครั้งเดียว
    const clear = (Array.isArray(b.clear) ? b.clear : []).map(String);
    const now = new Date().toISOString();
    if (clear.length) {
      const col = DUES_PAY_HEADERS.indexOf('status') + 1;
      const ids = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 1).getValues().map(r => String(r[0]));
      existing.forEach((p, i) => {
        if (clear.indexOf(str_(p.id)) < 0 || str_(p.dueId) !== str_(d.id) || str_(p.status) === 'void') return;
        const rowNum = ids.indexOf(str_(p.id)) + 2;
        sheet.getRange(rowNum, col, 1, 4).setValues([['void', 'แก้ไขในตาราง', user.name, now]]);
        delete taken[str_(p.memberId) + '|' + str_(p.period)];
      });
    }
    const rows = [];
    const ok = (c) => allowed.indexOf(String(c.memberId)) >= 0 && weeks.indexOf(String(c.period)) >= 0 && !taken[c.memberId + '|' + c.period];
    (Array.isArray(b.paid) ? b.paid : []).filter(ok).forEach(c => {
      taken[c.memberId + '|' + c.period] = true;
      rows.push(duesRow_(d, members[String(c.memberId)], c.memberId, { date: b.date, amount, status: 'active', period: String(c.period), recordedByName: user.name, recordedAt: now }));
    });
    (Array.isArray(b.exempt) ? b.exempt : []).filter(ok).forEach(c => {
      taken[c.memberId + '|' + c.period] = true;
      rows.push(duesRow_(d, members[String(c.memberId)], c.memberId, { date: String(c.period), amount: 0, note: clean_(c.note, 100) || 'ยกเว้น', status: 'exempt', period: String(c.period), recordedByName: user.name, recordedAt: now }));
    });
    if (rows.length) {
      const start = sheet.getLastRow() + 1;
      sheet.getRange(start, 1, rows.length, DUES_PAY_HEADERS.length).setValues(rows);
      sheet.getRange(start, DUES_PAY_HEADERS.indexOf('amount') + 1, rows.length, 1).setNumberFormat('#,##0.00');
    }
    return { saved: rows.length, cleared: clear.length };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- นำเข้าประวัติจากชีตเดิม "เช็คเก็บเงิน" (รันครั้งเดียวจากตัวแก้ไข) ----------
 * ช่องมีสี = จ่ายแล้ว, ไม่มีสี = ยังไม่จ่าย, ช่องที่เขียนว่า ลาออก/ออก/ย้ายรร. = ยกเว้นตั้งแต่สัปดาห์นั้น
 * คอลัมน์ E–Q คือสัปดาห์ (คอลัมน์ "-" สองช่องไม่ได้เก็บ จึงข้าม) */
function importLegacyDues() {
  const SRC = '19kz1C6uAAPHfLh2NX5Poc3joJ2NMTfYdoNf0HzqLraU';
  const TITLE = 'เงินสภารายสัปดาห์ ปีการศึกษา 2569';
  const WEEKS = ['2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31', '2026-09-07', null, null,
    '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-12-01'];
  const AMOUNT = 5, WHO = 'นำเข้าจากชีตเดิม';
  const duesS = duesSheet_(SHEET_DUES, DUES_HEADERS);
  const payS = duesSheet_(SHEET_DUES_PAY, DUES_PAY_HEADERS);
  if (readRows_(SHEET_DUES, DUES_HEADERS).some(d => str_(d.title) === TITLE && str_(d.status) !== 'deleted')) throw new Error('นำเข้าไปแล้ว');
  const norm = (s) => String(s || '').replace(/\s/g, '').replace(/เเ/g, 'แ').replace(/[ิ์]/g, '');
  const all = readRows_(SHEET_MEMBERS, MEMBER_HEADERS);
  const byName = {};
  all.forEach(m => (byName[norm(m.name)] = m));
  // สมาชิกที่พ้นสภาพแล้วรวมด้วยถ้ามีชื่อในชีตเดิม (เก็บประวัติที่จ่ายก่อนออก)
  const inSheet = {};
  SpreadsheetApp.openById(SRC).getSheetByName('เก็บเงินสภา').getRange(5, 2, 80, 1).getDisplayValues().forEach(r => (inSheet[norm(r[0])] = true));
  const members = all.filter(m => str_(m.active) !== 'false' || inSheet[norm(m.name)]);
  const src = SpreadsheetApp.openById(SRC).getSheetByName('เก็บเงินสภา');
  const n = 80, range = src.getRange(5, 1, n, 17);
  const text = range.getDisplayValues(), bg = range.getBackgrounds();
  const weeks = WEEKS.filter(Boolean);
  const now = new Date().toISOString();
  const due = { id: Utilities.getUuid(), title: TITLE, date: weeks[0], amount: AMOUNT,
    detail: 'เก็บทุกสัปดาห์ คนละ 5 บาท · ประวัติ ส.ค.–ธ.ค. 2569 นำเข้าจากชีต “เช็คเก็บเงิน”',
    memberIds: members.map(m => str_(m.id)).join(','), status: 'open', createdByName: WHO, createdAt: now, updatedAt: now,
    mode: 'weekly', weeks: weeks.join(',') };
  const rows = [], seen = {}, missing = [];
  let paidCells = 0, exemptCells = 0;
  for (let r = 0; r < n; r++) {
    const m = byName[norm(text[r][1])];
    if (!m) { if (text[r][1]) missing.push(text[r][1]); continue; }
    seen[str_(m.id)] = true;
    let gone = '';
    WEEKS.forEach((w, k) => {
      const c = 4 + k, t = String(text[r][c]).trim(), col = String(bg[r][c]).toLowerCase();
      if (t && /ออก|ย้าย/.test(t)) gone = t;
      if (!w) return;
      if (gone) {
        exemptCells++;
        rows.push(duesRow_(due, m, m.id, { date: w, amount: 0, note: gone, status: 'exempt', period: w, recordedByName: WHO, recordedAt: now }));
      } else if (col && col !== '#ffffff' && col !== '#ff0000') {
        paidCells++;
        rows.push(duesRow_(due, m, m.id, { date: w, amount: AMOUNT, note: 'นำเข้าจากชีตเดิม', status: 'active', period: w, recordedByName: WHO, recordedAt: now }));
      }
    });
  }
  // สมาชิกบนเว็บที่ไม่มีในชีตเดิม: ยกเว้นสัปดาห์ที่ผ่านมา (เหรัญญิกแก้ได้ในตาราง)
  const extra = members.filter(m => !seen[str_(m.id)] && str_(m.active) !== 'false');
  extra.forEach(m => weeks.forEach(w => {
    exemptCells++;
    rows.push(duesRow_(due, m, m.id, { date: w, amount: 0, note: 'ไม่มีในชีตเดิม', status: 'exempt', period: w, recordedByName: WHO, recordedAt: now }));
  }));
  duesS.appendRow(DUES_HEADERS.map(h => due[h]));
  if (rows.length) {
    const start = payS.getLastRow() + 1;
    payS.getRange(start, 1, rows.length, DUES_PAY_HEADERS.length).setValues(rows);
    payS.getRange(start, DUES_PAY_HEADERS.indexOf('amount') + 1, rows.length, 1).setNumberFormat('#,##0.00');
  }
  const msg = `นำเข้าแล้ว: จ่าย ${paidCells} ช่อง (${paidCells * AMOUNT} บาท), ยกเว้น ${exemptCells} ช่อง, ไม่พบชื่อบนเว็บ: ${missing.join(', ') || '-'}, มีบนเว็บแต่ไม่มีในชีต: ${extra.map(m => m.name).join(', ') || '-'}`;
  Logger.log(msg);
  return msg;
}

// ล้างข้อมูลที่ importLegacyDues นำเข้า (ใช้เมื่อต้องนำเข้าใหม่)
function undoLegacyDues() {
  const TITLE = 'เงินสภารายสัปดาห์ ปีการศึกษา 2569';
  const duesS = sheet_(SHEET_DUES), payS = sheet_(SHEET_DUES_PAY);
  const ids = [];
  const dv = duesS.getDataRange().getValues();
  for (let r = dv.length - 1; r >= 1; r--) if (String(dv[r][1]) === TITLE && String(dv[r][7]) === 'นำเข้าจากชีตเดิม') { ids.push(String(dv[r][0])); duesS.deleteRow(r + 1); }
  const pv = payS.getDataRange().getValues();
  const dueCol = DUES_PAY_HEADERS.indexOf('dueId');
  let n = 0;
  for (let r = pv.length - 1; r >= 1; r--) if (ids.indexOf(String(pv[r][dueCol])) >= 0) { n++; }
  // แถวที่นำเข้าอยู่ติดกันท้ายชีต จึงลบเป็นช่วงเดียว
  const keep = pv.filter((row, i) => i === 0 || ids.indexOf(String(row[dueCol])) < 0);
  if (n) {
    payS.getRange(1, 1, pv.length, pv[0].length).clearContent();
    payS.getRange(1, 1, keep.length, pv[0].length).setValues(keep);
  }
  Logger.log('ลบรายการ ' + ids.length + ' รายการ และแถวรับเงิน ' + n + ' แถว');
}
