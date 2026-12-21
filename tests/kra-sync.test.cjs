// KRA Sheet → Firestore tasks sync tests — Code.gs ke "// ── KRA SYNC ──" block ko vm me chalate hain.  Run: node tests/kra-sync.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const gs = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
const a = gs.indexOf('// ── KRA SYNC ──'), b = gs.indexOf('// ── /KRA SYNC ──');
if (a < 0 || b < 0) throw new Error('KRA SYNC block markers not found in Code.gs');
const c = { console, Date, Math, JSON, String };
vm.createContext(c); vm.runInContext(gs.slice(a, b), c);
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const tests = []; const test = (n, f) => tests.push([n, f]);

test('KRA_NAMES matches index.html EXECS (warna sheet ke naam app me match nahi honge)', () => {
  const m = html.match(/const EXECS = (\[[^\]]*\])/); A.ok(m, 'EXECS not found');
  A.deepEqual(JSON.parse(JSON.stringify(c.KRA_NAMES)), JSON.parse(m[1].replace(/'/g, '"')));
});
test('kraDocId_: stable, case-insensitive, differs by owner/title, Firestore-safe', () => {
  const id = c.kraDocId_('Rupesh Ji', '20 calls');
  A.equal(id, c.kraDocId_('rupesh ji', '20 Calls ')); A.notEqual(id, c.kraDocId_('Ankush Mehra', '20 calls'));
  A.notEqual(id, c.kraDocId_('Rupesh Ji', '21 calls')); A.match(id, /^kra_[a-z0-9]+$/);
  A.match(c.kraDocId_('Rupesh Ji', 'रोज़ 20 कॉल'), /^kra_[a-z0-9]+$/);
});
test('kraPlan_: valid rows → docs; per-row notes; bad rows flagged; inactive skipped', () => {
  const rows = [
    ['Rupesh', 'daily', '20 calls', '', ''],
    ['Ankush Mehra', 'Hafta', 'Site photo', 'yes', '2026-12-19'],
    ['Xyz', 'daily', 'a', '', ''],
    ['Kamana ji', 'yearly', 'b', '', ''],
    ['Kamana ji', 'monthly', '', '', ''],
    ['Luv', 'daily', 'Paused kaam', 'no', ''],
    ['rupesh ji', 'daily', '20 calls', '', ''],
    ['', '', '', '', '']];
  const p = c.kraPlan_(rows, c.KRA_NAMES, []);
  A.deepEqual(JSON.parse(JSON.stringify(p.docs.map(d => [d.owner, d.ownerKey, d.freq, d.title, d.start]))), [
    ['Rupesh Ji', 'rupesh ji', 'daily', '20 calls', ''],
    ['Ankush Mehra', 'ankush mehra', 'weekly', 'Site photo', '2026-12-19']]);
  A.equal(p.docs[0].id, c.kraDocId_('Rupesh Ji', '20 calls'));
  A.equal(p.notes.length, rows.length);
  A.equal(p.notes[0], '✓ Sync'); A.match(p.notes[2], /Naam/); A.match(p.notes[3], /Frequency/);
  A.match(p.notes[4], /Kaam/); A.match(p.notes[5], /Band/); A.match(p.notes[6], /Duplicate/); A.equal(p.notes[7], '');
});
test('kraPlan_: existing sheet tasks missing from sheet (or set inactive) get cancelled', () => {
  const keep = c.kraDocId_('Rupesh Ji', '20 calls'), paused = c.kraDocId_('Luv', 'X');
  const p = c.kraPlan_([['Rupesh Ji', 'daily', '20 calls', '', ''], ['Luv', 'daily', 'X', 'no', '']], c.KRA_NAMES, [keep, paused, 'kra_old']);
  A.deepEqual(JSON.parse(JSON.stringify(p.cancel)).sort(), ['kra_old', paused].sort());
});

test('kraPlan_: new docs (not yet in Firestore) are flagged isNew so sync stamps "since"', () => {
  const old = c.kraDocId_('Rupesh Ji', '20 calls');
  const p = c.kraPlan_([['Rupesh Ji', 'daily', '20 calls', '', ''], ['Luv', 'daily', 'Naya', '', '']], c.KRA_NAMES, [old]);
  A.deepEqual(p.docs.map(d => d.isNew), [false, true]);
});

/* ── Kaam ka folder system (Drive) ── */
const w0 = gs.indexOf('// ── WORK FOLDERS ──'), w1 = gs.indexOf('// ── /WORK FOLDERS ──');
if (w0 < 0 || w1 < 0) throw new Error('WORK FOLDERS block markers not found in Code.gs');
vm.runInContext(gs.slice(w0, w1), c);
test('workPath_: Naam / YYYY-MM Mahina / date — sabke liye ek jaisa', () => {
  A.deepEqual(JSON.parse(JSON.stringify(c.workPath_('Rupesh Ji', '2026-12-10'))), ['Rupesh Ji', '2026-12 Dec', '2026-12-10']);
  A.deepEqual(JSON.parse(JSON.stringify(c.workPath_('Luv', '2027-01-05'))), ['Luv', '2027-01 Jan', '2027-01-05']);
});
test('workCheck_: known name, real date, proof file only from Cloudinary', () => {
  A.equal(c.workCheck_({ name: 'Rupesh Ji', date: '2026-12-10', title: 'x' }), '');
  A.match(c.workCheck_({ name: 'Koi Aur', date: '2026-12-10', title: 'x' }), /naam/i);
  A.match(c.workCheck_({ name: 'Luv', date: '10-12-2026', title: 'x' }), /date/i);
  A.match(c.workCheck_({ name: 'Luv', date: '2026-12-10', title: '' }), /kaam/i);
  A.match(c.workCheck_({ name: 'Luv', date: '2026-12-10', title: 'x', url: 'https://evil.example/a.jpg' }), /file/i);
  A.equal(c.workCheck_({ name: 'Luv', date: '2026-12-10', title: 'x', url: 'https://res.cloudinary.com/demo/image/upload/a.jpg' }), '');
});
test('workRow_: index sheet row order matches WORK_COLS', () => {
  const r = c.workRow_({ name: 'Luv', date: '2026-12-10', type: 'routine', title: 'Calls', proof: '22 call' }, 'F', 'D', 'NOW');
  A.equal(r.length, c.WORK_COLS.length);
  A.deepEqual(JSON.parse(JSON.stringify(r)), ['2026-12-10', 'Luv', 'routine', 'Calls', '22 call', 'F', 'D', 'NOW']);
});

/* ── Har ghante ka sync: sheet na badle to Firestore ko haath nahi (21 Dec: "429 Quota exceeded") ── */
function syncEnv() {
  const e = { sheet: [['Naam', 'Frequency', 'Kaam', 'Active', 'Shuru', 'Sync status'], ['Luv', 'daily', 'Calls', 'yes', '', '']], calls: [], props: {}, fail: false };
  const sh = { getDataRange: () => ({ getValues: () => e.sheet }), getRange: () => ({ setValues() {} }) };
  Object.assign(c, { FB_PROJECT: 'p', _fcmAccessToken: () => 't', getOrCreateSheet: () => sh, Logger: { log() {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sh }) }, Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
    Utilities: { formatDate: () => '2026-12-21', DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (_, x) => x, base64EncodeWebSafe: x => require('crypto').createHash('sha256').update(x).digest('base64url') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => e.props[k] || null, setProperty: (k, v) => { e.props[k] = v; } }) },
    ScriptApp: { getProjectTriggers: () => [{ getHandlerFunction: () => 'syncKraTasks' }] },
    UrlFetchApp: { fetch: (url, o) => { e.calls.push([url.split(':').pop(), JSON.parse(o.payload)]); return { getResponseCode: () => e.fail ? 429 : 200, getContentText: () => e.fail ? 'Quota exceeded' : '[]' }; } } });
  return e;
}
vm.runInContext(gs.slice(gs.indexOf('function _kraSheet_('), gs.indexOf('var BACKUP_COLLECTIONS')), c);
test('har ghante ka sync: sheet same = 0 Firestore call; sheet badli = sync', () => {
  const e = syncEnv(); c.syncKraTasks({ triggerUid: '1' }); const n = e.calls.length; A.ok(n > 0);
  c.syncKraTasks({ triggerUid: '1' }); A.equal(e.calls.length, n);
  e.sheet[1][2] = 'Naya naam'; c.syncKraTasks({ triggerUid: '1' }); A.ok(e.calls.length > n);
});
test('app ka sync button hamesha chalta hai, sheet same ho tab bhi', () => {
  const e = syncEnv(); c.syncKraTasks({}); const n = e.calls.length;
  A.equal(c.kraSyncFromApp_('trainer.akshardham@gmail.com').synced, 1); A.ok(e.calls.length > n);
});
test('sync fail (429) ho to agle ghante dobara koshish hoti hai', () => {
  const e = syncEnv(); e.fail = true; A.throws(() => c.syncKraTasks({}), /Quota/); e.fail = false; const n = e.calls.length;
  c.syncKraTasks({}); A.ok(e.calls.length > n);
});
test('sync sirf chalu (open) kaam padhta hai, band wale nahi', () => {
  const e = syncEnv(); c.syncKraTasks({}); const q = JSON.stringify(e.calls[0]);
  A.match(q, /"status"/); A.match(q, /"open"/); A.match(q, /"src"/);
});
(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('✓', n); } catch (e) { fail++; console.log('✗', n, '\n ', e.message); } }
  console.log(fail ? `${fail} failed` : `all ${tests.length} passed`); process.exit(fail ? 1 : 0);
})();
