// Call audit (coaching wala) — Code.gs "CALL AUDIT" block + index.html auditBox + calllog.html report.  Run: node tests/call-audit.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const cut = (src, s, e) => { const i = src.indexOf(s), j = src.indexOf(e, i); if (i < 0 || j < 0) throw new Error('marker missing: ' + s); return src.slice(i, j); };
const plain = x => JSON.parse(JSON.stringify(x));
const gs = read('Code.gs'), html = read('index.html'), log = read('calllog.html');

let sent = null, reply = {};
const c = { console, Date, Math, JSON, String, Number, Array, Error, isNaN, encodeURIComponent,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'K' }) }, Utilities: { base64Encode: () => 'B64' },
  UrlFetchApp: { fetch: (u, o) => { sent = JSON.parse(o.payload); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) }; } } };
vm.createContext(c); vm.runInContext(cut(gs, '// ── CALL AUDIT ──', '// ── /CALL AUDIT ──'), c);

const parts = n => ({ intro: n, rapport: n, questions: n, requirement: n, pitch: n, objection: n, tone: n, nextstep: n });
const raw = (p, x) => Object.assign({ heard: true, parts: p, good: 'Budget poocha', fixes: [{ said: '15 din baad', say: 'Ji, 29 tareekh 11 baje?' }, { said: '', say: 'Ghar me kaun dekhega?' }], next: ['Namaste ji, visit pakki?'], match: '', note: 'Theek call' }, x);

const tests = []; const test = (n, f) => tests.push([n, f]);

test('weights: telecaller parts add to 100', () => {
  A.equal(c.AUDIT_PARTS.filter(p => p.k !== 'rapport').reduce((s, p) => s + p.w, 0), 100);
});
test('score is worked out by us (weighted), always /100; all 10 = 100, all 5 = 50 with or without rapport', () => {
  A.equal(c._auditFinal(raw(parts(10)), false).score, '100/100');
  A.equal(c._auditFinal(raw(parts(5)), false).score, '50/100');
  A.equal(c._auditFinal(raw(parts(5)), true).score, '50/100');
  A.equal(c._auditFinal(raw(Object.assign(parts(10), { nextstep: 0 })), true).score, '80/100');
});
test('customer ne aitraaz kiya hi nahi (-1) → us hisse ka number nahi katta', () => {
  const r = c._auditFinal(raw(Object.assign(parts(10), { objection: -1 })), true);
  A.equal(r.score, '100/100'); A.equal(r.objection, null); A.match(r.checks, /jhijhak–/);
});
test('rapport dropped for office telecaller; kept for field agent; junk numbers clamped', () => {
  A.ok(!plain(c._auditFinal(raw(parts(7)), true).parts).some(p => p.k === 'rapport'));
  A.ok(plain(c._auditFinal(raw(parts(7)), false).parts).some(p => p.k === 'rapport'));
  A.equal(c._auditFinal(raw(parts(99)), true).score, '100/100');
  A.equal(c._auditFinal(raw(Object.assign(parts(10), { nextstep: -1 })), true).score, '80/100', '-1 sirf objection me chalta hai');
});
test('awaaz saaf nahi → score NA (average me nahi ginta), koi banawati kami nahi', () => {
  const r = plain(c._auditFinal(raw(parts(0), { heard: false, note: 'Awaaz nahi' }), true));
  A.equal(r.score, 'NA'); A.deepEqual(r.fixes, []); A.deepEqual(r.parts, []); A.equal(r.note, 'Awaaz nahi');
});
test('purana app / Call Log sheet: booleans + ek line wali issues bhi milti hain', () => {
  const r = c._auditFinal(raw(Object.assign(parts(8), { tone: 3 })), true);
  A.equal(r.intro, true); A.equal(r.tone, false);
  A.match(r.checks, /intro✓/); A.match(r.checks, /tone✗/); A.ok(!/\s✓|\s✗/.test(r.checks));
  A.match(r.issues, /15 din baad/); A.match(r.issues, /Aise bolo: "Ji, 29 tareekh 11 baje\?"/);
});
test('prompt: follow-up + dates + colony facts jaate hain; schema me total score nahi maangte', () => {
  reply = raw(parts(6));
  const r = c._runAudit([1], 'audio/mp3', true, { date: '2026-12-14', purpose: 'Vinayak residency call', response: '15 din baad visit', next: '2027-01-02' });
  const p = sent.contents[0].parts[0].text;
  A.match(p, /15 din baad visit/); A.match(p, /2027-01-02/); A.match(p, /15 din baad = 2026-12-29/);
  A.match(p, /Vinayak Residency.*Jhalawar/); A.match(p, /Tejas Vihar.*Sarola/);
  A.ok(!/rapport:/.test(p)); A.ok(!sent.generationConfig.responseSchema.properties.score); A.ok(!sent.generationConfig.responseSchema.properties.parts.properties.rapport);
  A.equal(r.score, '60/100');
});
test('no follow-up details → match check off, no crash', () => {
  reply = raw(parts(6), { match: 'kuch bhi' });
  const r = c._runAudit([1], 'audio/mp3', false, null);
  A.match(sent.contents[0].parts[0].text, /rapport:/); A.equal(r.match, '');
});
test('Cloudinary recording (.mp4 video) → .mp3 maango, taaki Gemini ko asli MP3 mile (pehle MP4 ko "mp3" bol ke bhejte the)', () => {
  const v = 'https://res.cloudinary.com/x/video/upload/v17/abc';
  A.equal(c._auditUrl(v + '.mp4'), v + '.mp3'); A.equal(c._auditUrl(v + '.m4a'), v + '.mp3');
  A.equal(c._auditUrl(v), v + '.mp3'); A.equal(c._auditUrl(v + '.mp3'), v + '.mp3');
  A.equal(c._auditUrl('https://drive.google.com/x.m4a'), 'https://drive.google.com/x.m4a');
});
test('auditFromUrl: mp3 wala link khulta hai aur Gemini ko audio/mp3 jaata hai', () => {
  const got = [], f = Object.assign({}, c, { _noRapport: () => true, UrlFetchApp: { fetch: (u, o) => {
    if (!o || !o.payload) { got.push(u); return { getResponseCode: () => 200, getBlob: () => ({ getBytes: () => [1], getContentType: () => 'audio/mpeg' }) }; }
    sent = JSON.parse(o.payload); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(raw(parts(6))) }] } }] }) }; } } });
  vm.createContext(f); vm.runInContext(cut(gs, '// ── CALL AUDIT ──', '// ── /CALL AUDIT ──') + cut(gs, 'function auditFromUrl(', 'function _auditCols('), f);
  f.auditFromUrl('https://res.cloudinary.com/x/video/upload/v1/r.mp4', 'Kamana', null);
  A.deepEqual(got, ['https://res.cloudinary.com/x/video/upload/v1/r.mp3']);
  A.equal(sent.contents[0].parts[1].inlineData.mimeType, 'audio/mp3');
});
test('Brain doc: "✎" wali lines, BOM aur khaali dhaancha (":" / "→" pe khatam) hat jaate hain; asli baat bachti hai', () => {
  const t = c._auditBrainText('\uFEFFCall Audit Brain\r\n✎ Ye sirf aapke liye\r\n* "Mehnga hai" →\r\n* "Mehnga hai" → EMI samjhao\r\n* Kul number (100 mein se):\r\n* Kul number (100 mein se): 45\r\n\r\n');
  A.equal(t, 'Call Audit Brain\n* "Mehnga hai" → EMI samjhao\n* Kul number (100 mein se): 45');
});
test('Brain doc har audit ke prompt me jaata hai (Drive export, script ke apne token se); na mile to audit bina brain ke chalta hai', () => {
  const urls = [], mk = brain => Object.assign({}, c, { ScriptApp: { getOAuthToken: () => 'T' }, UrlFetchApp: { fetch: (u, o) => {
    if (!o.payload) { urls.push([u, o.headers.Authorization]); return { getResponseCode: () => brain ? 200 : 404, getContentText: () => brain || 'x' }; }
    sent = JSON.parse(o.payload); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(raw(parts(6))) }] } }] }) }; } } });
  let f = mk('✎ note\nMehnga hai → EMI samjhao'); vm.createContext(f); vm.runInContext(cut(gs, '// ── CALL AUDIT ──', '// ── /CALL AUDIT ──'), f);
  f._runAudit([1], 'audio/mp3', true, null);
  A.match(urls[0][0], new RegExp('drive/v3/files/' + f.AUDIT_BRAIN_DOC + '/export\\?mimeType=text/plain')); A.equal(urls[0][1], 'Bearer T');
  const p = sent.contents[0].parts[0].text; A.match(p, /BRAIN/); A.match(p, /EMI samjhao/); A.ok(!p.includes('✎ note'));
  f = mk(''); vm.createContext(f); vm.runInContext(cut(gs, '// ── CALL AUDIT ──', '// ── /CALL AUDIT ──'), f);
  A.equal(f._runAudit([1], 'audio/mp3', true, null).score, '60/100'); A.ok(!sent.contents[0].parts[0].text.includes('BRAIN'));
});
test('AI pehle call ki asli lines (transcript) likhta hai, phir number; transcript audit me bachta hai', () => {
  reply = raw(parts(6), { transcript: 'Team: Namaste ji\nCustomer: Haan boliye' });
  const r = c._runAudit([1], 'audio/mp3', true, null), sch = sent.generationConfig.responseSchema;
  A.ok(sch.required.includes('transcript')); A.deepEqual(plain(sch.propertyOrdering).slice(0, 3), ['heard', 'transcript', 'parts']);
  A.match(sent.contents[0].parts[0].text, /PEHLE transcript/);
  A.equal(r.transcript, 'Team: Namaste ji\nCustomer: Haan boliye');
});
test('doPost: audit runs after login check but before the 10-sec lock', () => {
  const src = cut(gs, 'function doPost(e)', '\nfunction saveLog');
  const i = src.indexOf("body.type === 'audit'"); A.ok(i > src.indexOf('AUTH: login') && i < src.indexOf('getScriptLock'));
});

const h = { esc: s => String(s == null ? '' : s).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x])) };
vm.createContext(h); vm.runInContext(cut(html, 'function auditBox(', '// Recorded audio Blob'), h);
test('auditBox: new audit shows parts, achha, sudhaar with aise bolo, agli call; text is escaped', () => {
  const a = c._auditFinal(raw(parts(7), { match: 'Next 02 Jan par baat 29 Dec ki', good: '<b>x</b>' }), true);
  const o = h.auditBox(plain(a));
  ['70/100', '15 din baad', 'Aise bolo', '29 tareekh', 'Agli call', 'Namaste ji', '02 Jan'].forEach(s => A.ok(o.includes(s), s));
  A.ok(!o.includes('<b>x</b>'));
});
test('auditBox: old audit still shows as before; NA shows a plain message', () => {
  const o = h.auditBox({ score: '5/5', checks: 'intro✓', note: 'ok', issues: 'koi nahi' }); A.ok(o.includes('5/5') && o.includes('koi nahi'));
  A.match(h.auditBox({ score: 'NA', note: 'Awaaz nahi', parts: [] }), /Awaaz nahi/); A.ok(!h.auditBox({ score: 'NA', note: 'x' }).includes('NA'));
});
test('purane audit (galat format se sune gaye) pe "Dobara audit karo"; naye (fx) pe nahi', () => {
  vm.runInContext(cut(html, 'function auditBtn(', '// Recorded audio Blob'), h);
  A.match(h.auditBtn('u', { v: 2, score: '60/100' }, 'L1', null), /Dobara audit karo/);
  A.equal(h.auditBtn('u', { v: 2, fx: 1, score: '60/100' }, 'L1', null), '');
  A.match(h.auditBtn('u', null, 'L1', null), />🎧 Audit</);
  A.match(cut(html, 'async function auditRec(', '// ── AI se lead fill'), /fx:1/);
});
test('auditBox: "AI ne call me kya suna" khulne wala hissa, escaped; auditRec transcript save karta hai', () => {
  const o = h.auditBox(plain(Object.assign(c._auditFinal(raw(parts(7)), true), { tr: 'Team: <i>hi</i>\nCustomer: haan' })));
  A.match(o, /<details/); A.match(o, /AI ne call me kya suna/); A.ok(o.includes('&lt;i&gt;hi')); A.ok(!o.includes('<i>hi'));
  A.ok(!h.auditBox(plain(c._auditFinal(raw(parts(7)), true))).includes('<details'));
  A.match(cut(html, 'async function auditRec(', '// ── AI se lead fill'), /tr:r\.transcript/);
});
test('index auditRec: POST, sends follow-up details, no details in the URL', () => {
  const s = cut(html, 'async function auditRec(', '// ── AI se lead fill');
  A.match(s, /type:'audit'/); A.match(s, /response:/); A.ok(!s.includes('encodeURIComponent'));
});

test('Call Log report: % se average; naye /100 audit aa gaye to purane haan/na wale nahi ginte; NA skip', () => {
  const L = { Object, String, parseInt, myLogs: () => L.logs, allUsers: () => [{ id: 'k', name: 'Kamana' }] };
  vm.createContext(L); vm.runInContext(cut(log, '// ── AUDIT PCT ──', 'function showAuditReport('), L);
  L.logs = [{ uid: 'k', audScore: '4/5', audChecks: 'intro✗' }]; A.equal(Math.round(L.auditAgg()[0].avg), 80);
  L.logs = [{ uid: 'k', audScore: '5/5' }, { uid: 'k', audScore: '60/100', audChecks: 'next✗ jhijhak–' }, { uid: 'k', audScore: 'NA' }];
  const r = L.auditAgg()[0]; A.equal(r.n, 1); A.equal(r.avg, 60); A.equal(r.worst, 'Visit / next step');
  A.ok(!log.includes("+'/6")); A.ok(!log.includes('}/6'));
});

let bad = 0;
for (const [n, f] of tests) { try { f(); console.log('✓ ' + n); } catch (e) { bad++; console.log('✗ ' + n, '\n  ' + e.message.split('\n')[0]); } }
console.log(bad ? bad + ' failed' : 'all ' + tests.length + ' passed'); process.exit(bad ? 1 : 0);
