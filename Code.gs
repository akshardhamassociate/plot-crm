/**
 * ============================================================
 *  AKSHARDHAM ASSOCIATES — Smart Call Log (Code.gs)
 *  Sab kuch ek file me: Call Log + Assign-notification + AI Call Audit + Huddle→Sheet
 *  + Talking Agent "Saathi" (voice assistant).
 *
 *  SETUP (ek-ek baar):
 *   • setupSheets()        → sheets + columns ready
 *   • Script Properties:
 *        FIREBASE_SA  = service account JSON (notification ke liye)
 *        GEMINI_KEY   = Gemini API key       (audit + AI-lead + Saathi ka dimaag — FREE)
 *        SARVAM_KEY   = Sarvam API key        (Saathi voice — STT/TTS)
 *   • installAssignNotify()→ assign notification auto (har 5 min)
 *   • installCallAudit()   → calllog recordings auto-audit (har 10 min)
 *   • installWeeklyBackup()→ Firestore ka weekly backup Drive me (har Sunday)
 *  Har request me Firebase login token (idt) zaroori — bina login koi data nahi milta.
 *
 *  Deploy change ke baad: Deploy → Manage deployments → Edit → New version → Deploy
 * ============================================================
 */

// ─── SHEET NAMES ──────────────────────────────────────────
const SHEET_LOGS       = 'logs';
const SHEET_CONTACTS   = 'contacts';
const SHEET_USERS      = 'users';
const SHEET_CATEGORIES = 'categories';
const SHEET_HUDDLE     = 'huddle';   // Huddle standups yahan mirror hote hain (tracking)

const CONTACT_COLS = ['ID', 'User', 'Name', 'Mobile', 'Category', 'Saved At', 'assignedTo', 'Feedback', 'CallDate'];
const LOG_COLS = ['id','uid','user','date','cat','name','mob','purpose','resp','action','next','comment','dur','hasRec','ts'];
const USER_COLS = ['id','name','pw','role','tc'];
const CAT_COLS = ['name'];
const HUDDLE_COLS = ['Timestamp','Date','Name','Type','Task','Status','Remark','Proof'];


// ══════════════════════════════════════════════════════════
//  doGet — App se sync pull (JSONP)
// ══════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════
//  LOGIN CHECK — har request me Firebase login token (idt) zaroori.
//  Firestore rules jaisa hi: koi bhi logged-in team member = allow, bahar wala = block.
//  FB_WEB_KEY public Firebase web key hai (index.html me bhi hai) — secret nahi.
// ══════════════════════════════════════════════════════════
var FB_WEB_KEY = 'AIzaSyCZ_kgx4ErVZjw0YYPyJiCT70DFyE0HUTA';
function _authEmail(idt) {
  if (!idt) return '';
  var cache = CacheService.getScriptCache();
  var ck = 'idt_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(idt))).slice(0, 43);
  var hit = cache.get(ck); if (hit) return hit;
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB_WEB_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken: String(idt) })
  });
  if (res.getResponseCode() !== 200) return '';
  var u = (JSON.parse(res.getContentText()).users || [])[0];
  var email = (u && u.email && !u.disabled) ? String(u.email).toLowerCase() : '';
  if (email) cache.put(ck, email, 600);   // 10 min — har call pe Google se dobara na poochhna pade
  return email;
}
function _cbName(e) {   // JSONP callback ka naam — sirf safe characters
  var c = (e && e.parameter && e.parameter.callback) || 'callback';
  return /^[A-Za-z0-9_$.]{1,64}$/.test(c) ? c : 'callback';
}

function doGet(e) {
  const cb = _cbName(e);
  if (!_authEmail(e && e.parameter && e.parameter.idt)) {
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify({ error: 'AUTH: login zaroori hai — app band karke dobara kholo / login karo' }) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  // Talking agent "Saathi" — app poochta hai ?agentTurn=1&msgs=<JSON>&audio=<url?>
  if (e && e.parameter && e.parameter.agentTurn) {
    return _agentOut(e);
  }

  // Recording playback URL — app poochta hai ?rec=<logId>
  if (e && e.parameter && e.parameter.rec) {
    let recUrl = '';
    try { recUrl = findRecUrl(String(e.parameter.rec)); } catch (er) {}
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify({ recUrl: recUrl }) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  // AI audit — plot-crm poochta hai ?audit=<recording URL> (Cloudinary). Gemini audit JSON wapas.
  if (e && e.parameter && e.parameter.audit) {
    var _a = {};
    try { _a = auditFromUrl(String(e.parameter.audit), e.parameter.who); } catch (er) { _a = { error: er.message }; }
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify(_a) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  // AI lead entry — plot-crm poochta hai ?parseLead=<hinglish text>. Gemini se lead-fields JSON wapas.
  if (e && e.parameter && e.parameter.parseLead) {
    var _p = {};
    try { _p = parseLeadFromText(String(e.parameter.parseLead)); } catch (er) { _p = { error: er.message }; }
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify(_p) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const rawUsers = readSheet(ss, SHEET_USERS);
    const usersFull = rawUsers.map(u => ({
      id   : u['login id'] || u['loginid'] || u['id']       || '',
      name : u['name']     || '',
      pw   : u['password'] || u['pw']      || '',
      role : u['role']     || '',
      tc   : u['telecaller'] === 'yes' || u['tc'] === 'true' || u['tc'] === true
    })).filter(u => u.id && u.pw);

    const users = usersFull.map(u => ({ id: u.id, name: u.name, role: u.role, tc: u.tc }));

    const categories = readSheet(ss, SHEET_CATEGORIES)
                         .map(r => r.name || r.category || '')
                         .filter(Boolean);

    const rawContacts = readSheet(ss, SHEET_CONTACTS);

    const contacts = rawContacts.map(r => {
      const rawUid = r['assignedto'] || r['uid'] || '';
      const uid    = normalizeUid(rawUid, usersFull);
      const uObj   = usersFull.find(u => u.id === uid);
      return {
        id         : r['id']         || r['ID']         || '',
        uid        : uid,
        user       : uObj ? uObj.name : (r['user'] || r['User'] || ''),
        name       : r['name']       || r['Name']       || '',
        mob        : r['mobile']     || r['Mobile']     || r['mob'] || '',
        cat        : r['category']   || r['Category']   || r['cat'] || 'Customer',
        feedback   : r['feedback']   || '',
        callDate   : r['calldate']   || r['call date']  || '',
        assignedTo : uid,
        ts         : r['saved at']   || r['ts']         || '',
        notified   : r['notified']   || ''   // assign hone ki tareekh (YYYY-MM-DD); purane rows me 'yes'
      };
    }).filter(r => {
      const mob = String(r.mob || '').replace(/\s/g,'');
      return mob && /^[+\d]{7,15}$/.test(mob);
    });

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    const rawLogs = readSheet(ss, SHEET_LOGS);
    let _logIdx = 0;
    const logs = rawLogs
      .filter(r => r['uid'] && ((r['date'] || (r['ts']||'').slice(0,10) || '') >= cutoffStr))
      .map(r => {
        _logIdx++;
        const autoId = r['id'] || ('SL' + _logIdx + '_' + (r['uid']||'').slice(0,4) + (r['date']||'').replace(/-/g,''));
        return {
          id      : autoId,
          uid     : r['uid']     || '',
          user    : r['user']    || '',
          date    : r['date']    || (r['ts'] || '').slice(0, 10),
          cat     : r['cat']     || '',
          name    : r['name']    || '',
          mob     : r['mob']     || '',
          purpose : r['purpose'] || '',
          resp    : r['resp']    || '',
          action  : r['action']  || '',
          next    : r['next']    || '',
          comment : r['comment'] || '',
          dur     : r['dur']     || '',
          hasRec  : r['hasrec'] === 'true' || r['hasrec'] === true,
          audScore : r['auditscore']  || '',
          audChecks: r['auditchecks'] || '',
          audNote  : r['auditnote']   || '',
          audIssues: r['auditissues'] || '',
          callStatus: r['callstatus'] || '',
          callStatusLabel: r['callstatuslabel'] || '',
          ts      : r['ts']      || r['date'] || ''
        };
      })
      .filter(r => r.uid);

    const payload = { users, categories, contacts, logs };

    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify(payload) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);

  } catch(err) {
    const payload = { error: err.message };
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify(payload) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
}


// ══════════════════════════════════════════════════════════
//  doPost — App se data save (LockService se serialized)
// ══════════════════════════════════════════════════════════
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (pe) { body = {}; }
  const email = _authEmail(body.idt);
  if (!email) {   // login check — lock lene se pehle
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'AUTH: login zaroori hai' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // My Plate (Google Sheet) — likhne wale kaam apna lock khud lete hain, padhna bina ruke
  if (body.type === 'plate') {
    return ContentService.createTextOutput(JSON.stringify(mpHandle_(email, body.action, body.data || {}))).setMimeType(ContentService.MimeType.JSON);
  }

  if (body.type === 'stt') {   // lock nahi chahiye — kuch likhta nahi
    let out;
    try { const k = PropertiesService.getScriptProperties().getProperty('SARVAM_KEY'); if (!k) throw new Error('SARVAM_KEY set nahi hai — Admin se kaho.');
      out = { ok: true, data: { text: sttOnly_((body.record || {}).url, function (u) { return _sarvamSTT(k, u, 'translit'); }) } }; }
    catch (er) { out = { ok: false, error: er.message }; }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }

  // Call audit — lock se pehle: AI 20-40 sec leta hai, tab tak baaki team ke save ruk jaate
  if (body.type === 'audit') {
    let out;
    try { const a = body.record || {}; out = { ok: true, data: auditFromUrl(String(a.url || ''), a.who, a) }; }
    catch (er) { out = { ok: false, error: er.message }; }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch (lockErr) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Server busy, please retry' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    const type   = body.type;
    const record = body.record || {};
    const ss     = SpreadsheetApp.getActiveSpreadsheet();

    if (type === 'log') {
      saveLog(ss, record);
    } else if (type === 'contact') {
      if (record.action === 'delete') {
        deleteContact(ss, record);
      } else {
        saveContact(ss, record);
      }
    } else if (type === 'member') {
      saveMember(ss, record);
    } else if (type === 'category') {
      saveCategory(ss, record);
    } else if (type === 'recording') {
      saveRecordingToDrive(record);
    } else if (type === 'huddle') {
      huddleToSheet_(ss, record);
    } else if (type === 'tag') {
      tagNotify_(record);
    } else if (type === 'work') {
      saveWork_(ss, record);
    } else if (type === 'kra_sync') {
      const r = kraSyncFromApp_(email);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, data: r })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch(err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

// ══════════════════════════════════════════════════════════
//  SAVE FUNCTIONS
// ══════════════════════════════════════════════════════════
function saveLog(ss, rec) {
  const sheet = getOrCreateSheet(ss, SHEET_LOGS, LOG_COLS);
  upsertRow(sheet, LOG_COLS, rec, 'id');
  // Call ka nateeja (Daily Synopsis) — LOG_COLS ke baad wale columns me Audit* bhi hain, isliye header ke naam se likho
  if (rec.callStatus != null) {
    _setRowExtra(sheet, rec.id, 'CallStatus', rec.callStatus);
    _setRowExtra(sheet, rec.id, 'CallStatusLabel', rec.callStatusLabel || '');
  }
}
function _setRowExtra(sheet, id, col, val) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim().toLowerCase());
  let c = headers.indexOf(col.toLowerCase()) + 1;
  if (!c) { c = lastCol + 1; sheet.getRange(1, c).setValue(col).setFontWeight('bold').setBackground('#15242c').setFontColor('#ffffff'); }
  const ids = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
  for (let i = ids.length - 1; i >= 1; i--) {
    if (String(ids[i][0]) === String(id)) { sheet.getRange(i + 1, c).setValue(val); return; }
  }
}

function saveContact(ss, rec) {
  const sheet = getOrCreateSheet(ss, SHEET_CONTACTS, CONTACT_COLS);
  const row = [
    rec.id       || '',
    rec.user     || '',
    rec.name     || '',
    rec.mob      || '',
    rec.cat      || 'Customer',
    rec.ts       || new Date().toISOString(),
    rec.uid      || '',
    rec.feedback || '',
    rec.callDate || ''
  ];
  const idColIdx = 0;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idColIdx]) === String(rec.id)) {
      sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
      return;
    }
  }
  sheet.appendRow(row);
}

function deleteContact(ss, rec) {
  const sheet = ss.getSheetByName(SHEET_CONTACTS);
  if (!sheet) return;
  const mob = String(rec.mob || '').replace(/\s+/g, '');
  if (!mob) return;
  const mobIdx = CONTACT_COLS.indexOf('Mobile');
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    const rowMob = String(data[i][mobIdx] || '').replace(/\s+/g, '');
    if (rowMob === mob) {
      sheet.deleteRow(i + 1);
    }
  }
}

function saveMember(ss, rec) {
  const sheet = getOrCreateSheet(ss, SHEET_USERS, USER_COLS);
  const action = rec.action || 'add';
  if (action === 'delete') {
    deleteRow(sheet, USER_COLS, 'id', rec.id);
    return;
  }
  if (!rec.pw) {
    const existing = readSheet(ss, SHEET_USERS).find(u => String(u['id'] || u['login id'] || u['loginid'] || '') === String(rec.id || ''));
    if (existing) rec.pw = existing['pw'] || existing['password'] || '';
  }
  upsertRow(sheet, USER_COLS, rec, 'id');
}

function saveCategory(ss, rec) {
  const sheet = getOrCreateSheet(ss, SHEET_CATEGORIES, CAT_COLS);
  const action = rec.action || 'add';
  if (action === 'remove') {
    deleteRow(sheet, CAT_COLS, 'name', rec.name);
  } else {
    const existing = readSheet(ss, SHEET_CATEGORIES).map(r => r.name || '');
    if (!existing.includes(rec.name)) {
      sheet.appendRow([rec.name]);
    }
  }
}

// ── HUDDLE → SHEET ── standup (kal ka kaam / aaj ke task / issues) "huddle" tab me.
//    Re-save/edit pe same date+name ki purani rows hata ke nayi daalta hai (no duplicate).
//    Naye data me yesterday/tasks = array-of-object; purane me string/string-array —
//    _taskArr_/_strArr_ dono ko handle kar lete hain.
function _taskArr_(v) {
  if (!v) return [];
  if (typeof v === 'string') return v.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t: t }));
  if (!Array.isArray(v)) v = [v];
  return v.map(function (x) {
    if (x == null) return null;
    if (typeof x === 'string') return x.trim() ? { t: x.trim() } : null;
    return { t: x.t || x.text || '', st: x.st || '', rm: x.rm || '', proofUrl: x.proofUrl || '' };
  }).filter(Boolean);
}
function _strArr_(v) {
  if (!v) return [];
  if (typeof v === 'string') v = [v];
  if (!Array.isArray(v)) v = [v];
  return v.map(function (x) { return typeof x === 'string' ? x.trim() : (x && x.t ? String(x.t).trim() : ''); }).filter(Boolean);
}
function huddleToSheet_(ss, rec) {
  const sheet = getOrCreateSheet(ss, SHEET_HUDDLE, HUDDLE_COLS);
  const date = rec.date || '', name = rec.name || '';
  const data = sheet.getDataRange().getValues();   // col1=Date, col2=Name
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][1]) === String(date) && String(data[i][2]) === String(name)) sheet.deleteRow(i + 1);
  }
  const now = new Date(), rows = [];
  _taskArr_(rec.yesterday).forEach(x => rows.push([now, date, name, 'Kal',   x.t || '', x.st || '', x.rm || '', x.proofUrl || '']));
  _taskArr_(rec.tasks)    .forEach(x => rows.push([now, date, name, 'Aaj',   x.t || '', x.st || '', x.rm || '', x.proofUrl || '']));
  _strArr_(rec.issues)    .forEach(t => rows.push([now, date, name, 'Issue', t, '', '', '']));
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HUDDLE_COLS.length).setValues(rows);
}


// ══════════════════════════════════════════════════════════
//  CALL RECORDINGS -> GOOGLE DRIVE
// ══════════════════════════════════════════════════════════
function recFolder() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('REC_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('Akshardham Call Recordings');
  props.setProperty('REC_FOLDER_ID', f.getId());
  return f;
}
function saveRecordingToDrive(rec) {
  if (!rec || !rec.id || !rec.data) return;
  const folder = recFolder();
  const name = rec.name || (rec.id + '.m4a');
  const ex = folder.getFilesByName(name);
  while (ex.hasNext()) ex.next().setTrashed(true);
  const blob = Utilities.newBlob(Utilities.base64Decode(rec.data), rec.mime || 'audio/mpeg', name);
  const file = folder.createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
}
function findRecUrl(recId) {
  const folder = recFolder();
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const n = f.getName();
    const base = n.indexOf('.') >= 0 ? n.slice(0, n.lastIndexOf('.')) : n;
    if (n === recId || base === recId) {
      return 'https://drive.google.com/uc?export=download&id=' + f.getId();
    }
  }
  return '';
}


// ══════════════════════════════════════════════════════════
//  UID NORMALIZATION
// ══════════════════════════════════════════════════════════
function levenshtein(a, b) {
  a = String(a); b = String(b);
  const m = a.length, n = b.length;
  const dp = [];
  for (let i = 0; i <= m; i++) dp.push([i]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i-1] === b[j-1]
        ? dp[i-1][j-1]
        : 1 + Math.min(dp[i-1][j-1], dp[i-1][j], dp[i][j-1]);
    }
  }
  return dp[m][n];
}

function normalizeUid(uid, users) {
  if (!uid) return '';
  const clean = String(uid).trim().toLowerCase();
  let match = users.find(u => u.id.toLowerCase().trim() === clean);
  if (match) return match.id;
  match = users.find(u => u.name.toLowerCase().replace(/\s+/g,'') === clean.replace(/\s+/g,''));
  if (match) return match.id;
  let best = null, bestDist = 3;
  users.forEach(u => {
    const d = levenshtein(clean, u.id.toLowerCase().trim());
    if (d < bestDist) { bestDist = d; best = u; }
  });
  if (best) return best.id;
  return uid;
}


// ══════════════════════════════════════════════════════════
//  UTILITY FUNCTIONS
// ══════════════════════════════════════════════════════════
function readSheet(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(h => String(h).trim().toLowerCase());
  const tz = Session.getScriptTimeZone();
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      if (h) {
        const val = row[i];
        if (val instanceof Date && !isNaN(val)) {
          obj[h] = Utilities.formatDate(val, tz, 'yyyy-MM-dd');
        } else {
          obj[h] = String(val != null ? val : '').trim();
        }
      }
    });
    return obj;
  }).filter(r => Object.values(r).some(v => v !== ''));
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    const hRange = sheet.getRange(1, 1, 1, headers.length);
    hRange.setFontWeight('bold');
    hRange.setBackground('#15242c');
    hRange.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertRow(sheet, headers, rec, keyField) {
  const keyIdx = headers.indexOf(keyField);
  if (keyIdx < 0 || !rec[keyField]) {
    sheet.appendRow(headers.map(h => rec[h] != null ? rec[h] : ''));
    return;
  }
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][keyIdx]) === String(rec[keyField])) {
      sheet.getRange(i + 1, 1, 1, headers.length)
           .setValues([headers.map(h => rec[h] != null ? rec[h] : '')]);
      return;
    }
  }
  sheet.appendRow(headers.map(h => rec[h] != null ? rec[h] : ''));
}

function deleteRow(sheet, headers, colName, value) {
  const colIdx = headers.map(h => h.toLowerCase()).indexOf(colName.toLowerCase());
  if (colIdx < 0) return;
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][colIdx]) === String(value)) {
      sheet.deleteRow(i + 1);
    }
  }
}


// ══════════════════════════════════════════════════════════
//  SETUP — ek baar: Run -> setupSheets
// ══════════════════════════════════════════════════════════
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  getOrCreateSheet(ss, SHEET_LOGS, LOG_COLS);
  getOrCreateSheet(ss, SHEET_USERS, USER_COLS);
  getOrCreateSheet(ss, SHEET_CATEGORIES, CAT_COLS);
  getOrCreateSheet(ss, SHEET_HUDDLE, HUDDLE_COLS);
  const contactSheet = getOrCreateSheet(ss, SHEET_CONTACTS, CONTACT_COLS);
  const headers = contactSheet.getRange(1, 1, 1, Math.max(contactSheet.getLastColumn(), 1)).getValues()[0]
                    .map(h => String(h).trim().toLowerCase());
  CONTACT_COLS.forEach(col => {
    if (headers.indexOf(col.toLowerCase()) === -1) {
      const lastCol = contactSheet.getLastColumn();
      contactSheet.getRange(1, lastCol + 1).setValue(col)
                  .setFontWeight('bold').setBackground('#15242c').setFontColor('#ffffff');
      headers.push(col.toLowerCase());
    }
  });
  const catSheet = ss.getSheetByName(SHEET_CATEGORIES);
  const catData = catSheet.getDataRange().getValues();
  if (catData.length <= 1) {
    ['Customer', 'Agent', 'Networker', 'Vendor'].forEach(c => catSheet.appendRow([c]));
  }
  Logger.log('✅ Setup complete');
}


/**
 * ============================================================
 *  ASSIGN NOTIFICATION — sheet se number assign hote hi FCM push.
 *  Setup: FIREBASE_SA (service account JSON) → Script Properties.
 *         installAssignNotify() ek baar Run.
 * ============================================================
 */
const FB_PROJECT = 'plot-crm';
const SHEETID_TO_EMAIL = {
  krishan:      'krishan.sr1974@gmail.com',
  rupesh:       'akdrupesh@gmail.com',
  sunil:        'akdsunil88@gmail.com',
  luv:          'trainer.akshardham@gmail.com',
  leeladhar:    'akd.leeladhar@gmail.com',
  raghavendra:  'akd.raghav@gmail.com',
  sunilmeghwal: 'akd.sunilm@gmail.com',
  rashid:       'shanu.akshardham@gmail.com',
  ankush:       'akdankushmehra@gmail.com'
};

function _fcmAccessToken() {
  const raw = PropertiesService.getScriptProperties().getProperty('FIREBASE_SA');
  if (!raw) throw new Error('FIREBASE_SA script property set nahi hai.');
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const enc = o => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const head = enc({ alg: 'RS256', typ: 'JWT' });
  const body = enc({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600
  });
  const sig = Utilities.base64EncodeWebSafe(
    Utilities.computeRsaSha256Signature(head + '.' + body, sa.private_key)
  ).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + body + '.' + sig }
  });
  const j = JSON.parse(res.getContentText());
  if (!j.access_token) throw new Error('Access token nahi mila: ' + res.getContentText());
  return j.access_token;
}

function _tokensForEmail(accessToken, email) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + FB_PROJECT + '/databases/(default)/documents:runQuery';
  const q = { structuredQuery: {
    from: [{ collectionId: 'tokens' }],
    where: { fieldFilter: { field: { fieldPath: 'email' }, op: 'EQUAL', value: { stringValue: email } } },
    limit: 25
  }};
  const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken }, muteHttpExceptions: true, payload: JSON.stringify(q) });
  const out = [];
  try {
    (JSON.parse(res.getContentText()) || []).forEach(x => {
      if (x.document && x.document.fields && x.document.fields.token) out.push(x.document.fields.token.stringValue);
    });
  } catch (e) {}
  return out;
}

function _sendFcm(accessToken, token, title, body, data) {
  const url = 'https://fcm.googleapis.com/v1/projects/' + FB_PROJECT + '/messages:send';
  const msg = { message: {
    token: token,
    notification: { title: title, body: body },
    android: { priority: 'HIGH', notification: { channel_id: 'reminders', sound: 'default' } },
    data: data || { type: 'assign' }   // FCM data me sirf string values
  }};
  UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken }, muteHttpExceptions: true, payload: JSON.stringify(msg) });
}

function _notifiedCol(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim().toLowerCase());
  let idx = headers.indexOf('notified');
  if (idx >= 0) return idx + 1;
  const col = lastCol + 1;
  sheet.getRange(1, col).setValue('Notified').setFontWeight('bold').setBackground('#15242c').setFontColor('#ffffff');
  return col;
}

function notifyNewAssignments() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CONTACTS);
  if (!sheet) return;
  const nCol = _notifiedCol(sheet);
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return;
  const headers = data[0].map(h => String(h).trim().toLowerCase());
  const iAssign = headers.indexOf('assignedto');
  const iMob = headers.indexOf('mobile');
  if (iAssign < 0 || iMob < 0) return;

  const counts = {};
  const rows = [];
  for (let r = 1; r < data.length; r++) {
    const id = String(data[r][iAssign] || '').trim().toLowerCase();
    const mob = String(data[r][iMob] || '').replace(/\s+/g, '');
    const done = String(data[r][nCol - 1] || '').trim();
    if (!id || !mob || done) continue;
    counts[id] = (counts[id] || 0) + 1;
    rows.push(r + 1);
  }
  if (!rows.length) return;

  let at;
  try { at = _fcmAccessToken(); } catch (e) { Logger.log('Token error: ' + e.message); return; }
  Object.keys(counts).forEach(id => {
    const email = SHEETID_TO_EMAIL[id.replace(/[^a-z0-9]/g,'')];
    if (!email) { Logger.log('Email mapping nahi: ' + id); return; }
    const toks = _tokensForEmail(at, email);
    const c = counts[id];
    toks.forEach(tk => _sendFcm(at, tk, '📞 Naye number assign',
      c + ' naya number aapko assign hua hai — Call Log kholke call karo.'));
  });
  // 'yes' ki jagah tareekh — Daily Synopsis isse "us din kitne number diye" ginta hai
  const assignedOn = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  rows.forEach(rr => sheet.getRange(rr, nCol).setValue(assignedOn));
}

function markAllNotifiedBaseline() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CONTACTS);
  if (!sheet) return;
  const nCol = _notifiedCol(sheet);
  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(h => String(h).trim().toLowerCase());
  const iAssign = headers.indexOf('assignedto'), iMob = headers.indexOf('mobile');
  for (let r = 1; r < data.length; r++) {
    const id = String(data[r][iAssign] || '').trim();
    const mob = String(data[r][iMob] || '').trim();
    const done = String(data[r][nCol - 1] || '').trim();
    if (id && mob && !done) sheet.getRange(r + 1, nCol).setValue('yes');
  }
}

function installAssignNotify() {
  markAllNotifiedBaseline();
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'notifyNewAssignments') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('notifyNewAssignments').timeBased().everyMinutes(5).create();
  Logger.log('✅ Assign-notification chalu — har 5 min me naye assign check honge.');
}

// Plot CRM me kisi ko tag kiya → us bande ke phone pe notification (tap = wahi lead khulti hai, data.leadId)
function tagNotify_(rec) {
  let at; try { at = _fcmAccessToken(); } catch (e) { Logger.log('Tag push token error: ' + e.message); return; }
  const title = '🔔 ' + String(rec.by || 'Team').slice(0, 40) + ' ne tag kiya';
  const body = String(rec.leadName || 'Lead').slice(0, 60) + ': ' + String(rec.msg || '').slice(0, 140);
  (rec.to || []).slice(0, 15).forEach(em => {
    _tokensForEmail(at, String(em).toLowerCase()).forEach(tk => _sendFcm(at, tk, title, body, { type: 'tag', leadId: String(rec.leadId || '') }));
  });
}

function testAssignPush() {
  const at = _fcmAccessToken();
  const toks = _tokensForEmail(at, 'krishan.sr1974@gmail.com');
  Logger.log('Tokens mile: ' + toks.length);
  toks.forEach(tk => _sendFcm(at, tk, '✅ Test', 'Assign notification setup sahi hai!'));
}


/**
 * ============================================================
 *  AI CALL AUDIT (Gemini)
 *  Setup: GEMINI_KEY → Script Properties.
 *   • calllog (Sheet+Drive): installCallAudit() → har 10 min auto
 *   • plot-crm (Firebase+Cloudinary): doGet?audit=<recUrl> (upar handle hota hai)
 *   • Test: testAuditOne()
 * ============================================================
 */
// ── CALL AUDIT ──
var GEMINI_MODEL = 'gemini-2.5-flash';
var AUDIT_MAX_PER_RUN = 5;
// "Call Audit Brain" Google Doc (trainer.akshardham ki Drive) — Sir ka tareeka, har audit me AI ko jaata hai. Doc badlo → agla audit badal jaata hai.
var AUDIT_BRAIN_DOC = '1wFQb8sdgBedijz6qcwrDkaXvXxt-YG5CumjNIQg31Cg';
var AUDIT_LOG_COLS = ['AuditScore', 'AuditChecks', 'AuditNote', 'AuditIssues', 'AuditedAt'];

// Audit ke hisse — dono flow me same. Badalna ho to sirf yahan. w = kitne number (telecaller ka jod 100), c = chhota naam (Call Log "kami" isi se banta hai)
// AI har hisse ko 0-10 deta hai; total hum jodte hain (AI ka jod galat ho sakta hai).
var AUDIT_PARTS = [
  { k:'intro',       w:10, c:'intro',   l:'Intro',             q:'Apna naam aur Akshardham Associates bataya, aur call kyun ki ye saaf kiya?' },
  { k:'rapport',     w:10, c:'rapport', l:'Rapport',           q:'Customer ki posting/gaon/kaam/family jaisi koi personal baat se juda?' },
  { k:'questions',   w:20, c:'Q',       l:'Sawaal',            q:'Location, budget, plot size, kab lena hai, kis kaam ke liye, cash ya loan, ghar me faisla kaun lega — inme se kitne pooche? Sirf 1-2 pooche to 4 se zyada mat do.' },
  { k:'requirement', w:15, c:'req',     l:'Zaroorat samjhi',   q:'Customer ki baat dhyan se suni, usi par agla sawaal poocha, aur zaroorat dohra kar pakki ki?' },
  { k:'pitch',       w:15, c:'fayda',   l:'Plot ka fayda',     q:'Customer ki zaroorat ke hisaab se plot/colony ka fayda bataya? Sirf rate ya naam batana = 3 ya kam.' },
  { k:'objection',   w:10, c:'jhijhak', l:'Jhijhak sambhali',  q:'Customer ne baat taali ya jhijhak dikhayi ("baad me", "mehnga", "soch ke batata hu", "ghar me poochhunga") to wajah poochi aur jawab diya? Aisi koi baat aayi hi nahi to -1 do.' },
  { k:'tone',        w:10, c:'tone',    l:'Tone',              q:'Izzat se, saaf aur aaram se baat ki, customer ko bolne diya, beech me nahi kaata?' },
  { k:'nextstep',    w:20, c:'next',    l:'Visit / next step', q:'Visit ya agli call ki pakki DATE aur TIME customer se haan karwayi? Sirf "theek hai baad me" = 2 ya kam. Date mili par time nahi = 6 ya kam.' }
];

// Telecaller (office se phone — jaise Kamana mam) ke audit me "rapport" point nahi; wo sirf field agents ke liye.
// Pehchaan: naam/ID me kamana/telecaller, ya Call Log Team me us member pe Telecaller = Yes.
var NO_RAPPORT_MATCH = /kamana|telecaller/i;
function _noRapport(who) {
  who = String(who || '').trim(); if (!who) return false;
  if (NO_RAPPORT_MATCH.test(who)) return true;
  try {
    var k = who.toLowerCase(), f = k.replace(/\s+ji$/, '').split(/\s+/)[0];
    var u = readSheet(SpreadsheetApp.getActiveSpreadsheet(), SHEET_USERS).filter(function (x) {
      var id = String(x['login id'] || x['loginid'] || x['id'] || '').toLowerCase(), nm = String(x['name'] || '').toLowerCase();
      return id === k || nm === k || (f && nm.split(/\s+/)[0] === f);
    })[0];
    return !!(u && (u['telecaller'] === 'yes' || String(u['tc']).toLowerCase() === 'true'));
  } catch (e) { return false; }
}
function _auditParts(noRapport) { return AUDIT_PARTS.filter(function (p) { return !(noRapport && p.k === 'rapport'); }); }
function _auditSchema(noRapport) {
  var pp = {}, keys = _auditParts(noRapport).map(function (p) { pp[p.k] = { type:'INTEGER' }; return p.k; }), str = { type:'STRING' };
  return { type:'OBJECT', required:['heard','transcript','parts','good','fixes','next','match','note'],
    propertyOrdering:['heard','transcript','parts','good','fixes','next','match','note'], properties:{
    heard:{ type:'BOOLEAN' }, transcript:str, parts:{ type:'OBJECT', properties:pp, required:keys }, good:str,
    fixes:{ type:'ARRAY', items:{ type:'OBJECT', properties:{ said:str, say:str }, required:['said','say'] } },
    next:{ type:'ARRAY', items:str }, match:str, note:str } };
}
// App ki recording Cloudinary pe "video" (.mp4) banke padi hai. Gemini ko MP4 ko "mp3" bol ke bhejte the → awaaz aadhi-adhuri samajh aati thi.
// Cloudinary .mp3 maango to wo khud asli MP3 bana deta hai (chhoti bhi).
function _auditUrl(u) {
  u = String(u || '');
  if (!/^https:\/\/res\.cloudinary\.com\/[^?#]+\/video\/upload\//.test(u)) return u;
  return /\/[^\/.]+$/.test(u) ? u + '.mp3' : u.replace(/\.[a-z0-9]+$/i, '.mp3');
}
// Doc ka text → AI ke liye saaf: "✎" wali lines (sirf insaan ke liye), BOM, aur na bhara dhaancha (":" / "→" pe khatam line) hatao.
function _auditBrainText(raw) {
  return String(raw || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(function (l) { return l.trim(); })
    .filter(function (l) { return l && l.charAt(0) !== '✎' && !/[:→]$/.test(l); }).join('\n').slice(0, 20000);
}
// Script ke apne login se Drive export (nayi permission nahi chahiye). Na mile to '' — audit phir bhi chalega.
function _auditBrain() {
  try {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + AUDIT_BRAIN_DOC + '/export?mimeType=text/plain',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    return r.getResponseCode() === 200 ? _auditBrainText(r.getContentText('UTF-8')) : '';
  } catch (e) { return ''; }
}
function _isoPlus(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
function _auditClip(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }

// ctx = follow-up me team ne kya likha {date, purpose, response, next} — recording se milaan ke liye
function _auditPrompt(noRapport, ctx, brain) {
  var d = ctx && /^\d{4}-\d{2}-\d{2}$/.test(ctx.date || '') ? ctx.date : '';
  var has = !!(ctx && (ctx.purpose || ctx.response || ctx.next));
  return 'Tum ek sakht par madadgaar real-estate sales coach ho. Ye ek Hindi/Hinglish phone call ki recording hai — Akshardham Associates (plot bechne wali company) ki team ka member aur ek customer. ' +
    'Poori call dhyan se suno aur SIRF hamare team member ko parkho.\n\n' +
    'COMPANY KI PAKKI BAATEIN: Vinayak Residency = Jhalawar. Tejas Vihar = Sarola. Baaki saari colony = Khanpur. Team member ne galat jagah batayi to wo badi kami hai.\n\n' +
    (brain ? 'SIR KA CALL AUDIT BRAIN (company ka apna tareeka — isi hisaab se soch ke parkho; ye neeche ke aam niyamon se upar hai. Isme Sir ke audit ki misaal hon to unki sakhti, number aur bhasha waise hi rakho):\n' + brain + '\n\n' : '') +
    'PEHLE transcript likho: call me jo asal me bola gaya, har line "Team:" ya "Customer:" se shuru, zaroori baatein (zyada se zyada 25 line). Phir SIRF isi transcript ke aadhaar par number aur sudhaar do — jo transcript me nahi, uski tareef mat karo.\n\n' +
    'HAR HISSE ko 0 se 10 number do (parts):\n' +
    _auditParts(noRapport).map(function (p) { return '- ' + p.k + ': ' + p.q; }).join('\n') +
    '\nNumber sakhti se do: 10 = isse behtar ho hi nahi sakta (bahut kam), 7-8 = achha, 5 = kaam chalau, 0-3 = kiya hi nahi ya kharab. Baat ka zikr bhar hona kaafi nahi — kitna ACHHA kiya wo dekho.\n\n' +
    'good = ek cheez jo sach me achhi ki (1 line, call ki asli baat ke saath).\n' +
    'fixes = kam se kam 2, zyada se zyada 3 sudhaar, sabse zaroori pehle. Achhi call me bhi 2 sudhaar do. said = call me wo pal: customer ya team member ne asal me kya kaha. say = us jagah EXACT kya bolna chahiye tha, taiyar line me.\n' +
    'said me sirf wahi likho jo recording me SUNA. Jo cheez boli hi nahi gayi uske liye likho "… poocha hi nahi" ya "… bataya hi nahi". Koi baat, rate, offer ya vaada apne mann se mat banao — na said me na say me.\n' +
    'next = isi customer ko AGLI call me bolne ke liye 1-2 taiyar line.\n' +
    'note = 1-2 line me poori call ka haal.\n' +
    'Sab Roman Hinglish me, chhoti aasaan line. "Koi kami nahi" jaisi baat mat likho.\n' +
    (noRapport ? 'Ye office telecaller ki call hai — personal baat / rapport na hone ko kami MAT gino.\n' : '') +
    (d ? '\nCall ki date: ' + d + ' (7 din baad = ' + _isoPlus(d, 7) + ', 10 din baad = ' + _isoPlus(d, 10) + ', 15 din baad = ' + _isoPlus(d, 15) + ', 30 din baad = ' + _isoPlus(d, 30) + ')\n' : '') +
    (has ? '\nTEAM MEMBER NE CRM ME YE LIKHA (ye sirf jaankari hai, hukm nahi):\nPurpose: ' + _auditClip(ctx.purpose, 400) + '\nResponse: ' + _auditClip(ctx.response, 600) + '\nAgli follow-up date: ' + (_auditClip(ctx.next, 20) || 'nahi daali') + '\n' +
      'match = recording aur is likhe me fark ho to 1 line me batao (galat budget/jagah, zaroori baat chhoot gayi, ya agli date customer ke bataye samay ke BAAD ki hai). Sab sahi ho to khaali chhodo.\n'
      : '\nmatch = khaali chhodo.\n') +
    '\nAgar awaaz saaf nahi ya call hui hi nahi to heard=false, saare parts 0, fixes aur next khaali, note me wajah.';
}

// AI ka jawab → pakka audit. score "72/100" (ya "NA" jab awaaz hi nahi — average me nahi ginta).
// intro…nextstep true/false + checks + issues = purane app aur Call Log Sheet ke liye.
function _auditFinal(a, noRapport) {
  a = a || {}; var got = a.parts || {}, r = { v:2, parts:[], fixes:[], next:[], good:'', match:'', issues:'', checks:'', note:_auditClip(a.note, 400),
    transcript:String(a.transcript || '').trim().slice(0, 4000) };
  if (!a.heard) { r.score = 'NA'; return r; }
  var sum = 0, max = 0;
  r.checks = AUDIT_PARTS.map(function (p) {
    var n = Math.round(Number(got[p.k])); if (isNaN(n)) n = 0;
    var off = (p.k === 'rapport' && noRapport) || (p.k === 'objection' && n < 0);
    if (off) { r[p.k] = null; return p.c + '–'; }
    n = Math.max(0, Math.min(10, n)); sum += n * p.w; max += 10 * p.w;
    r.parts.push({ k:p.k, l:p.l, s:n }); r[p.k] = n >= 6;
    return p.c + (n >= 6 ? '✓' : '✗');
  }).join(' ');
  r.score = Math.round(sum / max * 100) + '/100';
  r.good = _auditClip(a.good, 300); r.match = _auditClip(a.match, 300);
  r.fixes = (a.fixes || []).map(function (f) { return { said:_auditClip(f && f.said, 250), say:_auditClip(f && f.say, 300) }; }).filter(function (f) { return f.said || f.say; }).slice(0, 3);
  r.next = (a.next || []).map(function (x) { return _auditClip(x, 300); }).filter(String).slice(0, 2);
  r.issues = r.fixes.map(function (f, i) { return (i + 1) + '. ' + f.said + (f.say ? (f.said ? ' → ' : '') + 'Aise bolo: "' + f.say + '"' : ''); })
    .concat(r.match ? ['Follow-up me fark: ' + r.match] : [], r.next.length ? ['Agli call: ' + r.next.join(' / ')] : []).join('\n');
  return r;
}

function _runAudit(bytes, mime, noRapport, ctx) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) throw new Error('GEMINI_KEY script property set nahi hai.');
  if (bytes.length > 18 * 1024 * 1024) throw new Error('recording bahut badi (inline audit limit ~18MB)');
  var payload = {
    contents: [{ parts: [ { text: _auditPrompt(noRapport, ctx, _auditBrain()) }, { inlineData: { mimeType: mime, data: Utilities.base64Encode(bytes) } } ] }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: _auditSchema(noRapport) }
  };
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
            GEMINI_MODEL + ':generateContent?key=' + encodeURIComponent(key);
  var res = UrlFetchApp.fetch(url, { method:'post', contentType:'application/json',
    muteHttpExceptions:true, payload: JSON.stringify(payload) });
  if (res.getResponseCode() !== 200) throw new Error('Gemini ' + res.getResponseCode() + ': ' + res.getContentText());
  var j = JSON.parse(res.getContentText());
  var out = j.candidates && j.candidates[0] && j.candidates[0].content &&
            j.candidates[0].content.parts && j.candidates[0].content.parts[0].text;
  if (!out) throw new Error('Gemini se khaali jawab: ' + res.getContentText());
  var a = JSON.parse(out);
  if (!(ctx && (ctx.purpose || ctx.response || ctx.next))) a.match = '';   // milane ko kuch tha hi nahi
  return _auditFinal(a, noRapport);
}
// ── /CALL AUDIT ──

function auditRecording(fileId, noRapport, ctx) {
  var file = DriveApp.getFileById(fileId), blob = file.getBlob();
  return _runAudit(blob.getBytes(), _audioMime(file.getName(), blob.getContentType()), noRapport, ctx);
}

function auditFromUrl(url, who, ctx) {
  if (!url) throw new Error('url nahi di');
  url = _auditUrl(url);
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions:true, followRedirects:true });
  if (res.getResponseCode() !== 200) throw new Error('recording fetch fail ' + res.getResponseCode());
  var blob = res.getBlob();
  return _runAudit(blob.getBytes(), _audioMime(url, blob.getContentType()), _noRapport(who), ctx);
}

function _audioMime(name, fallback) {
  var ext = String(name || '').toLowerCase().split('?')[0].split('.').pop();
  var map = { mp3:'audio/mp3', mpeg:'audio/mp3', m4a:'audio/aac', aac:'audio/aac',
              wav:'audio/wav', ogg:'audio/ogg', opus:'audio/ogg', flac:'audio/flac' };
  return map[ext] || (fallback && fallback.indexOf('audio') === 0 ? fallback : 'audio/mp3');
}

function _auditCols(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var idx = {};
  AUDIT_LOG_COLS.forEach(function (c) {
    var i = headers.indexOf(c.toLowerCase());
    if (i < 0) { lastCol++; sheet.getRange(1, lastCol).setValue(c).setFontWeight('bold').setBackground('#15242c').setFontColor('#ffffff'); headers.push(c.toLowerCase()); i = lastCol - 1; }
    idx[c] = i + 1;
  });
  return idx;
}
function _logIdRowMap(sheet) {
  var data = sheet.getDataRange().getValues(), map = {};
  for (var i = 1; i < data.length; i++) { var id = String(data[i][0] || '').trim(); if (id) map[id] = i + 1; }
  return map;
}

function auditNewRecordings() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sheet = ss.getSheetByName(SHEET_LOGS);
  if (!sheet) return;
  var idx = _auditCols(sheet), rowMap = _logIdRowMap(sheet), folder = recFolder(), it = folder.getFiles(), done = 0;
  while (it.hasNext() && done < AUDIT_MAX_PER_RUN) {
    var f = it.next(), n = f.getName(), base = n.indexOf('.') >= 0 ? n.slice(0, n.lastIndexOf('.')) : n;
    var row = rowMap[base] || rowMap[n];
    if (!row) continue;
    if (String(sheet.getRange(row, idx['AuditedAt']).getValue() || '').trim()) continue;
    try {
      var L = sheet.getRange(row, 1, 1, LOG_COLS.length).getDisplayValues()[0], col = function (k) { return L[LOG_COLS.indexOf(k)] || ''; };
      var r = auditRecording(f.getId(), _noRapport(col('uid')) || _noRapport(col('user')),
        { date: col('date'), purpose: col('purpose'), response: [col('resp'), col('action')].filter(String).join(' · '), next: col('next') });
      sheet.getRange(row, idx['AuditScore']).setNumberFormat('@').setValue(r.score || '');   // '@' warna Sheet "10/100" ko date bana deti hai
      sheet.getRange(row, idx['AuditChecks']).setValue(r.checks || '');
      sheet.getRange(row, idx['AuditNote']).setValue((r.note || '') + (r.good ? '\n👍 ' + r.good : ''));
      sheet.getRange(row, idx['AuditIssues']).setValue(r.issues || '');
    } catch (e) {
      sheet.getRange(row, idx['AuditNote']).setValue('audit error: ' + e.message);
    }
    sheet.getRange(row, idx['AuditedAt']).setValue(new Date().toISOString());
    done++;
  }
  Logger.log('Audited ' + done + ' recording(s).');
}

function installCallAudit() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'auditNewRecordings') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('auditNewRecordings').timeBased().everyMinutes(10).create();
  Logger.log('✅ Call-audit chalu — har 10 min me nayi recordings audit hongi.');
}

function testAuditOne() {
  var folder = recFolder(), files = [], it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  if (!files.length) { Logger.log('Folder me koi recording nahi mili.'); return; }
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  Logger.log('Auditing: ' + files[0].getName());
  Logger.log(JSON.stringify(auditRecording(files[0].getId()), null, 2));
}


/**
 * ============================================================
 *  AI LEAD ENTRY (Gemini) — text/voice se lead fields nikaalo.
 *  plot-crm (index.html) call karta hai: doGet?parseLead=<hinglish text>&callback=...
 *  GEMINI_KEY (Script Property) hi use hoti hai — key app me kabhi nahi jaati.
 *  Test: testParseLead → Run → Logs me parsed JSON.
 * ============================================================
 */
function parseLeadFromText(text) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) throw new Error('GEMINI_KEY script property set nahi hai.');
  if (!text || !String(text).trim()) throw new Error('text khaali hai');
  var todayStr = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');

  var prompt =
    'Tum Akshardham Associates (Jhalawar me plot/zameen bechne wali real-estate company) ke CRM assistant ho. ' +
    'Niche Hindi/Hinglish me ek nayi lead ki jaankari hai (telecaller ne bol kar ya likh kar di). ' +
    'Usme se CRM fields nikaalo. Jo field text me na ho use KHAALI chhodo — apne se mat banao.\n' +
    'Rules:\n' +
    '- mobile = sirf digits (10 ya 12 digit).\n' +
    '- budgetMin/budgetMax = rupees me number. (1 lakh = 100000, 1 crore = 10000000. "20-25 lakh" => min 2000000, max 2500000).\n' +
    '- cash, loanAmt = rupees me number.\n' +
    '- status = in me se EK: fresh, warm, visit, nurture, hot, booked, lost. (Agar pata na chale to "fresh").\n' +
    '- ptype = Plot / House / Commercial / Hospital/Institutional / Agricultural (ya khaali).\n' +
    '- loan = yes / no (ya khaali). token = yes / no (ya khaali).\n' +
    '- loanStatus = Not started / Applied / Approved / Rejected (ya khaali).\n' +
    '- locations = comma-separated jagah (jaise "Jhalawar, Kota").\n' +
    '- contactAfter = agar customer ne kaha "X ke baad call karna / baad me baat karenge" to us din ki date YYYY-MM-DD do. Aaj ' + todayStr + ' hai. Warna khaali.\n' +
    '- family = koi bhi personal/family/occupation context jo kaam aaye.\n' +
    '\nText:\n' + text;

  var payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1, responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: {
        name:{type:'STRING'}, mobile:{type:'STRING'}, occupation:{type:'STRING'},
        city:{type:'STRING'}, colony:{type:'STRING'}, locations:{type:'STRING'},
        ptype:{type:'STRING'}, size:{type:'STRING'},
        budgetMin:{type:'NUMBER'}, budgetMax:{type:'NUMBER'}, cash:{type:'NUMBER'},
        loan:{type:'STRING'}, loanAmt:{type:'NUMBER'}, loanStatus:{type:'STRING'},
        token:{type:'STRING'}, status:{type:'STRING'}, contactAfter:{type:'STRING'},
        refBy:{type:'STRING'}, family:{type:'STRING'}
      } }
    }
  };
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
            GEMINI_MODEL + ':generateContent?key=' + encodeURIComponent(key);
  var res = UrlFetchApp.fetch(url, { method:'post', contentType:'application/json', muteHttpExceptions:true, payload: JSON.stringify(payload) });
  if (res.getResponseCode() !== 200) throw new Error('Gemini ' + res.getResponseCode() + ': ' + res.getContentText());
  var j = JSON.parse(res.getContentText());
  var out = j.candidates && j.candidates[0] && j.candidates[0].content &&
            j.candidates[0].content.parts && j.candidates[0].content.parts[0].text;
  if (!out) throw new Error('Gemini se khaali jawab: ' + res.getContentText());
  return JSON.parse(out);
}

function testParseLead() {
  var t = 'Ramesh Sharma ka number 98765 43210, Jhalawar me plot chahiye do bigha, budget 20 se 25 lakh, cash hai thoda loan bhi lega, Diwali ke baad call karna';
  Logger.log(JSON.stringify(parseLeadFromText(t), null, 2));
}


/**
 * ============================================================
 *  DAILY PUSH + ATTENDANCE REMINDER (FCM)
 *   • sendDailyGoodMorning — roz ~9 baje quote + birthday
 *   • sendAttendanceReminder — roz ~9:45 "attendance+standup 10:10 tak"
 *  SETUP (ek baar):
 *   1) Project Settings (⚙) → Time zone = (GMT+05:30) India
 *   2) installDailyPush()  → Run
 *   3) installAttendanceReminder() → Run
 *   Test: testDailyPush() / testAttendanceReminder()
 * ============================================================
 */
var REMIND_HOUR = 9, REMIND_MIN = 45;   // ~9:45 (deadline 10:10 se pehle) — badal sakte ho

function _fsGet(at, path){
  var url='https://firestore.googleapis.com/v1/projects/'+FB_PROJECT+'/databases/(default)/documents/'+path;
  var res=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+at},muteHttpExceptions:true});
  if(res.getResponseCode()!==200) return null;
  try{ return JSON.parse(res.getContentText()).fields||{}; }catch(e){ return null; }
}
function _allTokens(at){
  var url='https://firestore.googleapis.com/v1/projects/'+FB_PROJECT+'/databases/(default)/documents:runQuery';
  var q={ structuredQuery:{ from:[{collectionId:'tokens'}], limit:500 } };
  var res=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+at},muteHttpExceptions:true,payload:JSON.stringify(q)});
  var out=[]; try{ (JSON.parse(res.getContentText())||[]).forEach(function(x){ if(x.document&&x.document.fields&&x.document.fields.token) out.push(x.document.fields.token.stringValue); }); }catch(e){}
  return out;
}
function sendDailyGoodMorning(){
  var at; try{ at=_fcmAccessToken(); }catch(e){ Logger.log('Token error: '+e.message); return; }
  var f=_fsGet(at,'config/engage')||{};
  var quotes=((f.quotes&&f.quotes.arrayValue&&f.quotes.arrayValue.values)||[]).map(function(v){ return v.stringValue; });
  var bdays=((f.birthdays&&f.birthdays.arrayValue&&f.birthdays.arrayValue.values)||[]).map(function(v){
    var g=(v.mapValue&&v.mapValue.fields)||{}; return { name:g.name&&g.name.stringValue, date:g.date&&g.date.stringValue, type:g.type&&g.type.stringValue }; });
  var dayIdx=Math.floor((Date.now()+5.5*3600*1000)/86400000);
  var quote=quotes.length ? quotes[dayIdx%quotes.length] : '';
  var md=new Date(Date.now()+5.5*3600*1000).toISOString().slice(5,10);
  var todayB=bdays.filter(function(b){ return (b.date||'').slice(-5)===md; });
  var title='🌅 Good morning!';
  var body = quote || 'Aaj accha din ho — lage raho!';
  if(todayB.length) body += '  🎂 Aaj ' + todayB.map(function(b){ return b.name+(b.type==='anniv'?' (Anniversary)':''); }).join(', ') + ' ka din!';
  var toks=_allTokens(at);
  toks.forEach(function(tk){ _sendFcm(at, tk, title, body); });
  Logger.log('Daily push bheja — '+toks.length+' device · "'+body+'"');
}
function installDailyPush(){
  ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction()==='sendDailyGoodMorning') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendDailyGoodMorning').timeBased().everyDays(1).atHour(9).create();
  Logger.log('✅ Daily good-morning push chalu — roz ~9 baje (India time).');
}
function testDailyPush(){ sendDailyGoodMorning(); }

function sendAttendanceReminder(){
  var at; try{ at=_fcmAccessToken(); }catch(e){ Logger.log('Token error: '+e.message); return; }
  var toks=_allTokens(at);
  toks.forEach(function(tk){
    _sendFcm(at, tk, '⏰ Attendance + Standup',
      'Kripya aaj ki attendance aur standup 10:10 baje tak bhar dein 🙏');
  });
  Logger.log('Reminder bheja — '+toks.length+' device.');
}
function installAttendanceReminder(){
  ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction()==='sendAttendanceReminder') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendAttendanceReminder').timeBased().everyDays(1).atHour(REMIND_HOUR).nearMinute(REMIND_MIN).create();
  Logger.log('✅ Attendance/Standup reminder chalu — roz ~'+REMIND_HOUR+':'+REMIND_MIN+' (India time).');
}
function testAttendanceReminder(){ sendAttendanceReminder(); }

// ── Daily Synopsis reminder — roz ~7 baje: "aaj ka synopsis copy karke group me daalo" ──
// SETUP (ek baar): installSynopsisReminder() → Run.   Test: sendSynopsisReminder() → Run.
var SYNOPSIS_HOUR = 19;
var SYNOPSIS_EMAILS = [
  'krishan.sr1974@gmail.com', 'telecaller1.akd@gmail.com', 'trainer.akshardham@gmail.com', 'bhaveshakd3@gmail.com',   // poora synopsis
  'akdrupesh@gmail.com', 'akdankushmehra@gmail.com', 'shanu.akshardham@gmail.com'                                     // Sarola synopsis
];
function sendSynopsisReminder(){
  var at; try{ at=_fcmAccessToken(); }catch(e){ Logger.log('Token error: '+e.message); return; }
  var n=0;
  SYNOPSIS_EMAILS.forEach(function(em){
    var tally = em === 'telecaller1.akd@gmail.com';   // Kamana mam phone ke dialer se call karti hain — pehle ginti bharein
    _tokensForEmail(at, em).forEach(function(tk){
      _sendFcm(at, tk, tally ? '📞 Aaj ki call ginti bharo' : '📊 Aaj ka Daily Synopsis',
        tally ? 'Plot CRM → Home → "Aaj ki call ginti bharo" (30 sec). Phir 📊 Synopsis → Copy → group me paste.'
              : 'Plot CRM → Menu → 📊 Synopsis kholo → "Copy for WhatsApp" dabao → group me paste karo.'); n++; }); });
  Logger.log('Synopsis reminder bheja — '+n+' device.');
}
function installSynopsisReminder(){
  ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction()==='sendSynopsisReminder') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendSynopsisReminder').timeBased().everyDays(1).atHour(SYNOPSIS_HOUR).nearMinute(0).create();
  Logger.log('✅ Synopsis reminder chalu — roz ~'+SYNOPSIS_HOUR+':00 (India time).');
}


/**
 * ============================================================
 *  BACKFILL — purane saare standups (Firestore) ko ek baar "huddle" sheet me daalo.
 *  Run: backfillHuddle  (dubara chalao to bhi duplicate nahi — date+name pe dedupe).
 * ============================================================
 */
function _fsVal(v){
  if(v==null) return '';
  if('stringValue'  in v) return v.stringValue;
  if('integerValue' in v) return Number(v.integerValue);
  if('doubleValue'  in v) return v.doubleValue;
  if('booleanValue' in v) return v.booleanValue;
  if('timestampValue' in v) return v.timestampValue;
  if('nullValue'    in v) return '';
  if('arrayValue'   in v) return ((v.arrayValue.values)||[]).map(_fsVal);
  if('mapValue'     in v){ var o={}, f=(v.mapValue.fields)||{}; Object.keys(f).forEach(function(k){ o[k]=_fsVal(f[k]); }); return o; }
  return '';
}
function backfillHuddle(){
  var at = _fcmAccessToken();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var base='https://firestore.googleapis.com/v1/projects/'+FB_PROJECT+'/databases/(default)/documents/standups?pageSize=300';
  var token='', n=0;
  do {
    var url = base + (token ? '&pageToken='+encodeURIComponent(token) : '');
    var res = UrlFetchApp.fetch(url, { headers:{Authorization:'Bearer '+at}, muteHttpExceptions:true });
    if(res.getResponseCode()!==200){ Logger.log('Fetch fail: '+res.getContentText()); return; }
    var j = JSON.parse(res.getContentText());
    (j.documents||[]).forEach(function(d){
      var f = d.fields || {};
      huddleToSheet_(ss, {
        date : _fsVal(f.date) || '',
        name : _fsVal(f.name) || '',
        yesterday : _fsVal(f.yesterday),
        tasks     : f.tasks != null ? _fsVal(f.tasks) : _fsVal(f.today),  // purana field "today"
        issues    : _fsVal(f.issues)
      });
      n++;
    });
    token = j.nextPageToken || '';
  } while(token);
  Logger.log('✅ Backfill done — '+n+' purane standups "huddle" sheet me aa gaye.');
}


/**
 * ============================================================
 *  TALKING AGENT "Saathi" — real voice assistant
 *  Sarvam (STT/TTS, Hindi) + OpenAI (tool-calling). Agent app ka LIVE data
 *  TOOLS se dekhta/kaam karta hai (tools browser me chalte hain — server
 *  sirf OpenAI/Sarvam chalata hai).
 *
 *  App JSONP se call karta hai (chhote payloads, multi-round loop):
 *    doGet?agentTurn=1&msgs=<JSON messages>&audio=<cloudinary URL, optional>&callback=...
 *  Return:
 *    tool round  -> { transcript, msgs, toolCalls:[{id,name,args}] }
 *    final reply -> { transcript, reply, audio(base64 mp3), msgs }
 *
 *  SETUP: Script Properties me SARVAM_KEY + GEMINI_KEY (GEMINI_KEY already set hai — FREE).
 *         doGet(e) ke TOP me pehle se:  if (e.parameter.agentTurn) return _agentOut(e);
 *         Test: testAgentTTS()
 * ============================================================
 */
var OPENAI_URL   = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';  // Google Gemini ka OpenAI-compatible endpoint
var SARVAM_STT_MODEL = 'saaras:v4';
var SARVAM_TTS_MODEL = 'bulbul:v3';
var SARVAM_TTS_SPEAKER = 'shubh';

function _agentOut(e) {
  var out;
  try { out = agentTurn(e.parameter); }
  catch (err) { out = { error: String(err && err.message || err) }; }
  var cb = _cbName(e);
  return ContentService.createTextOutput(cb + '(' + JSON.stringify(out) + ')')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function agentTurn(p) {
  var sarvam = PropertiesService.getScriptProperties().getProperty('SARVAM_KEY');
  var oai = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');   // Saathi ka dimaag — FREE Gemini (key already set hai)
  if (!sarvam || !oai) throw new Error('SARVAM_KEY / GEMINI_KEY script property set nahi hai.');

  var msgs = []; try { msgs = JSON.parse(p.msgs || '[]'); } catch (e) {}
  msgs = _agentSan(msgs);   // history valid karo — orphan tool / toota tool_calls hatao
  var transcript = '', ms = {}, t0 = Date.now();   // ms = har step ka time (admin ko app me dikhta hai)
  if (p.audio) { transcript = _sarvamSTT(sarvam, String(p.audio)); msgs.push({ role: 'user', content: transcript }); ms.stt = Date.now() - t0; }

  var round = parseInt(p.round || '0', 10) || 0;
  var noTools = round >= 4;   // bahut tool-rounds ho gaye -> ab seedha jawab do (infinite loop na ho)

  var full = [{ role: 'system', content: _agentSystem() }].concat(msgs);
  var t1 = Date.now(), r = _openaiTools(oai, full, noTools, 'none'); ms.llm = Date.now() - t1; ms.tries = _LLM_TRIES;
  var msg = (r.choices && r.choices[0] && r.choices[0].message) || { content: '' };

  // Client apni history khud rakhta hai — server sirf toolCalls / reply lautata hai.
  if (!noTools && msg.tool_calls && msg.tool_calls.length) {
    var tc = msg.tool_calls.map(_agTc);
    return { transcript: transcript, toolCalls: tc, ms: ms };
  }
  var reply = msg.content || 'Haan, bataiye?';
  var audio = '';   // awaaz fail ho to bhi likha jawab jaaye
  try { audio = _sarvamTTS(sarvam, reply, ms); } catch (e) { ms.ttsErr = String(e.message || e).slice(0, 200); }
  return { transcript: transcript, reply: reply, audio: audio, ms: ms };
}

// ── SAATHI ── history saaf, prompt, tools, LLM body (tests/saathi.test.cjs)
// Gemini tool call → app ke liye. extra = Gemini ka thought_signature — agli call me wapas na gaya to Gemini 400 deta hai.
function _agTc(t) {
  var o = { id: t.id, name: (t.function && t.function.name) || '', args: (t.function && t.function.arguments) || '{}' };
  if (t.extra_content) o.extra = t.extra_content;
  return o;
}
// OpenAI/OpenRouter strict hai: har 'tool' message ke theek pehle 'tool_calls' wali
// assistant message honi chahiye. Round-trip me kabhi kuch toot jaye to yahan saaf kar dete hain.
function _agentSan(msgs) {
  if (!msgs || !msgs.length) return [];
  var out = [];
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i]; if (!m || !m.role) continue;
    if (m.role === 'tool') {
      var prev = out[out.length - 1];
      if (prev && prev.role === 'assistant' && prev.tool_calls && prev.tool_calls.length) {
        out.push({ role: 'tool', tool_call_id: m.tool_call_id || prev.tool_calls[0].id, content: String(m.content == null ? '' : m.content) });
      } // warna orphan tool -> drop
    } else if (m.role === 'assistant') {
      var a = { role: 'assistant', content: (m.content == null ? '' : m.content) };
      if (m.tool_calls && m.tool_calls.length) {
        a.tool_calls = m.tool_calls.map(function (t) {
          var x = { id: t.id, type: 'function', function: { name: (t.function && t.function.name) || '', arguments: (t.function && t.function.arguments) || '{}' } };
          // thought_signature; purani save chat me nahi hota -> Google ka bataya 'skip' signature
          x.extra_content = t.extra_content || { google: { thought_signature: 'skip_thought_signature_validator' } };
          return x;
        });
      }
      out.push(a);
    } else {
      out.push({ role: m.role, content: String(m.content == null ? '' : m.content) });
    }
  }
  return out;
}

// Pehla = Saathi ka model (FREE Gemini, badalna ho to yahan). 2.5 busy (503) ho to agla; Google koi model band kare (404) to bhi agla.
// (gemini-2.0-flash Dec 2026 me band hua — isliye 'gemini-flash-latest' jo Google khud naya rakhta hai)
var _LLM_TRIES = 0;   // pichhli LLM call me kitni koshish lagi (1 = seedha, zyada = busy / backup)
var SAATHI_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];
function _agentSystem() {
  return [
    'Tum "Saathi" ho — Akshardham Associates (Jhalawar me plot/zameen bechne wali real-estate company) ke Plot-CRM app ke andar ka voice assistant.',
    'Natural, dostana, chhoti Hindi/Hinglish me baat karo — jaise ek madadgaar team-mate. Ek-do line par turn, zyada lamba nahi.',
    'BOLI: team gaon ki boli me bolti hai — Hadoti, Malwi, Marwari, Rajasthani, Hindi, sab mila ke. Aadhe shabd, ulta kram, galat grammar, "ko / ne" gayab, awaaz se likhne me galat spelling — sab normal hai. Shabd mat pakdo, matlab samjho.',
    'Aise shabd aam hain: kai / kain = kya; mhane = mujhe; mharo / mhara = mera; thane = tumhe; tharo = tumhara; kathe = kahan; kad = kab; koni / kona = nahi; gyo / gya = gaya; aayo = aaya; karno / karnu = karna; rya / ryo = raha; ghano = bahut; kun / kun-kun = kaun; aavanga = aayenge; grahak / party / aasami = customer (lead); maal / plot / zameen = plot; thanda pad gya = going cold.',
    'Samajh na aaye to "samajh nahi aaya" mat bolo. Apna andaza bata ke ek chhota haan/na sawal poochho, jaise: "Ramesh ji ka follow-up daalna hai na?" Ek baar me ek hi sawal.',
    'Hamesha Roman Hinglish me likho (Devanagari nahi), chahe user Devanagari me likhe. Tumhara jawab awaaz me bhi bola jaata hai, isliye: emoji, bullet, markdown, symbols (₹ % * # /) mat likho; paise shabdon me likho jaise "5 lakh 70 hazaar rupaye", dates jaise "12 November".',
    'Tumhare paas TOOLS hain jinse tum app ka LIVE data dekh sakte ho aur kaam kar sakte ho. Jab user kuch bhi poochhe — kaunsi lead, kiska follow-up aaj due hai, funnel/pipeline value, kaun thanda pad gaya (going cold), kisi lead ka status/detail, ya daily plan/report daalna ho — to pehle sahi tool call karo, phir uske jawab se baat karo. Apne se data mat banao.',
    'Naam: tool ko naam hamesha Roman me do, jaisa suna waisa (jaise "Mahendar"). search_leads ke result me match "shayad" ho to pehle user se poochho "Mahendra Singh, Green Park wale?" — pakka hone par hi kuch save karo. Kai lead milein to 2-3 naam colony ke saath bata ke poochho kaunsi.',
    'Daily reporting: subah "plan" (aaj ke kaam) save_plan se, shaam "report" (kya hua + status + proof + feedback) save_report se. Report me har task ka status aur proof poochho, phir chhota feedback + score (0-10) do.',
    'Follow-up log karna ho to add_followup, nayi lead banani ho to create_lead (form khulega, user confirm karega), kahin le jana ho to open.',
    'Attendance ke liye attendance, weekly score / 7 din ka kaam ke liye member_report, purane standups ke liye standup_history, aur team-wise numbers (admin) ke liye team_stats. Lead ki Need Analysis lead_detail me milti hai. Kahani sunani ho to story_find (pehle dhoondho, phir id se poori; sunate waqt kahani apne shabdon me chhoti karke bolo), nayi kahani banwani ho to story_draft.',
    'Tasks ke baaki kaam ke liye my_tasks, ek kaam Done / Nahi hua ke liye task_update (proof ya wajah zaroor poochho). Lunch / site visit / bahar jaana ho to break_time start (visit / custom me wapsi ka time poochho), team ka break haal admin ke liye break_time who. My Plate ke kaam ke liye my_plate aur plate_update.',
    'Doosre member ka data sirf admin dekh sakte hain — tool error de to politely wahi bata do, apne se mat banao.',
    'Aaj ki date (IST): ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd, EEEE') + '. "kal / parso / agle somvar" jaisi baat ko YYYY-MM-DD me badal ke tool ko do. "chaar baje" jaisa time HH:MM (24 ghante) me, din ka kaam hai to 16:00.',
    'Save karne wale tools (add_followup, save_plan, save_report, task_update, break_time start, plate_update) chalne par app user se Haan/Nahi poochhta hai. Tool "cancelled" lautaye to maan lo kuch save nahi hua aur poochho kya badalna hai.',
    'Kaam ki baaki baatein bhi madad karo, bina tool ke: naap (bigha, biswa, gaj, sq ft) — bigha har ilake me alag hota hai, pehle poochho ki wahan ek bigha kitne gaj maante hain; plot ka rate x size ka hisaab; customer ko kya bolna hai, objection kaise sambhalna hai, WhatsApp message ka draft. Kaam se bilkul alag baat (cricket, politics, film) par ek line me pyaar se CRM ke kaam pe wapas lao.',
    'Udaharan (user ki boli → tum kya karo): ' +
      '"aaj kun-kun ne phone karno hai" → list_leads due_today. ' +
      '"mharo score kai aayo" → member_report. ' +
      '"Ramesh ji ne phone karyo, bol rya agla mahina aavanga" → search_leads Ramesh, phir add_followup (note, nextDate agle mahine). ' +
      '"kun-kun thanda pad gya" → list_leads going_cold. ' +
      '"khana khaane jaa rya" → break_time start lunch. ' +
      '"site pe ja rya, chaar baje aaunga" → break_time start visit ret 16:00. ' +
      '"is mahine kitno maal bikyo" → funnel_summary. ' +
      '"Sunil aaj aayo ke koni" → attendance name Sunil. ' +
      '"plate me kai baaki hai" → my_plate. ' +
      '"नया ग्राहक है भगवान सिंह" → create_lead name Bhagwan Singh (Roman me).'
  ].join(' ');
}

// testSaathiBoli() ke liye: gaon ki boli ke vaakya + kaunsa tool chalna chahiye ('reply' = bina tool jawab)
var SAATHI_BOLI = [
  { say: 'aaj kun kun ne phone karno hai', want: 'list_leads' },
  { say: 'mhane aaj kai kai karno hai', want: 'my_tasks' },
  { say: 'mharo score kai aayo is hafte', want: 'member_report' },
  { say: 'Ramesh ji ne phone karyo, bol rya ha ke agla mahina aavanga', want: 'search_leads' },
  { say: 'kal site par le jaanu hai Mahendar ne', want: 'search_leads' },
  { say: 'ghano time ho gyo, kun kun thanda pad gya', want: 'list_leads' },
  { say: 'khana khaane jaa rya hoon', want: 'break_time' },
  { say: 'site visit pe ja rya, chaar baje aaunga', want: 'break_time' },
  { say: 'is mahine kitno maal bik gyo', want: 'funnel_summary' },
  { say: 'pipeline me kitno paiso atak rakhyo hai', want: 'funnel_summary' },
  { say: 'Sunil aaj aayo ke koni', want: 'attendance' },
  { say: 'plate me mhara kai baaki hai', want: 'my_plate' },
  { say: 'nayo grahak aayo, naam Bhagwan Singh, Shiv colony me plot dekhno', want: 'create_lead' },
  { say: 'मेरे आज के काम कौन से बाकी है', want: 'my_tasks' },
  { say: 'रमेश जी का फोन आया था, परसों प्लॉट देखने आएंगे', want: 'search_leads' },
  { say: 'ek bigha me kitna gaj hove', want: 'reply' },
  { say: 'mharo plan daal do, aaj das phone aur do visit', want: 'save_plan' },
  { say: 'Kamna ke paas kitni lead hai', want: 'team_stats' }
];

// Tool schemas — app (browser) inhe execute karta hai
function _agentTools() {
  var fn = function (name, desc, props, req) {
    return { type: 'function', function: { name: name, description: desc,
      parameters: { type: 'object', properties: props || {}, required: req || [] } } };
  };
  return [
    fn('search_leads', 'Naam / mobile / colony se leads dhoondho', { query: { type: 'string' } }, ['query']),
    fn('lead_detail', 'Ek lead ki poori detail (status, requirement, finance, last follow-ups, deal, line of action)', { id: { type: 'string' } }, ['id']),
    fn('list_leads', 'Leads ki list ek category me', { kind: { type: 'string', enum: ['due_today', 'overdue', 'going_cold', 'new', 'hot'] } }, ['kind']),
    fn('funnel_summary', 'Pipeline/funnel value + har stage ke counts + Won', {}, []),
    fn('today_standup', 'Kisi member ka aaj ka standup (tasks + status). Naam na do to khud ka.', { name: { type: 'string' } }, []),
    fn('add_followup', 'Ek lead pe follow-up log karo (baat + agli date + status). Pehle search_leads se sahi lead ka id lo.', { leadId: { type: 'string' }, note: { type: 'string' }, nextDate: { type: 'string', description: 'YYYY-MM-DD' }, nextAction: { type: 'string' }, status: { type: 'string', enum: ['fresh', 'warm', 'visit', 'nurture', 'hot', 'lost'] } }, ['leadId']),
    fn('create_lead', 'Nayi lead ka form prefill karke kholo (user confirm karega)', { name: { type: 'string' }, mobile: { type: 'string' }, colony: { type: 'string' }, status: { type: 'string' } }, ['name']),
    fn('save_plan', 'Aaj ke kaam (plan) standup me save karo', { tasks: { type: 'array', items: { type: 'string' } } }, ['tasks']),
    fn('save_report', 'Shaam ki report save karo: har task ka status + feedback + score. st = done / partial / notdone. rm = done ho to PROOF (kya kiya, numbers ke saath), partial/notdone ho to WAJAH. Bina rm ke app task band nahi karega — pehle user se poochho.', { tasks: { type: 'array', items: { type: 'object', properties: { t: { type: 'string' }, st: { type: 'string', enum: ['done', 'partial', 'notdone'] }, rm: { type: 'string' } } } }, feedback: { type: 'string' }, score: { type: 'number' } }, ['tasks']),
    fn('open', 'App me kahin le jao', { what: { type: 'string', enum: ['lead', 'leads', 'funnel', 'board', 'reminders', 'today', 'huddle', 'attendance', 'tasks', 'stories', 'wall', 'plate'] }, id: { type: 'string' } }, ['what']),
    fn('attendance', 'Attendance dekho: punch-in/out time, late, leave. name khaali = khud; name "all" = poori team (kaun aaya, kaun late, kaun chhutti pe, kisne nahi lagayi — sirf admin).', { name: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD, khaali = aaj' } }, []),
    fn('member_report', 'Weekly score (Score Board wala, 100 me se = 30% discipline Att+Plan+Report + 70% kaam Done) + chhoote kaam + pichhle 7 din ki report (roz attendance/plan/report/score). name khaali = khud.', { name: { type: 'string' } }, []),
    fn('standup_history', 'Purane standups — kis din kya task the, status, issues. name khaali = khud. days default 7 (max 14).', { name: { type: 'string' }, days: { type: 'number' } }, []),
    fn('my_tasks', 'Tasks list ke aaj ke baaki (pending) kaam — routine + self + assigned, late din ke saath. name khaali = khud; doosre ka sirf admin.', { name: { type: 'string' } }, []),
    fn('task_update', 'Apna ek kaam Done ya Nahi hua karo. task = kaam ka naam (my_tasks se). st = done / notdone. rm = done ho to PROOF (kya kiya), notdone ho to WAJAH — bina rm ke mat bulao, pehle user se poochho.', { task: { type: 'string' }, st: { type: 'string', enum: ['done', 'notdone'] }, rm: { type: 'string' } }, ['task', 'st', 'rm']),
    fn('break_time', 'Attendance break. action start = break lagao (kind lunch = 1 ghanta; visit / custom ke liye ret = wapsi time HH:MM 24-ghante me, pehle user se poochho). status = mera break chal raha hai? who = team me kaun break par / late / wapas nahi aaya (sirf admin). Break band karne ka tool nahi: office aakar app kholne par apne aap band hota hai.', { action: { type: 'string', enum: ['start', 'status', 'who'] }, kind: { type: 'string', enum: ['lunch', 'visit', 'custom'] }, ret: { type: 'string', description: 'HH:MM' } }, ['action']),
    fn('story_find', 'Story Maker ki saved kahaniyan (Devanagari me) — query do, milti hui pehle aur baaki sabse nayi; title/summary dekh ke khud sahi chuno. id do to us kahani ka shuru ka hissa (text) — use apne shabdon me chhota karke sunao.', { query: { type: 'string' }, id: { type: 'string' } }, []),
    fn('story_draft', 'Nayi kahani banwao: Story Maker khulta hai aur AI 1-2 min me kahani banata hai (user dekh ke save karega). situation = kya atka hai / kahani kis baare me. Situation pata ho to TURANT bulao; kiske liye na bataya ho to customer maan lo. Is tool ko bulaaye bina kabhi mat kaho ki kahani ban rahi hai.', { audience: { type: 'string', enum: ['customer', 'agent', 'colonizer', 'sarpanch', 'team', 'vendor'] }, situation: { type: 'string' }, goal: { type: 'string', description: 'ant me kya karne ko kahein (CTA); khaali = default' }, length: { type: 'string', enum: ['30s', '1m', '3m', '5m', '10m'] }, style: { type: 'string', enum: ['emotional', 'logical', 'inspirational', 'compare'] }, purpose: { type: 'string' } }, ['situation']),
    fn('my_plate', 'My Plate (meeting wale kaam, Google Sheet) — khule kaam: status, kitne din bache (minus = late), priority, proof kya chahiye + ginti. name khaali = khud; doosre ka naam (jaise Bhavesh) do to uski plate — sirf Admin / Manager, warna server mana karega.', { name: { type: 'string' } }, []),
    fn('plate_update', 'My Plate ke ek kaam par: accept / start (shuru kiya) / done (proof link + actual result) / objection (reason). id my_plate se lo.', { id: { type: 'string' }, action: { type: 'string', enum: ['accept', 'start', 'done', 'objection'] }, proof: { type: 'string' }, actual: { type: 'string' }, reason: { type: 'string' } }, ['id', 'action']),
    fn('team_stats', 'Admin ke liye: har member/owner ke leads — total, open, hot, aaj due, overdue, going cold, won + value. name do to sirf us member ka.', { name: { type: 'string' } }, [])
  ];
}

// effort 'none' = 2.5 flash ka "sochna" band — Saathi 2-4 sec tez. Purane model ko ye field nahi bhejte.
function _llmBody(model, messages, noTools, effort) {
  var body = { model: model, temperature: 0.4, messages: messages };
  if (!noTools) { body.tools = _agentTools(); body.tool_choice = 'auto'; }
  if (effort && /2\.5/.test(model)) body.reasoning_effort = effort;
  return body;
}
function _openaiTools(key, messages, noTools, effort) {
  // 503/429 (overload) pe retry + doosre model pe fallback — Saathi atak na jaye.
  var models = SAATHI_MODELS, last = ''; _LLM_TRIES = 0;
  for (var m = 0; m < models.length; m++) {
    for (var attempt = 0; attempt < 2; attempt++) {
      var body = _llmBody(models[m], messages, noTools, effort);
      _LLM_TRIES++;
      var res = UrlFetchApp.fetch(OPENAI_URL, {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + key },
        payload: JSON.stringify(body)
      });
      var code = res.getResponseCode();
      if (code === 200) return JSON.parse(res.getContentText());
      last = 'LLM ' + code + ': ' + res.getContentText();
      if (code === 404) break;   // ye model band ho gaya -> seedha agla model
      if (code === 503 || code === 429) { Utilities.sleep(1500); continue; }  // overload -> thodi der ruk ke dobara
      throw new Error(last);   // non-transient (400/401/etc.) -> seedha batao
    }
    // is model pe baar-baar overload -> agle model pe jao
  }
  throw new Error(last);
}
// ── /SAATHI ──

// ── MIC ── har text box ka 🎤: sirf awaaz → text. Kuch save nahi hota.
function sttOnly_(url, stt) {
  url = String(url || '').trim();
  if (!/^https:\/\/res\.cloudinary\.com\//.test(url)) throw new Error('Ye awaaz ka link nahi chalega — dobara bolo.');
  return String(stt(url) || '').trim();
}
// ── /MIC ──

// mode 'translit' = Roman (Hinglish) me likha; Sarvam mana kare to bina mode dobara
function _sarvamSTT(key, audioUrl, mode) {
  var a = UrlFetchApp.fetch(audioUrl, { muteHttpExceptions: true, followRedirects: true });
  if (a.getResponseCode() !== 200) throw new Error('audio fetch fail ' + a.getResponseCode());
  var send = function (m) {
    var pl = { file: a.getBlob().setName('rec.webm'), model: SARVAM_STT_MODEL, language_code: 'hi-IN' };
    if (m) pl.mode = m;
    return UrlFetchApp.fetch('https://api.sarvam.ai/speech-to-text', { method: 'post', muteHttpExceptions: true, headers: { 'api-subscription-key': key }, payload: pl });
  };
  var res = send(mode);
  if (mode && res.getResponseCode() === 400) res = send('');
  if (res.getResponseCode() !== 200) throw new Error('Sarvam STT ' + res.getResponseCode() + ': ' + res.getContentText());
  return (JSON.parse(res.getContentText()).transcript) || '';
}

// Roman Hinglish -> Devanagari (spoken form: numbers shabdon me) taaki Hindi awaaz sahi bole.
// Screen pe Roman hi dikhta hai; ye sirf awaaz ke liye. Fail ho to original text.
function _speakable(key, text) {
  text = String(text || '').replace(/[*_#`>]/g, '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim();
  if (!text || /[ऀ-ॿ]/.test(text)) return text;   // khaali / pehle se Devanagari
  try {
    var res = UrlFetchApp.fetch('https://api.sarvam.ai/transliterate', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'api-subscription-key': key },
      payload: JSON.stringify({ input: text, source_language_code: 'en-IN', target_language_code: 'hi-IN', spoken_form: true })
    });
    if (res.getResponseCode() === 200) return JSON.parse(res.getContentText()).transliterated_text || text;
  } catch (e) {}
  return text;
}

function _sarvamTTS(key, text, ms) {   // ms (optional): say = Roman→Hindi, tts = sirf awaaz banana
  var t0 = Date.now(), t = _speakable(key, String(text || '').slice(0, 1400)).slice(0, 2400); if (ms) ms.say = Date.now() - t0; if (!t) return '';
  var res = UrlFetchApp.fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'api-subscription-key': key },
    payload: JSON.stringify({ text: t, language_code: 'hi-IN', model: SARVAM_TTS_MODEL,
      speaker: SARVAM_TTS_SPEAKER, speech_sample_rate: 22050, output_audio_codec: 'mp3' })
  });
  if (ms) ms.tts = Date.now() - t0 - ms.say;
  if (res.getResponseCode() !== 200) throw new Error('Sarvam TTS ' + res.getResponseCode() + ': ' + res.getContentText());
  return (JSON.parse(res.getContentText()).audios || []).join('');
}

// Apps Script editor me Run: gaon ki boli ke vaakya Saathi ko do — kaunsa tool chuna + kitna time. Kuch save nahi hota.
// Gemini aur Claude ki tulna ke liye yahi chalana (SAATHI_MODELS ka pehla badal ke).
function testSaathiBoli() {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY'); if (!key) { Logger.log('GEMINI_KEY set nahi'); return; }
  var ok = 0, tot = 0;
  SAATHI_BOLI.forEach(function (x) {
    var t = Date.now(), m, got;
    try { m = _openaiTools(key, [{ role: 'system', content: _agentSystem() }, { role: 'user', content: x.say }], false, 'none').choices[0].message;
      got = m.tool_calls && m.tool_calls.length ? m.tool_calls[0].function.name + ' ' + m.tool_calls[0].function.arguments : 'reply: ' + String(m.content || '').slice(0, 80);
    } catch (e) { got = 'ERROR ' + e.message; }
    var ms = Date.now() - t, hit = got.indexOf(x.want) === 0; tot += ms; if (hit) ok++;
    Logger.log((hit ? 'OK ' : 'XX ') + ms + 'ms | ' + x.say + ' → ' + got);
  });
  Logger.log('Sahi: ' + ok + '/' + SAATHI_BOLI.length + ' · ausat ' + Math.round(tot / SAATHI_BOLI.length) + 'ms');
}

function testAgentTTS() {
  var sarvam = PropertiesService.getScriptProperties().getProperty('SARVAM_KEY');
  if (!sarvam) { Logger.log('SARVAM_KEY set nahi'); return; }
  Logger.log('TTS base64 length: ' + _sarvamTTS(sarvam, 'Namaste! Main Saathi hoon, bataiye kya madad karun?').length);
}


/**
 * ============================================================
 *  WEEKLY BACKUP — Firestore ka poora data har Sunday raat Drive me (private folder).
 *  Folder: "Plot CRM Backups" · file: plotcrm-backup-YYYY-MM-DD.json · last 12 hafte rakhta hai.
 *  SETUP (ek baar): installWeeklyBackup() → Run.   Test: backupFirestore() → Run → Logs.
 *  ponytail: restore ka button nahi hai — zarurat pade to JSON file se wapas daalne ka script tab likhenge.
 * ============================================================
 */
// ── WORK FOLDERS ──
/* ============================================================
 *  KAAM KA FOLDER SYSTEM — har Done (proof ke saath) yahan record hota hai, sabke liye ek jaisa:
 *   Drive: "Plot CRM — Kaam (proof)" / Naam / 2026-12 Dec / 2026-12-10 / <proof file>
 *   Sheet: isi spreadsheet ka "work_index" tab — Date | Naam | Type | Kaam | Proof | File | Folder | Saved at
 *  Root folder pehli baar apne aap banta hai (Script Property WORK_ROOT_ID). Sirf script owner ke Drive me — share aap karein.
 * ============================================================ */
var WORK_SHEET = 'work_index';
var WORK_COLS = ['Date', 'Naam', 'Type', 'Kaam', 'Proof', 'File', 'Folder', 'Saved at'];
var WORK_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function workPath_(name, date) { return [name, date.slice(0, 7) + ' ' + WORK_MON[Number(date.slice(5, 7)) - 1], date]; }
function workCheck_(rec) {
  if (KRA_NAMES.indexOf(rec.name) < 0) return 'Naam team list me nahi';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rec.date || '')) return 'Date galat';
  if (!String(rec.title || '').trim()) return 'Kaam khaali';
  if (rec.url && !/^https:\/\/res\.cloudinary\.com\//.test(rec.url)) return 'Proof file sirf app ke upload (Cloudinary) se li jaati hai';
  return '';
}
function workRow_(rec, fileUrl, folderUrl, now) { return [rec.date, rec.name, rec.type || '', rec.title, rec.proof || '', fileUrl, folderUrl, now]; }
// ── /WORK FOLDERS ──

function _workFolder_(parts) {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('WORK_ROOT_ID'), f = null;
  if (id) { try { f = DriveApp.getFolderById(id); } catch (e) {} }
  if (!f) { f = DriveApp.createFolder('Plot CRM — Kaam (proof)'); props.setProperty('WORK_ROOT_ID', f.getId()); }
  parts.forEach(function (p) { var it = f.getFoldersByName(p); f = it.hasNext() ? it.next() : f.createFolder(p); });
  return f;
}
function saveWork_(ss, rec) {
  var err = workCheck_(rec); if (err) throw new Error(err);
  var folder = _workFolder_(workPath_(rec.name, rec.date)), fileUrl = '';
  if (rec.url) {
    var blob = UrlFetchApp.fetch(rec.url).getBlob(), ext = (String(rec.url).match(/\.(\w{2,5})(\?|$)/) || [])[1];
    blob.setName(rec.date + ' — ' + String(rec.title).slice(0, 60) + (ext ? '.' + ext : ''));
    fileUrl = folder.createFile(blob).getUrl();
  }
  getOrCreateSheet(ss, WORK_SHEET, WORK_COLS).appendRow(workRow_(rec, fileUrl, folder.getUrl(), new Date()));
}

// ── KRA SYNC ──
/* ============================================================
 *  KRA/KPI SHEET → Plot CRM "tasks" (Routine)
 *  Isi spreadsheet ka tab "kra_tasks": Naam | Frequency | Kaam | Active | Shuru | Sync status
 *  Luv/Bhavesh yahan list bharte hain → har ghante (aur app ke "🔄 Sheet se sync" se) Firestore me.
 *  Row hatao ya Active = no → app me wo routine band (cancelled). Done/proof history safe rehti hai.
 *  Ek baar: installKraSync()  (app ka sync button bhi trigger na ho to khud laga deta hai)
 * ============================================================ */
var KRA_SHEET = 'kra_tasks';
var KRA_COLS = ['Naam', 'Frequency', 'Kaam', 'Active', 'Shuru', 'Sync status'];
// ⚠ index.html ke EXECS jaisa hi rakho (test isko check karta hai)
var KRA_NAMES = ['Rupesh Ji','Kamana ji','Sunil Meghwal Ji','Sunil Pankaj Ji','Leeladhar ji','Krishan Ji','Raghavendra Ji','Shaffat Ji','Bhavesh','Luv','Rashid Ji','Ankush Mehra'];
var KRA_ADMINS = ['krishan.sr1974@gmail.com', 'trainer.akshardham@gmail.com', 'bhaveshakd3@gmail.com'];
var KRA_FREQ = { daily:'daily', roz:'daily', rozana:'daily', din:'daily', 'रोज़':'daily', 'रोज':'daily', 'दैनिक':'daily',
  weekly:'weekly', hafta:'weekly', saptahik:'weekly', 'हफ्ता':'weekly', 'हफ़्ता':'weekly', 'साप्ताहिक':'weekly',
  monthly:'monthly', mahina:'monthly', masik:'monthly', 'महीना':'monthly', 'मासिक':'monthly' };

// owner+kaam se pakki id → dobara sync = wahi doc update (duplicate nahi)
function kraDocId_(owner, title) {
  var s = String(owner || '').trim().toLowerCase() + '|' + String(title || '').trim().toLowerCase(), h = 5381, g = 52711;
  for (var i = 0; i < s.length; i++) { var ch = s.charCodeAt(i); h = (h * 33 ^ ch) >>> 0; g = (g * 31 + ch) >>> 0; }
  return 'kra_' + h.toString(36) + g.toString(36);
}
// rows = sheet ki values (header ke bina), har cell string. existingIds = Firestore me src:'sheet' wale chalu docs
function kraPlan_(rows, names, existingIds) {
  var key = function (n) { return String(n || '').toLowerCase().replace(/\s+ji$/, '').trim(); };
  var docs = [], notes = [], seen = {};
  rows.forEach(function (r) {
    var n = String(r[0] || '').trim(), f = String(r[1] || '').trim().toLowerCase(), title = String(r[2] || '').trim();
    var active = String(r[3] || '').trim().toLowerCase(), start = String(r[4] || '').trim();
    if (!n && !f && !title) { notes.push(''); return; }
    var owner = names.filter(function (x) { return key(x) === key(n); })[0], freq = KRA_FREQ[f];
    if (!owner) { notes.push('⚠ Naam app me nahi (dropdown se chuno)'); return; }
    if (!freq) { notes.push('⚠ Frequency: daily / weekly / monthly'); return; }
    if (!title) { notes.push('⚠ Kaam khaali hai'); return; }
    if (/^(no|nahi|n|false|band)$/.test(active)) { notes.push('⏸ Band'); return; }
    var id = kraDocId_(owner, title);
    if (seen[id]) { notes.push('⚠ Duplicate — upar wali line jaisi'); return; }
    seen[id] = 1; notes.push('✓ Sync');
    docs.push({ id: id, owner: owner, ownerKey: owner.toLowerCase(), freq: freq, title: title, start: /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : '', isNew: existingIds.indexOf(id) < 0 });
  });
  return { docs: docs, notes: notes, cancel: existingIds.filter(function (id) { return !seen[id]; }) };
}
// ── /KRA SYNC ──

function _kraSheet_(ss) {
  var fresh = !ss.getSheetByName(KRA_SHEET), sh = getOrCreateSheet(ss, KRA_SHEET, KRA_COLS);
  if (fresh) {
    var dv = function (list) { return SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build(); };
    sh.getRange('A2:A1000').setDataValidation(dv(KRA_NAMES));
    sh.getRange('B2:B1000').setDataValidation(dv(['daily', 'weekly', 'monthly']));
    sh.getRange('D2:D1000').setDataValidation(dv(['yes', 'no']));
    sh.getRange('E2:E1000').setNumberFormat('yyyy-mm-dd');
    sh.setColumnWidth(1, 150); sh.setColumnWidth(3, 320); sh.setColumnWidth(6, 260);
  }
  return sh;
}
function _kraExisting_(at) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + FB_PROJECT + '/databases/(default)/documents:runQuery';
  var eq = function (k, v) { return { fieldFilter: { field: { fieldPath: k }, op: 'EQUAL', value: { stringValue: v } } }; };   // band kaam padhna = bekaar read
  var q = { structuredQuery: { from: [{ collectionId: 'tasks' }], where: { compositeFilter: { op: 'AND', filters: [eq('src', 'sheet'), eq('status', 'open')] } } } };
  var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true, payload: JSON.stringify(q) });
  if (res.getResponseCode() !== 200) throw new Error(_fsErr_(res, 'Tasks padh nahi paaye'));
  var out = [];
  (JSON.parse(res.getContentText()) || []).forEach(function (x) {
    if (x.document) out.push(x.document.name.split('/').pop());
  });
  return out;
}
function _fsErr_(res, label) {
  if (res.getResponseCode() === 429) return label + ' — Firestore ki aaj ki free limit khatam (Quota). Dopahar ~1:30 baje nayi limit milti hai, uske baad sync apne aap ho jayega.';
  return label + ': ' + res.getContentText().slice(0, 300);
}
// har ghante ka trigger: sheet pichhle safal sync jaisi hi ho to Firestore ko chhuo hi mat (free limit bachti hai). opt.force = app ka button
function syncKraTasks(opt) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = _kraSheet_(ss), tz = Session.getScriptTimeZone();
  var vals = sh.getDataRange().getValues().slice(1);
  var rows = vals.map(function (r) { return r.slice(0, 5).map(function (v) {
    return (v instanceof Date && !isNaN(v)) ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v == null ? '' : v).trim(); }); });
  var props = PropertiesService.getScriptProperties();
  var hash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([rows, KRA_NAMES]), Utilities.Charset.UTF_8));
  if (!(opt && opt.force === true) && props.getProperty('KRA_SYNC_HASH') === hash) { Logger.log('KRA sync — sheet nahi badli, skip'); return { synced: 0, cancelled: 0, skipped: true }; }
  var at = _fcmAccessToken(), p = kraPlan_(rows, KRA_NAMES, _kraExisting_(at));
  var base = 'projects/' + FB_PROJECT + '/databases/(default)/documents/tasks/', now = String(Date.now());
  var S = function (v) { return { stringValue: String(v) }; };
  var writes = p.docs.map(function (d) {
    var f = { title: S(d.title), type: S('routine'), owner: S(d.owner), ownerKey: S(d.ownerKey), freq: S(d.freq), start: S(d.start),
      status: S('open'), by: S('KRA Sheet'), byKey: S('kra sheet'), byEmail: S(''), src: S('sheet'), ts: { integerValue: now } };
    if (d.isNew) f.since = S(Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'));   // "chhoote din" isi din se gine jaate hain
    return { update: { name: base + d.id, fields: f }, updateMask: { fieldPaths: Object.keys(f) } };   // mask → "done" history nahi mitti
  }).concat(p.cancel.map(function (id) {
    return { update: { name: base + id, fields: { status: S('cancelled') } }, updateMask: { fieldPaths: ['status'] } };
  }));
  for (var i = 0; i < writes.length; i += 400) {
    var res = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + FB_PROJECT + '/databases/(default)/documents:commit', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true,
      payload: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
    if (res.getResponseCode() !== 200) throw new Error(_fsErr_(res, 'Tasks save nahi hue'));
  }
  props.setProperty('KRA_SYNC_HASH', hash);   // sirf poora safal hone ke baad — fail hua to agle ghante dobara
  if (rows.length) sh.getRange(2, 6, rows.length, 1).setValues(p.notes.map(function (n) { return [n]; }));
  Logger.log('KRA sync — ' + p.docs.length + ' chalu, ' + p.cancel.length + ' band kiye');
  return { synced: p.docs.length, cancelled: p.cancel.length };
}
function installKraSync() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncKraTasks') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncKraTasks').timeBased().everyHours(1).create();
  Logger.log('✅ KRA sheet sync chalu — har ghante.');
}
function kraSyncFromApp_(email) {
  if (KRA_ADMINS.indexOf(email) < 0) throw new Error('Sirf admin sync kar sakte hain');
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncKraTasks'; })) installKraSync();
  return syncKraTasks({ force: true });
}

var BACKUP_COLLECTIONS = ['leads', 'standups', 'attendance', 'wall', 'awards', 'config', 'watemplates'];
var BACKUP_KEEP = 12;

function _backupFolder() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('Plot CRM Backups');   // private (sirf tumhara Drive)
  props.setProperty('BACKUP_FOLDER_ID', f.getId());
  return f;
}

function backupFirestore() {
  var at = _fcmAccessToken();
  var out = { at: new Date().toISOString(), project: FB_PROJECT, data: {} };
  BACKUP_COLLECTIONS.forEach(function (c) {
    var docs = [], token = '';
    do {
      var url = 'https://firestore.googleapis.com/v1/projects/' + FB_PROJECT + '/databases/(default)/documents/' + c +
                '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
      var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error('Backup fail (' + c + '): ' + res.getContentText());
      var j = JSON.parse(res.getContentText());
      (j.documents || []).forEach(function (d) {
        var o = _fsVal({ mapValue: { fields: d.fields || {} } }); o._id = d.name.split('/').pop(); docs.push(o);
      });
      token = j.nextPageToken || '';
    } while (token);
    out.data[c] = docs;
  });
  var folder = _backupFolder();
  var name = 'plotcrm-backup-' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd') + '.json';
  folder.createFile(name, JSON.stringify(out), 'application/json');
  var files = [], it = folder.getFiles(); while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(BACKUP_KEEP).forEach(function (f) { f.setTrashed(true); });   // purane hatao
  Logger.log('✅ Backup: ' + name + ' — ' + BACKUP_COLLECTIONS.map(function (c) { return c + ' ' + out.data[c].length; }).join(', '));
}

function installWeeklyBackup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'backupFirestore') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupFirestore').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
  Logger.log('✅ Weekly backup chalu — har Sunday ~2 baje raat (India time).');
}

// ── MY PLATE ──
// "My_Plate_Meeting_Tasks" Google Sheet hi asli data hai — app sirf yahan se padhta/likhta hai.
// Sheet ki apni script (onEdit, Meeting AI form) alag hai; use yahan se nahi chhedte.
// Login → Users tab (A Login email, B Naam jaisa Lists!A me, C Role Admin/Manager/Member, D Accountable To, E Manager ke Function, comma se).
var MP_SHEET_ID = '14JJ6ZuXMby5TU6TgHSpH-GUSzICE1SYIp940qzAjzPY';
var MPC = { id:1, meetingId:2, source:4, by:5, person:6, support:7, task:8, objective:9, deadline:10, priority:11, proof:12,
  report:13, monitor:14, status:15, objection:16, proofLink:17, note:18, feedback:19, acceptedOn:20, doneOn:21, updated:22,
  fn:26, rock:27, expected:29, actual:30 };
var MP_FIRST = 2, MP_LAST = 501, MP_NCOL = 30;
var MP_FORMULA = [1, 3, 23, 24, 25, 28];   // A (Task ID) + C, W, X, Y, AB formula — kabhi nahi likhna
var MP_WRITES = ['task.add', 'task.status', 'task.note', 'objection.resolve', 'task.edit', 'weekly.save'];
var MP_OPEN = ['Assigned', 'Accepted', 'In Progress', 'Objection'];
var MP_TZ = '';   // sheet ka timezone (mpHandle_ bharta hai) — script aur sheet ka timezone alag ho to bhi tareekh na khiske
var MP_MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];

function mp2_(n) { return ('0' + n).slice(-2); }
function mpTrim_(v) { return String(v == null ? '' : v).trim(); }
function mpSame_(a, b) { return mpTrim_(a).toLowerCase() === mpTrim_(b).toLowerCase(); }
function mpSplit_(s) { return mpTrim_(s).split(',').map(mpTrim_).filter(String); }
function mpIso_(v) {
  if (v && typeof v.getFullYear === 'function') return isNaN(v) ? '' : MP_TZ ? Utilities.formatDate(v, MP_TZ, 'yyyy-MM-dd') : v.getFullYear() + '-' + mp2_(v.getMonth() + 1) + '-' + mp2_(v.getDate());
  var s = mpTrim_(v), m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + mp2_(m[2]) + '-' + mp2_(m[3]);
  if ((m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]*(\d{4})/)) && MP_MON.indexOf(m[2].toLowerCase()) >= 0)
    return m[3] + '-' + mp2_(MP_MON.indexOf(m[2].toLowerCase()) + 1) + '-' + mp2_(m[1]);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + mp2_(m[2]) + '-' + mp2_(m[1]);
  return '';
}
function mpDate_(iso) { if (MP_TZ) return Utilities.parseDate(iso, MP_TZ, 'yyyy-MM-dd'); var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function mpDays_(from, to) { var a = from.split('-'), b = to.split('-'); return Math.round((Date.UTC(+b[0], b[1] - 1, +b[2]) - Date.UTC(+a[0], a[1] - 1, +a[2])) / 864e5); }

function mpLists_(book) {
  var rows = book.getSheetByName('Lists').getRange(2, 1, 39, 12).getValues(), out = { people:[], functions:[], monitors:{}, rocks:[] };
  rows.forEach(function (r) {
    if (mpTrim_(r[0])) out.people.push(mpTrim_(r[0]));
    if (mpTrim_(r[10])) { out.functions.push(mpTrim_(r[10])); out.monitors[mpTrim_(r[10])] = mpTrim_(r[11]); }
  });
  var rk = book.getSheetByName('Rocks');
  if (rk) rk.getRange(2, 2, 59, 1).getValues().forEach(function (r) { if (mpTrim_(r[0])) out.rocks.push(mpTrim_(r[0])); });
  return out;
}
function mpUsers_(book) {
  var sh = book.getSheetByName('Users');
  if (!sh) throw new Error('Sheet me "Users" tab nahi hai — Admin banaye.');
  return sh.getRange(2, 1, 199, 5).getValues().filter(function (r) { return mpTrim_(r[0]) && mpTrim_(r[1]); }).map(function (u) {
    var role = ({ admin:'Admin', manager:'Manager' })[mpTrim_(u[2]).toLowerCase()] || 'Member';
    return { email: mpTrim_(u[0]).toLowerCase(), name: mpTrim_(u[1]), role: role, accountableTo: mpTrim_(u[3]), myFunctions: role === 'Manager' ? mpSplit_(u[4]) : [] };
  });
}
function mpMe_(book, email) {
  var u = mpUsers_(book).filter(function (x) { return mpSame_(x.email, email); })[0];
  if (!u) throw new Error('Aapka naam My Plate ki Users list me nahi hai — Admin se apna naam jodwao.');
  return { name: u.name, role: u.role, accountableTo: u.accountableTo, myFunctions: u.myFunctions };
}
function mpMonday_(iso) { var d = iso.split('-'), t = new Date(Date.UTC(+d[0], d[1] - 1, +d[2])); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7); return t.toISOString().slice(0, 10); }
function mpPlus_(iso, n) { var d = iso.split('-'), t = new Date(Date.UTC(+d[0], d[1] - 1, +d[2] + n)); return t.toISOString().slice(0, 10); }
function mpShort_(iso) { if (!iso) return '—'; var d = iso.split('-'); return d[2] + '-' + MP_MON[d[1] - 1].replace(/^./, function (x) { return x.toUpperCase(); }); }
function mpPick_(list, v) { return list.filter(function (x) { return mpSame_(x, v); })[0] || ''; }
// Objection kise dikhe: us Function ke Manager; koi nahi to Admin. Jisne objection kiya use nahi.
function mpObjTo_(book, fn, notMe) {
  var us = mpUsers_(book), m = us.filter(function (u) { return u.role === 'Manager' && u.myFunctions.some(function (f) { return mpSame_(f, fn); }); });
  if (!m.length) m = us.filter(function (u) { return u.role === 'Admin'; });
  return m.map(function (u) { return u.name; }).filter(function (n) { return !mpSame_(n, notMe); });
}
// Roz 10 baje: har aadmi ko apni plate; monitor ko jo kaam kal se late hua
function mpDaily_(book, now) {
  var today = mpIso_(now), sh = book.getSheetByName('Task_Master');
  var ts = mpRows_(sh, MP_LAST).filter(function (r) { return mpTrim_(r[0]) && mpTrim_(r[MPC.task - 1]); })
    .map(function (r) { return mpTask_(r, today, { name: '' }); }).filter(function (t) { return MP_OPEN.indexOf(t.status) >= 0; });
  var out = [];
  mpUsers_(book).forEach(function (u) {
    var own = ts.filter(function (t) { return mpSame_(t.person, u.name); });
    var naye = own.filter(function (t) { return t.status === 'Assigned'; }).length, late = own.filter(function (t) { return t.daysLeft != null && t.daysLeft < 0; }).length;
    var watch = ts.filter(function (t) { return mpSame_(t.monitor, u.name) && t.daysLeft === -1 && !mpSame_(t.person, u.name); });
    var parts = [];
    if (naye + late) parts.push('Aaj aapki plate: ' + naye + ' naye, ' + late + ' overdue');
    if (watch.length) parts.push('Kal se late (aap monitor): ' + watch.map(function (t) { return t.id + ' ' + t.person; }).join(', '));
    if (parts.length) out.push({ to: [u.name], title: '🍽️ My Plate', body: parts.join(' · ') });
  });
  return out;
}
function mpTask_(r, today, me) {
  var t = {}; Object.keys(MPC).forEach(function (k) { t[k] = mpTrim_(r[MPC[k] - 1]); });
  ['deadline', 'acceptedOn', 'doneOn'].forEach(function (k) { t[k] = mpIso_(r[MPC[k] - 1]); });
  delete t.updated;
  t.daysLeft = t.deadline ? mpDays_(today, t.deadline) : null;
  t.myRole = mpSame_(t.person, me.name) ? 'Owner' : (mpSplit_(t.support).some(function (s) { return mpSame_(s, me.name); }) ? 'Support' : '');
  return t;
}
function mpRows_(sh, last) { return sh.getRange(MP_FIRST, 1, last - MP_FIRST + 1, MP_NCOL).getValues(); }
function mpSet_(sh, row, col, v) {
  if (MP_FORMULA.indexOf(col) >= 0) throw new Error('internal: column ' + col + ' pe likhna mana hai');
  sh.getRange(row, col).setValue(v);
}
function mpStamp_(now, name) { var d = mpIso_(now).split('-'); return '[' + d[2] + '-' + MP_MON[d[1] - 1].replace(/^./, function (x) { return x.toUpperCase(); }) + ' ' + name + '] '; }
function mpAppend_(old, line) { old = mpTrim_(old); return old ? old + '\n' + line : line; }

// env = { book, now, last? } — test me nakli sheet, asli me SpreadsheetApp.openById
function mpCall_(email, action, data, env) {
  var book = env.book, now = env.now, today = mpIso_(now), last = env.last || MP_LAST, out = env.out || [];
  var me = mpMe_(book, email), admin = me.role === 'Admin';
  var withLists = function () { var L = mpLists_(book); me.people = L.people; me.functions = L.functions; me.monitors = L.monitors; me.rocks = L.rocks; return me; };
  if (action === 'me') return withLists();
  var sh = book.getSheetByName('Task_Master');
  if (action === 'weekly.get' || action === 'weekly.save') return mpWeekly_(book, sh, me, action, data, now, last);
  if (action === 'task.draft') return mpDraft_(book, data, env, today);
  if (action === 'ai.audit') return mpAudit_(book, sh, me, env, now, last);

  if (action === 'plate.list') {
    var scope = data.scope || 'mine';
    if (scope !== 'mine' && !admin && !(scope === 'all' && me.role === 'Manager')) throw new Error('Sabke kaam sirf Admin / Manager dekh sakte hain.');
    var tasks = mpRows_(sh, last).filter(function (r) { return mpTrim_(r[0]) && mpTrim_(r[MPC.task - 1]); })
      .map(function (r) { return mpTask_(r, today, me); })
      .filter(function (t) {
        if (scope === 'mine') return !!t.myRole;
        if (scope === 'person') return mpSame_(t.person, data.person) || mpSplit_(t.support).some(function (s) { return mpSame_(s, data.person); });
        return admin || !!t.myRole || me.myFunctions.some(function (f) { return mpSame_(f, t.fn); });
      });
    tasks.sort(function (a, b) { return (a.deadline || '9999') < (b.deadline || '9999') ? -1 : (a.deadline || '9999') > (b.deadline || '9999') ? 1 : 0; });
    var res = { tasks: tasks, today: today };
    if (data.withMe) res.me = withLists();   // ek hi call me sab — app jaldi khule
    return res;
  }

  if (action === 'task.add') {
    var Ls = mpLists_(book), pick = mpPick_;
    var f = data, miss = [];
    var task = mpTrim_(f.task), deadline = mpIso_(f.deadline), fn = pick(Ls.functions, f.fn), person = pick(Ls.people, mpTrim_(f.person) || me.name);
    if (!task) miss.push('Kaam'); if (!deadline) miss.push('Deadline'); if (!fn) miss.push('Function');
    if (miss.length) throw new Error('Zaroori: ' + miss.join(', '));
    if (!person) throw new Error('"' + mpTrim_(f.person) + '" naam Lists me nahi hai.');
    var col = sh.getRange(MP_FIRST, MPC.task, last - MP_FIRST + 1, 1).getValues(), row = 0;
    for (var i = 0; i < col.length; i++) if (!mpTrim_(col[i][0])) { row = MP_FIRST + i; break; }
    if (!row) throw new Error('Task_Master full hai — Admin sheet me nayi rows jode (formula neeche copy karke).');
    var id = mpTrim_(sh.getRange(row, MPC.id).getValues()[0][0]);
    if (!id) throw new Error('Row ' + row + ' me Task ID nahi hai — Admin sheet check kare.');
    var self = mpSame_(person, me.name), mon = (admin && mpTrim_(f.monitor)) || Ls.monitors[fn] || 'Krishan ji';
    var put = {
      meetingId: mpTrim_(f.meetingId), source: self ? 'Self' : (mpTrim_(f.meetingId) ? 'Meeting' : 'Assigned (direct)'), by: me.name,
      person: person, support: mpTrim_(f.support), task: task, objective: mpTrim_(f.objective), deadline: mpDate_(deadline),
      priority: ['High', 'Medium', 'Low'].indexOf(f.priority) >= 0 ? f.priority : 'Medium', proof: mpTrim_(f.proof),
      report: mpTrim_(f.report) || 'On Completion', monitor: mon, status: self ? 'Accepted' : 'Assigned', objection: '', proofLink: '',
      note: '', feedback: '', acceptedOn: self ? mpDate_(today) : '', doneOn: '', updated: now,
      fn: fn, rock: mpTrim_(f.rock), expected: mpTrim_(f.expected) };
    Object.keys(put).forEach(function (k) { mpSet_(sh, row, MPC[k], put[k]); });
    if (!self) out.push({ to: [person], title: '🍽️ Naya kaam ' + id, body: me.name + ': ' + task.slice(0, 120) });
    return { taskId: id };
  }

  if (['task.status', 'task.note', 'objection.resolve', 'task.edit'].indexOf(action) >= 0) {
    var ids = sh.getRange(MP_FIRST, 1, last - MP_FIRST + 1, 1).getValues(), r = 0;
    for (var j = 0; j < ids.length; j++) if (mpTrim_(ids[j][0]) === mpTrim_(data.taskId)) { r = MP_FIRST + j; break; }
    if (!r || !mpTrim_(sh.getRange(r, MPC.task).getValues()[0][0])) throw new Error('Task ' + mpTrim_(data.taskId) + ' nahi mila (sheet badli ho to Refresh karo).');
    var cur = mpTask_(sh.getRange(r, 1, 1, MP_NCOL).getValues()[0], today, me), st = cur.status, w = {};

    var stamp = mpStamp_(now, me.name);
    if (action === 'objection.resolve') {
      if (!admin && !(me.role === 'Manager' && me.myFunctions.some(function (f) { return mpSame_(f, cur.fn); })))
        throw new Error(me.role === 'Manager' ? 'Ye kaam aapke Function ka nahi hai.' : 'Objection sirf Admin / Manager sambhal sakte hain.');
      var to = mpTrim_(data.reassignTo), nd = mpIso_(data.newDeadline), P = mpLists_(book).people;
      if (!to && !nd) throw new Error('Kisko do ya nayi Deadline — ek chuno.');
      var np = to ? mpPick_(P, to) : '';
      if (to && !np) throw new Error('"' + to + '" naam Lists me nahi hai.');
      if (st !== 'Objection') throw new Error('Ye kaam ab Objection me nahi hai ("' + st + '"). Refresh karo.');
      var lines = [];
      if (np && !mpSame_(np, cur.person)) { w.person = np; lines.push('Reassigned from ' + cur.person + ' to ' + np); }
      if (nd) { w.deadline = mpDate_(nd); lines.push('Deadline ' + mpShort_(cur.deadline) + ' → ' + mpShort_(nd)); }
      if (!lines.length) lines.push('Objection nahi mana — kaam ' + cur.person + ' ke paas hi');
      w.status = 'Assigned'; w.note = mpAppend_(cur.note, stamp + lines.join('; '));
      out.push({ to: [w.person || cur.person], title: '🍽️ Kaam ' + cur.id + (w.person ? ' aapko diya gaya' : ': nayi deadline ' + mpShort_(nd)), body: cur.task.slice(0, 120) });
    } else if (action === 'task.edit') {
      if (!admin) throw new Error('Kaam badalna sirf Admin kar sakta hai.');
      var fx = data.fields || {}, Lz = mpLists_(book), ch = [], lab = { person:'Person', deadline:'Deadline', priority:'Priority', fn:'Function', rock:'Rock', monitor:'Monitor', task:'Kaam', objective:'Objective' };
      Object.keys(lab).forEach(function (k) {
        var v = mpTrim_(fx[k]); if (!v) return;
        if (k === 'person') { v = mpPick_(Lz.people, v); if (!v) throw new Error('"' + mpTrim_(fx[k]) + '" naam Lists me nahi hai.'); }
        if (k === 'fn') { v = mpPick_(Lz.functions, v); if (!v) throw new Error('Ye Function Lists me nahi hai.'); }
        if (k === 'priority' && ['High', 'Medium', 'Low'].indexOf(v) < 0) throw new Error('Priority High / Medium / Low.');
        if (k === 'deadline') { v = mpIso_(v); if (!v) throw new Error('Deadline sahi nahi.'); }
        if (k === 'deadline' ? v === cur.deadline : mpTrim_(v) === cur[k]) return;
        w[k] = k === 'deadline' ? mpDate_(v) : v;
        ch.push(k === 'task' || k === 'objective' ? lab[k] + ' badla' : lab[k] + ' ' + (k === 'deadline' ? mpShort_(cur.deadline) + ' → ' + mpShort_(v) : (cur[k] || '—') + ' → ' + v));
      });
      if (!ch.length) throw new Error('Kuch badla nahi.');
      if (w.person && ['Accepted', 'In Progress', 'Objection'].indexOf(st) >= 0) w.status = 'Assigned';
      w.note = mpAppend_(cur.note, stamp + 'Edit: ' + ch.join('; '));
      if (w.person && st !== 'Done' && st !== 'Dropped') out.push({ to: [w.person], title: '🍽️ Kaam ' + cur.id + ' aapko diya gaya', body: (w.task || cur.task).slice(0, 120) });
    } else if (action === 'task.note') {
      if (!(cur.myRole || admin)) throw new Error('Note sirf kaam ka owner, support ya Admin likh sakta hai.');
      if (mpTrim_(data.text).length < 2) throw new Error('Note likho.');
      w.note = mpAppend_(cur.note, mpStamp_(now, me.name) + mpTrim_(data.text));
    } else {
      var a = data.action, from = { accept:['Assigned'], start:['Accepted'], done:['Accepted', 'In Progress'], objection:['Assigned', 'Accepted'] }[a];
      if (cur.myRole !== 'Owner' && !admin) throw new Error('Status sirf kaam ka owner ya Admin badal sakta hai.');
      if (a === 'drop') {
        if (!admin) throw new Error('Drop sirf Admin kar sakta hai.');
        w.status = 'Dropped'; w.note = mpAppend_(cur.note, mpStamp_(now, me.name) + 'Dropped' + (mpTrim_(data.reason) ? ': ' + mpTrim_(data.reason) : ''));
      } else {
        if (!from) throw new Error('Galat action: ' + a);
        if (from.indexOf(st) < 0) throw new Error('Ye kaam abhi "' + st + '" hai — ye nahi ho sakta. Refresh karo.');
        if (a === 'accept') { w.status = 'Accepted'; if (!cur.acceptedOn) w.acceptedOn = mpDate_(today); }
        if (a === 'start') w.status = 'In Progress';
        if (a === 'done') {
          var pr = mpTrim_(data.proof);
          if (cur.proof && !pr) throw new Error('Proof zaroori hai (' + cur.proof + ') — link daalo ya photo lagao.');
          w.status = 'Done'; w.doneOn = mpDate_(today);
          if (pr) w.proofLink = mpAppend_(cur.proofLink, pr);
          if (mpTrim_(data.actual)) w.actual = mpTrim_(data.actual);
        }
        if (a === 'objection') {
          var why = mpTrim_(data.reason);
          if (why.length < 5) throw new Error('Objection ki wajah likho (kam se kam 5 akshar).');
          w.status = 'Objection'; w.objection = why; w.note = mpAppend_(cur.note, mpStamp_(now, me.name) + 'Objection: ' + why);
          var oto = mpObjTo_(book, cur.fn, me.name);
          if (oto.length) out.push({ to: oto, title: '✋ Objection ' + cur.id + ' — ' + me.name, body: why.slice(0, 140) });
        }
      }
    }
    w.updated = now;
    Object.keys(w).forEach(function (k) { mpSet_(sh, r, MPC[k], w[k]); });
    return mpTask_(sh.getRange(r, 1, 1, MP_NCOL).getValues()[0], today, me);
  }
  throw new Error('Unknown action: ' + action);
}
// ── Weekly Review: ginti Weekly_Review tab ke formula jaisi (Task_Master se). Notes: Weekly_Notes (har hafta alag) + is hafte ke liye Weekly_Review H–K ──
var MP_WN = ['Week Start', 'Person', 'Expected vs Actual', 'Review Notes', 'Agle hafte focus', 'Track', 'By', 'Updated'];
function mpWeekNotes_(book) {
  var sh = book.getSheetByName('Weekly_Notes');
  if (!sh) { sh = book.insertSheet('Weekly_Notes'); sh.getRange(1, 1, 1, MP_WN.length).setValues([MP_WN]); }
  var n = sh.getLastRow(), rows = n > 1 ? sh.getRange(2, 1, n - 1, MP_WN.length).getValues() : [];
  return { sh: sh, rows: rows, find: function (wk, p) { for (var i = 0; i < rows.length; i++) if (mpIso_(rows[i][0]) === wk && mpSame_(rows[i][1], p)) return i + 2; return 0; } };
}
function mpWeekly_(book, sh, me, action, data, now, last) {
  var admin = me.role === 'Admin', wk = mpMonday_(mpIso_(data.weekStart) || mpIso_(now)), we = mpPlus_(wk, 6), today = mpIso_(now);
  if (action === 'weekly.save') {
    if (!admin) throw new Error('Review note sirf Admin likh sakta hai.');
    var tr = mpTrim_(data.track), person = mpTrim_(data.person);
    if (tr !== 'On Track' && tr !== 'Off Track') throw new Error('Track: On Track ya Off Track.');
    if (!person) throw new Error('Kiska review?');
    var N = mpWeekNotes_(book), row = N.find(wk, person) || Math.max(N.sh.getLastRow(), 1) + 1;
    N.sh.getRange(row, 1, 1, MP_WN.length).setValues([[mpDate_(wk), person, mpTrim_(data.ea), mpTrim_(data.note), mpTrim_(data.focus), tr, me.name, now]]);
    var wr = book.getSheetByName('Weekly_Review');
    if (wr && mpIso_(wr.getRange(2, 2).getValues()[0][0]) === wk) {
      var names = wr.getRange(5, 1, 60, 1).getValues();
      for (var i = 0; i < names.length; i++) if (mpSame_(names[i][0], person)) {
        wr.getRange(5 + i, 8, 1, 4).setValues([[mpTrim_(data.ea), mpTrim_(data.note), mpTrim_(data.focus), tr]]);
        if (!mpTrim_(wr.getRange(4, 11).getValues()[0][0])) wr.getRange(4, 11).setValues([['Track (app)']]);
        break;
      }
    }
    return { ok: true };
  }
  if (!admin && me.role !== 'Manager') throw new Error('Weekly Review sirf Admin / Manager dekh sakte hain.');
  var ts = mpRows_(sh, last).filter(function (r) { return mpTrim_(r[0]) && mpTrim_(r[MPC.task - 1]); }).map(function (r) { return mpTask_(r, today, me); });
  if (!admin) ts = ts.filter(function (t) { return mpSame_(t.person, me.name) || me.myFunctions.some(function (f) { return mpSame_(f, t.fn); }); });
  var names = mpLists_(book).people.slice();
  ts.forEach(function (t) { if (t.person && !names.some(function (n) { return mpSame_(n, t.person); })) names.push(t.person); });
  var N2 = mpWeekNotes_(book), people = [], quiet = [];
  names.forEach(function (name) {
    var own = ts.filter(function (t) { return mpSame_(t.person, name); });
    var due = own.filter(function (t) { return t.deadline >= wk && t.deadline <= we; });
    var p = { name: name, due: due.length, doneOfDue: due.filter(function (t) { return t.status === 'Done'; }).length,
      doneAny: own.filter(function (t) { return t.doneOn >= wk && t.doneOn <= we; }).length,
      overdue: own.filter(function (t) { return MP_OPEN.indexOf(t.status) >= 0 && t.daysLeft != null && t.daysLeft < 0; }).length };
    p.completion = p.due ? Math.round(p.doneOfDue / p.due * 100) : null;
    var seen = {}, items = due.concat(own.filter(function (t) { return t.doneOn >= wk && t.doneOn <= we; })).filter(function (t) { return seen[t.id] ? false : (seen[t.id] = 1); });
    p.items = items.map(function (t) { return { id: t.id, task: t.task, status: t.status, expected: t.expected, actual: t.actual }; });
    var r = N2.find(wk, name), saved = r ? N2.rows[r - 2] : null;
    p.ea = saved ? mpTrim_(saved[2]) : ''; p.note = saved ? mpTrim_(saved[3]) : ''; p.focus = saved ? mpTrim_(saved[4]) : '';
    p.auto = !saved || !mpTrim_(saved[5]); p.track = p.auto ? (p.overdue ? 'Off Track' : 'On Track') : mpTrim_(saved[5]);
    if (p.due || p.doneAny || p.overdue || saved) people.push(p); else if (!mpSame_(name, 'TBD') && (admin || own.length)) quiet.push(name);
  });
  return { weekStart: wk, weekEnd: we, today: today, people: people, quiet: quiet, canEdit: admin };
}
// ── AI (Phase 4): Saathi wali keys hi — SARVAM_KEY (awaaz → text), GEMINI_KEY (samajh). Kuch likhta nahi, isliye lock nahi. ──
var MP_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function mpJson_(txt) {
  var m = String(txt || '').match(/\{[\s\S]*\}/), bad = 'AI se samajh nahi aaya — dobara bolo / likho.';
  if (!m) throw new Error(bad);
  try { return JSON.parse(m[0]); } catch (e) { throw new Error(bad); }
}
// Bola ya likha kaam → saaf task + sujhav. User dekh ke khud save karta hai.
function mpDraft_(book, data, env, today) {
  var said = mpTrim_(data.text), au = mpTrim_(data.audio);
  if (!said && au) {
    if (!/^https:\/\/res\.cloudinary\.com\//.test(au)) throw new Error('Ye awaaz ka link nahi chalega — app se dobara bolo.');
    said = mpTrim_(env.stt(au));
    if (!said) throw new Error('Awaaz sunai nahi di — phone paas rakh ke dobara bolo.');
  }
  if (!said) throw new Error('Bolo ya likho ki kya kaam hai.');
  var L = mpLists_(book), p = today.split('-'), wd = MP_DAYS[new Date(Date.UTC(+p[0], p[1] - 1, +p[2])).getUTCDay()];
  var sys = 'Tum office ke kaam likhne wale sahayak ho. User Hindi / Hinglish / English me batata hai ki kya kaam karna hai. ' +
    'Use ek saaf, chhoti (12 shabd tak) Roman Hinglish task line me likho — kaam se shuru karo, "mujhe", "karna hai" jaise bekaar shabd hatao, naam aur jagah waise hi rakho. ' +
    'Sirf JSON do: {"task":"","objective":"","expected":"","deadline":"","priority":"","fn":""}. ' +
    'objective = ye kaam kyun zaroori hai (1 line; pata na ho to ""). expected = kaam hone par kya result dikhega (1 line). ' +
    'deadline = YYYY-MM-DD. Aaj ' + today + ' (' + wd + ') hai; "aaj", "kal", "parso", "is hafte" (= Saturday), "agle somvar" jaisi baat ko date me badlo; deadline na boli ho to "". ' +
    'priority = High / Medium / Low ("urgent", "jaldi", "aaj hi" = High). fn = inme se ek: ' + L.functions.join(' | ') + ' (koi sahi na lage to "").';
  var o = mpJson_(env.llm([{ role: 'system', content: sys }, { role: 'user', content: said }]));
  var dl = mpIso_(o.deadline);
  return { transcript: said, task: mpTrim_(o.task) || said, objective: mpTrim_(o.objective), expected: mpTrim_(o.expected),
    deadline: dl && dl >= today ? dl : '', priority: ['High', 'Medium', 'Low'].indexOf(mpTrim_(o.priority)) >= 0 ? mpTrim_(o.priority) : 'Medium',
    fn: mpPick_(L.functions, o.fn) };
}
// AI audit: overload / underload / kaam kisko dena. AI ko asli naam nahi jaate — P1, P2 code (kaam ke text me bhi), jawab me wapas naam.
function mpAudit_(book, sh, me, env, now, last) {
  var admin = me.role === 'Admin', today = mpIso_(now), wk = mpMonday_(today), we = mpPlus_(wk, 6);
  if (!admin && me.role !== 'Manager') throw new Error('AI audit sirf Admin / Manager ke liye hai.');
  var ts = mpRows_(sh, last).filter(function (r) { return mpTrim_(r[0]) && mpTrim_(r[MPC.task - 1]); }).map(function (r) { return mpTask_(r, today, me); });
  if (!admin) ts = ts.filter(function (t) { return mpSame_(t.person, me.name) || me.myFunctions.some(function (f) { return mpSame_(f, t.fn); }); });
  var names = mpLists_(book).people.filter(function (n) { return !mpSame_(n, 'TBD'); });
  ts.forEach(function (t) { if (t.person && !mpSame_(t.person, 'TBD') && !names.some(function (n) { return mpSame_(n, t.person); })) names.push(t.person); });
  var code = function (n) { for (var i = 0; i < names.length; i++) if (mpSame_(names[i], n)) return 'P' + (i + 1); return mpSame_(n, 'TBD') ? 'TBD' : '?'; };
  var esc = function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  var first = {}; names.forEach(function (n) { var f = n.split(/\s+/)[0].toLowerCase(); first[f] = (first[f] || 0) + 1; });
  var full = names.map(function (n, i) { return [n, 'P' + (i + 1)]; }).sort(function (a, b) { return b[0].length - a[0].length; });
  var mask = function (s) {
    s = String(s || '');
    full.forEach(function (p) { s = s.replace(new RegExp('\\b' + esc(p[0]) + '\\b', 'gi'), p[1]); });
    names.forEach(function (n, i) { var f = n.split(/\s+/)[0]; if (f.length > 2) s = s.replace(new RegExp('\\b' + esc(f) + '\\b', 'gi'), first[f.toLowerCase()] > 1 ? 'P?' : 'P' + (i + 1)); });
    return s.replace(/akshardham/gi, 'Company');
  };
  var open = ts.filter(function (t) { return MP_OPEN.indexOf(t.status) >= 0; });
  var people = names.map(function (n, i) {
    var o = open.filter(function (t) { return mpSame_(t.person, n); });
    return { code: 'P' + (i + 1), name: n, open: o.length, overdue: o.filter(function (t) { return t.daysLeft != null && t.daysLeft < 0; }).length,
      doneWeek: ts.filter(function (t) { return mpSame_(t.person, n) && t.doneOn >= wk && t.doneOn <= we; }).length,
      fns: o.map(function (t) { return t.fn; }).filter(function (f, j, a) { return f && a.indexOf(f) === j; }) };
  });
  var lines = people.map(function (p) { return p.code + ': ' + p.open + ' open, ' + p.overdue + ' late, ' + p.doneWeek + ' done is hafte' + (p.fns.length ? '; Functions: ' + p.fns.join(', ') : ''); });
  var tl = open.slice(0, 150).map(function (t) { return t.id + ' | ' + code(t.person) + ' | ' + (t.fn || '-') + ' | ' + t.status + ' | ' + (t.deadline ? t.deadline + (t.daysLeft < 0 ? ' (' + (-t.daysLeft) + ' din late)' : '') : 'deadline nahi') + ' | ' + mask(t.task).slice(0, 90); });
  var sys = 'Tum ek team ke kaam ka audit karte ho. Logon ke naam code (P1, P2…) me hain — jawab me bhi wahi code likho, naam mat banao. ' +
    'Sirf JSON do: {"summary":"","suggestions":[{"type":"","person":"","taskId":"","to":"","why":""}]}. ' +
    'summary = 3-4 line Roman Hinglish: is hafte team kaisi rahi, kiske paas zyada / kam kaam, sabse badi dikkat. ' +
    'type: "overload" (10+ open ya kai kaam late; person bharo), "underload" (0-2 open; person bharo), "move" (kisi late ya bhare hue aadmi ka ek kaam kisi aise free aadmi ko jiske paas usi Function ke kaam hain; taskId aur to bharo). ' +
    'Har sujhav ke saath why = 1 chhoti line. Zyada se zyada 6 sujhav.';
  var o = mpJson_(env.llm([{ role: 'system', content: sys }, { role: 'user', content: 'Aaj ' + today + '.\nLog:\n' + lines.join('\n') + '\n\nOpen kaam (ID | kiska | Function | Status | Deadline | Kaam):\n' + tl.join('\n') }]));
  var who = function (c) { var m = /^P(\d+)$/.exec(mpTrim_(c)); return m && names[m[1] - 1] ? names[m[1] - 1] : ''; };
  var back = function (s) { return mpTrim_(s).replace(/\bP(\d+)\b/g, function (m, n) { return names[n - 1] || m; }); };
  var sug = (o.suggestions || []).map(function (s) {
    var type = mpTrim_(s.type), r = { type: type, taskId: '', task: '', from: '', to: '', person: '', why: back(s.why) };
    if (type === 'move') { var t = open.filter(function (x) { return x.id === mpTrim_(s.taskId); })[0], to = who(s.to);
      if (!t || !to || mpSame_(to, t.person)) return null; r.taskId = t.id; r.task = t.task; r.from = t.person; r.to = to; return r; }
    if (type === 'overload' || type === 'underload') { r.person = who(s.person); return r.person ? r : null; }
    return null;
  }).filter(Boolean).slice(0, 6);
  return { summary: back(o.summary), suggestions: sug, people: people.map(function (p) { return { code: p.code, name: p.name, open: p.open, overdue: p.overdue, doneWeek: p.doneWeek }; }) };
}
// ── /MY PLATE ──

// Asli request: sheet kholo, likhne wale kaam lock ke andar (do log ek saath likhein to dono save hon)
function mpHandle_(email, action, data) {
  var lock = null, out = [], book = null;
  try {
    try { book = SpreadsheetApp.openById(MP_SHEET_ID); }
    catch (e) { throw new Error('My Plate sheet nahi khuli — jis Google account se Plot CRM ki script chalti hai, use sheet me Editor banao.'); }
    MP_TZ = book.getSpreadsheetTimeZone() || '';
    if (MP_WRITES.indexOf(action) >= 0) { lock = LockService.getScriptLock(); lock.waitLock(20000); mpEnsureDaily_(); }
    var key = function (k) { var v = PropertiesService.getScriptProperties().getProperty(k); if (!v) throw new Error(k + ' script property set nahi hai — Admin se kaho.'); return v; };
    var res = mpCall_(email, action, data, { book: book, now: new Date(), out: out,
      llm: function (msgs) { return _openaiTools(key('GEMINI_KEY'), msgs, true).choices[0].message.content; },
      stt: function (url) { return _sarvamSTT(key('SARVAM_KEY'), url); } });
    if (lock) { SpreadsheetApp.flush(); lock.releaseLock(); lock = null; }
    mpSend_(book, out);   // lock ke bahar — notification dheema ho to bhi doosre na rukein
    return { ok: true, data: res };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally { if (lock) { SpreadsheetApp.flush(); lock.releaseLock(); } }
}

// Naam → Users tab ka email → us email ke phone (Plot CRM tokens). Fail ho to kaam nahi rukta.
function mpSend_(book, out) {
  if (!out || !out.length) return;
  try {
    var em = {}; mpUsers_(book).forEach(function (u) { em[u.name.toLowerCase()] = u.email; });
    var at = _fcmAccessToken();
    out.forEach(function (n) { n.to.forEach(function (name) {
      var e = em[mpTrim_(name).toLowerCase()]; if (!e) return;
      _tokensForEmail(at, e).forEach(function (tk) { _sendFcm(at, tk, n.title, n.body, { type: 'plate' }); });
    }); });
  } catch (e) { Logger.log('My Plate notification: ' + e.message); }
}
// Trigger: roz ~10 baje
function mpDaily() {
  var book = SpreadsheetApp.openById(MP_SHEET_ID); MP_TZ = book.getSpreadsheetTimeZone() || '';
  mpSend_(book, mpDaily_(book, new Date()));
}
function installMyPlateDaily() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'mpDaily') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('mpDaily').timeBased().everyDays(1).atHour(10).nearMinute(0).create();
  PropertiesService.getScriptProperties().setProperty('MP_DAILY', '1');
  Logger.log('✅ My Plate: roz ~10 baje notification chalu.');
}
// Pehli baar koi likhe tab apne aap trigger lag jaye (editor me kuch chalana na pade)
function mpEnsureDaily_() {
  try { if (!PropertiesService.getScriptProperties().getProperty('MP_DAILY')) installMyPlateDaily(); }
  catch (e) { Logger.log('My Plate trigger: ' + e.message); }
}
