// My Plate — Code.gs "MY PLATE" block (fake Google Sheet) + index.html "MY PLATE" UI helpers.  Run: node tests/my-plate.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const cut = (src, s, e) => { const i = src.indexOf(s), j = src.indexOf(e, i); if (i < 0 || j < 0) throw new Error('marker missing: ' + s); return src.slice(i, j); };
const plain = x => JSON.parse(JSON.stringify(x));
const gs = read('Code.gs'), html = read('index.html');

// ── fake sheet: grid[row][col], 1-based; har write record hota hai ──
function fakeSheet(rows) {
  const g = {}, writes = [];
  rows.forEach((r, i) => { g[i + 1] = {}; r.forEach((v, j) => { g[i + 1][j + 1] = v; }); });
  const get = (r, c) => (g[r] && g[r][c] !== undefined ? g[r][c] : '');
  return { g, writes, getLastRow: () => Math.max(...Object.keys(g).map(Number)),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => get(r + i, c + j))),
      setValue: v => { A.ok(nr === 1 && nc === 1); (g[r] = g[r] || {})[c] = v; writes.push([r, c]); },
      setValues: vs => vs.forEach((row, i) => row.forEach((v, j) => { (g[r + i] = g[r + i] || {})[c + j] = v; writes.push([r + i, c + j]); })) }) };
}
const D = (y, m, d) => new Date(y, m - 1, d);
const F = '=FORMULA';
// Task_Master row: A..AD (30). C, W, X, Y, AB = formula
function tm(id, o = {}) {
  const r = Array(30).fill(''); r[0] = id;
  [3, 23, 24, 25, 28].forEach(c => { r[c - 1] = F; });
  const at = { meetingId: 2, source: 4, by: 5, person: 6, support: 7, task: 8, objective: 9, deadline: 10, priority: 11, proof: 12, report: 13, monitor: 14, status: 15, objection: 16, proofLink: 17, note: 18, acceptedOn: 20, doneOn: 21, fn: 26, rock: 27, expected: 29, actual: 30 };
  Object.keys(o).forEach(k => { r[at[k] - 1] = o[k]; }); return r;
}
function book() {
  const header = tm('Task ID');
  const T = tm('T-0001', { person: 'Luv ji', support: 'Bhavesh ji', task: 'Plate sheet', deadline: D(2026, 12, 20), priority: 'High', status: 'Assigned', monitor: 'Krishan ji', fn: 'IT / Tech' });
  const rows = [header, T,
    tm('T-0002', { person: 'Rupesh ji', support: 'Sunil Pankaj ji, Ankush ji', task: 'Registry', deadline: '14-Dec-2026', status: 'Accepted', proof: 'Photo', fn: 'Legal / Land' }),
    tm('T-0003', { person: 'Bhavesh ji', task: 'Proof list', deadline: D(2026, 12, 17), status: 'In Progress', fn: 'Process / HR' }),
    tm('T-0004', { person: 'TBD', task: 'Referral system', deadline: '', status: 'Assigned', fn: 'Sales' }),
    tm('T-0005', { person: 'Raghavendra ji', task: 'Sales plan', deadline: D(2026, 12, 24), status: 'Done', doneOn: D(2026, 12, 15), fn: 'Sales', proofLink: 'old' }),
    tm('T-0006', { person: 'Sunil ji', task: 'Field report', deadline: D(2026, 12, 19), status: 'Assigned', fn: 'Field / Site' }),
    tm('T-0007'), tm('T-0008')];
  const lists = [['People', '', '', '', '', '', '', '', '', '', 'Function', 'Default Monitor'],
    ['Krishan ji', '', '', '', '', '', '', '', '', '', 'Sales', 'Raghavendra ji'],
    ['Luv ji', '', '', '', '', '', '', '', '', '', 'IT / Tech', 'Krishan ji'],
    ['Bhavesh ji', '', '', '', '', '', '', '', '', '', 'Process / HR', ''],
    ['Rupesh ji', '', '', '', '', '', '', '', '', '', 'Strategy', 'Self'],
    ['Raghavendra ji', '', '', '', '', '', '', '', '', '', 'Legal / Land', 'Krishan ji'],
    ['Sunil Pankaj ji', '', '', '', '', '', '', '', '', '', 'Field / Site', 'Sunil Meghwal ji'], ['Ankush ji'], ['TBD']];
  const users = [['Login', 'Name', 'Role', 'Accountable To', 'Functions'],
    ['boss@x.com', 'Krishan ji', 'Admin', '', ''], ['luv@x.com', 'Luv ji', 'admin', 'Krishan ji', ''],
    ['bh@x.com', 'Bhavesh ji', 'Manager', 'Krishan ji', 'Process / HR'], ['rg@x.com', 'Raghavendra ji', 'Manager', 'Krishan ji', 'Sales'],
    ['ru@x.com', 'Rupesh ji', 'Member', '', ''], ['sp@x.com', 'Sunil Pankaj ji', 'Member', '', '']];
  const rocks = [['Rock ID', 'Rock'], ['R1', 'Tejas Vihar sale'], ['R2', 'Smart Buyer']];
  const wr = [['WEEKLY REVIEW'], ['Hafte ki shuruaat (Monday):', D(2026, 12, 14), '', D(2026, 12, 20)], [], ['Person', 'Is hafte due'],
    ['Krishan ji', 0], ['Luv ji', 1], ['Bhavesh ji', 1], ['Rupesh ji', 1]];
  const sh = { Task_Master: fakeSheet(rows), Lists: fakeSheet(lists), Users: fakeSheet(users), Rocks: fakeSheet(rocks), Weekly_Review: fakeSheet(wr) };
  return { sh, book: { getSheetByName: n => sh[n] || null, insertSheet: n => (sh[n] = fakeSheet([[]])) } };
}
const c = { console, Date, Math, JSON, String, Number, Array, Object, Error, isNaN };
vm.createContext(c); vm.runInContext(cut(gs, '// ── MY PLATE ──', '// ── /MY PLATE ──'), c);
const NOW = D(2026, 12, 18); NOW.setHours(16, 5);
const call = (b, email, action, data, out) => plain(c.mpCall_(email, action, data || {}, { book: b.book, now: NOW, out }));
const sent = (b, email, action, data) => { const out = []; call(b, email, action, data, out); return plain(out); };
const wrote = b => [...new Set(b.sh.Task_Master.writes.map(w => w[1]))].sort((x, y) => x - y);
const err = (fn, re) => A.throws(fn, e => re.test(e.message));
const formulasIntact = b => Object.keys(b.sh.Task_Master.g).forEach(r => { if (+r > 1) [3, 23, 24, 25, 28].forEach(col => A.equal(b.sh.Task_Master.g[r][col], F, 'formula col ' + col + ' row ' + r)); });

const tests = []; const test = (n, f) => tests.push([n, f]);

test('me: login → Users row (case-insensitive); unknown login blocked', () => {
  const b = book(), m = call(b, 'LUV@x.com', 'me');
  A.equal(m.name, 'Luv ji'); A.equal(m.role, 'Admin'); A.equal(m.accountableTo, 'Krishan ji');
  A.ok(m.people.includes('Sunil Pankaj ji') && m.people.includes('TBD')); A.ok(m.functions.includes('IT / Tech'));
  A.deepEqual(m.rocks, ['Tejas Vihar sale', 'Smart Buyer']); A.equal(m.monitors['Sales'], 'Raghavendra ji');
  A.deepEqual(call(b, 'bh@x.com', 'me').myFunctions, ['Process / HR']);
  err(() => call(b, 'stranger@x.com', 'me'), /Admin se apna naam jodwao/);
});
test('list mine: owner + support (full name only, "Sunil ji" ≠ "Sunil Pankaj ji"), deadline order, blank last', () => {
  const b = book();
  const sp = call(b, 'sp@x.com', 'plate.list', { scope: 'mine' }).tasks;
  A.deepEqual(sp.map(t => [t.id, t.myRole]), [['T-0002', 'Support']]);
  const ru = call(b, 'ru@x.com', 'plate.list', { scope: 'mine' }).tasks[0];
  A.equal(ru.deadline, '2026-12-14'); A.equal(ru.daysLeft, -4); A.equal(ru.myRole, 'Owner');
  const all = call(b, 'boss@x.com', 'plate.list', { scope: 'all' }).tasks.map(t => t.id);
  A.deepEqual(all, ['T-0002', 'T-0003', 'T-0006', 'T-0001', 'T-0005', 'T-0004']);
  A.equal(all[all.length - 1], 'T-0004', 'no deadline sorts last'); A.equal(all[0], 'T-0002');
  A.ok(!all.includes('T-0007'), 'empty rows skipped');
});
test('scope: admin all (TBD bhi), manager sirf apne Function + apne, member sirf mine', () => {
  const b = book();
  A.equal(call(b, 'boss@x.com', 'plate.list', { scope: 'all' }).tasks.length, 6);
  A.deepEqual(call(b, 'rg@x.com', 'plate.list', { scope: 'all' }).tasks.map(t => t.id).sort(), ['T-0004', 'T-0005']);
  A.deepEqual(call(b, 'bh@x.com', 'plate.list', { scope: 'all' }).tasks.map(t => t.id).sort(), ['T-0001', 'T-0003']);
  err(() => call(b, 'ru@x.com', 'plate.list', { scope: 'all' }), /Admin/);
  A.deepEqual(call(b, 'boss@x.com', 'plate.list', { scope: 'person', person: 'Rupesh ji' }).tasks.map(t => t.id), ['T-0002']);
});
test('task.add: first empty row, only allowed columns, Assigned (direct) + monitor from Function', () => {
  const b = book(), r = call(b, 'ru@x.com', 'task.add', { person: 'luv ji', task: '  Brochure print  ', deadline: '2026-12-22', fn: 'Sales', priority: 'High', rock: 'Smart Buyer', expected: '100 copy' });
  A.equal(r.taskId, 'T-0007'); const g = b.sh.Task_Master.g[8];
  A.equal(g[6], 'Luv ji', 'canonical name'); A.equal(g[8], 'Brochure print'); A.equal(g[5], 'Rupesh ji'); A.equal(g[4], 'Assigned (direct)');
  A.equal(g[15], 'Assigned'); A.equal(g[14], 'Raghavendra ji'); A.equal(g[11], 'High'); A.equal(g[26], 'Sales'); A.equal(g[27], 'Smart Buyer'); A.equal(g[29], '100 copy');
  A.equal(g[10].getDate(), 22); A.equal(g[20], ''); A.ok(g[22] instanceof c.Date || typeof g[22].getTime === 'function', 'V set');
  A.ok(b.sh.Task_Master.writes.every(([row, col]) => row === 8 && ![1, 3, 23, 24, 25, 28].includes(col)), 'never A or formula cols');
  formulasIntact(b);
});
test('task.add: Self → Accepted + Accepted On; no monitor in Lists → Krishan ji; "Self" monitor kept', () => {
  const b = book(); call(b, 'ru@x.com', 'task.add', { task: 'Apna kaam', deadline: '2026-12-19', fn: 'Process / HR' });
  const g = b.sh.Task_Master.g[8]; A.equal(g[6], 'Rupesh ji'); A.equal(g[4], 'Self'); A.equal(g[15], 'Accepted'); A.equal(g[20].getDate(), 18); A.equal(g[14], 'Krishan ji'); A.equal(g[11], 'Medium');
  call(b, 'ru@x.com', 'task.add', { task: 'Vision', deadline: '2026-12-30', fn: 'Strategy' }); A.equal(b.sh.Task_Master.g[9][14], 'Self');
});
test('task.add: required fields / unknown name / sheet full → error, nothing written', () => {
  const b = book();
  err(() => call(b, 'ru@x.com', 'task.add', { task: '', deadline: '2026-12-19', fn: 'Sales' }), /Kaam/);
  err(() => call(b, 'ru@x.com', 'task.add', { task: 'x', fn: 'Sales' }), /Deadline/);
  err(() => call(b, 'ru@x.com', 'task.add', { task: 'x', deadline: '2026-12-19' }), /Function/);
  err(() => call(b, 'ru@x.com', 'task.add', { task: 'x', deadline: '2026-12-19', fn: 'Sales', person: 'Rahul ji' }), /naam/);
  A.equal(b.sh.Task_Master.writes.length, 0);
  b.sh.Task_Master.g[8][8] = 'x'; b.sh.Task_Master.g[9][8] = 'y';
  err(() => c.mpCall_('ru@x.com', 'task.add', { task: 'z', deadline: '2026-12-19', fn: 'Sales' }, { book: b.book, now: NOW, last: 9 }), /full/);
});
test('status: accept / start / done (proof appended, actual) / objection — exact columns only', () => {
  const b = book(), w = b.sh.Task_Master.writes, g = b.sh.Task_Master.g;
  let t = call(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'accept' });
  A.equal(t.status, 'Accepted'); A.equal(g[2][20].getDate(), 18); A.deepEqual(w.map(x => x[1]).sort((a, b) => a - b), [15, 20, 22]);
  w.length = 0; call(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'start' }); A.equal(g[2][15], 'In Progress'); A.deepEqual(w.map(x => x[1]).sort((a, b) => a - b), [15, 22]);
  w.length = 0; t = call(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'done', proof: 'https://p', actual: 'Ho gaya' });
  A.equal(t.status, 'Done'); A.equal(g[2][17], 'https://p'); A.equal(g[2][30], 'Ho gaya'); A.deepEqual(w.map(x => x[1]).sort((a, b) => a - b), [15, 17, 21, 22, 30]);
  g[6][15] = 'Accepted'; call(b, 'rg@x.com', 'task.status', { taskId: 'T-0005', action: 'done', proof: 'new' }); A.equal(g[6][17], 'old\nnew');
  err(() => call(b, 'bh@x.com', 'task.status', { taskId: 'T-0003', action: 'objection', reason: 'kaam zyada hai' }), /In Progress/);
  g[4][15] = 'Accepted';
  w.length = 0; call(b, 'bh@x.com', 'task.status', { taskId: 'T-0003', action: 'objection', reason: 'Registry ki wajah se time nahi' });
  A.equal(g[4][15], 'Objection'); A.equal(g[4][16], 'Registry ki wajah se time nahi'); A.equal(g[4][18], '[18-Dec Bhavesh ji] Objection: Registry ki wajah se time nahi');
  A.deepEqual(w.map(x => x[1]).sort((a, b) => a - b), [15, 16, 18, 22]); formulasIntact(b);
});
test('status rules: proof zaroori jab L bhara; wrong "from" status; objection reason ≥5; support/others nahi; admin kisi ka bhi', () => {
  const b = book();
  err(() => call(b, 'ru@x.com', 'task.status', { taskId: 'T-0002', action: 'done', proof: ' ' }), /Proof/);
  err(() => call(b, 'ru@x.com', 'task.status', { taskId: 'T-0002', action: 'accept' }), /Accepted/);
  err(() => call(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'objection', reason: 'nah' }), /5/);
  err(() => call(b, 'sp@x.com', 'task.status', { taskId: 'T-0002', action: 'done', proof: 'x' }), /owner/);
  err(() => call(b, 'rg@x.com', 'task.status', { taskId: 'T-0002', action: 'done', proof: 'x' }), /owner/);
  err(() => call(b, 'ru@x.com', 'task.status', { taskId: 'T-0002', action: 'drop' }), /Admin/);
  err(() => call(b, 'ru@x.com', 'task.status', { taskId: 'T-9999', action: 'accept' }), /nahi mila/);
  A.equal(b.sh.Task_Master.writes.length, 0);
  A.equal(call(b, 'boss@x.com', 'task.status', { taskId: 'T-0002', action: 'done', proof: 'x' }).status, 'Done');
  call(b, 'boss@x.com', 'task.status', { taskId: 'T-0006', action: 'drop', reason: 'ab zaroorat nahi' }); A.equal(b.sh.Task_Master.g[7][15], 'Dropped');
  A.match(b.sh.Task_Master.g[7][18], /^\[18-Dec Krishan ji\] Dropped: ab zaroorat nahi$/);
});
test('task.note: owner/support/admin append (purana note nahi mitta); baaki nahi', () => {
  const b = book(); b.sh.Task_Master.g[3][18] = '[17-Dec Rupesh ji] patwari bulaya';
  call(b, 'sp@x.com', 'task.note', { taskId: 'T-0002', text: 'NOC aa gayi' });
  A.equal(b.sh.Task_Master.g[3][18], '[17-Dec Rupesh ji] patwari bulaya\n[18-Dec Sunil Pankaj ji] NOC aa gayi');
  err(() => call(b, 'bh@x.com', 'task.note', { taskId: 'T-0002', text: 'hello' }), /owner/);
});
test('doPost: plate route after login check; writes take the lock, reads do not wait', () => {
  const src = cut(gs, 'function doPost(e)', '\nfunction saveLog');
  const i = src.indexOf("body.type === 'plate'"); A.ok(i > src.indexOf('AUTH: login') && i < src.indexOf('getScriptLock'));
  const h = cut(gs, 'function mpHandle_(', '\n}\n'); A.match(h, /MP_WRITES/); A.match(h, /waitLock/); A.match(h, /releaseLock/);
});

// ── Phase 2 ──
test('objection.resolve: reassign (F, O=Assigned, P rakha, note) + naye owner ko notification; sirf Admin / us Function ka Manager', () => {
  const b = book(); call(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'objection', reason: 'Rupesh ji free hain' }); b.sh.Task_Master.writes.length = 0;
  err(() => call(b, 'bh@x.com', 'objection.resolve', { taskId: 'T-0001', reassignTo: 'Rupesh ji' }), /Function/);
  err(() => call(b, 'ru@x.com', 'objection.resolve', { taskId: 'T-0001', reassignTo: 'Rupesh ji' }), /Admin/);
  err(() => call(b, 'boss@x.com', 'objection.resolve', { taskId: 'T-0001' }), /Kisko do ya nayi Deadline/);
  err(() => call(b, 'boss@x.com', 'objection.resolve', { taskId: 'T-0001', reassignTo: 'Ramu' }), /Lists/);
  A.equal(b.sh.Task_Master.writes.length, 0);
  const out = sent(b, 'boss@x.com', 'objection.resolve', { taskId: 'T-0001', reassignTo: 'rupesh ji' });
  const g = b.sh.Task_Master.g[2];
  A.equal(g[6], 'Rupesh ji'); A.equal(g[15], 'Assigned'); A.equal(g[16], 'Rupesh ji free hain');
  A.match(g[18], /\[18-Dec Krishan ji\] Reassigned from Luv ji to Rupesh ji$/);
  A.deepEqual(wrote(b), [6, 15, 18, 22]); formulasIntact(b);
  A.deepEqual(out.map(n => n.to), [['Rupesh ji']]); A.match(out[0].title, /T-0001/);
  err(() => call(b, 'boss@x.com', 'objection.resolve', { taskId: 'T-0001', reassignTo: 'Luv ji' }), /Objection/);
});
test('objection.resolve: deadline badhao (J, O=Assigned, note) — Sales Manager apne Function ka', () => {
  const b = book(); b.sh.Task_Master.g[5][15] = 'Objection';
  const out = sent(b, 'rg@x.com', 'objection.resolve', { taskId: 'T-0004', newDeadline: '2026-12-25' });
  const g = b.sh.Task_Master.g[5];
  A.equal(+g[10], +D(2026, 12, 25)); A.equal(g[15], 'Assigned'); A.match(g[18], /Deadline — → 25-Dec$/);
  A.deepEqual(wrote(b), [10, 15, 18, 22]); A.deepEqual(out.map(n => n.to), [['TBD']]);
});
test('task.edit: sirf Admin; badla hua hi likhta hai + note; naya owner → Assigned + notification', () => {
  const b = book();
  err(() => call(b, 'bh@x.com', 'task.edit', { taskId: 'T-0002', fields: { priority: 'Low' } }), /Admin/);
  err(() => call(b, 'luv@x.com', 'task.edit', { taskId: 'T-0002', fields: { fn: 'Cooking' } }), /Function/);
  err(() => call(b, 'luv@x.com', 'task.edit', { taskId: 'T-0002', fields: { priority: '' , deadline: '14-Dec-2026' } }), /Kuch badla nahi/);
  const out = sent(b, 'luv@x.com', 'task.edit', { taskId: 'T-0002', fields: { person: 'Ankush ji', deadline: '2026-12-22', priority: 'Low', task: 'Registry' } });
  const g = b.sh.Task_Master.g[3];
  A.equal(g[6], 'Ankush ji'); A.equal(+g[10], +D(2026, 12, 22)); A.equal(g[11], 'Low'); A.equal(g[15], 'Assigned');
  A.match(g[18], /\[18-Dec Luv ji\] Edit: Person Rupesh ji → Ankush ji; Deadline 14-Dec → 22-Dec; Priority — → Low$/);
  A.deepEqual(wrote(b), [6, 10, 11, 15, 18, 22]); formulasIntact(b);
  A.deepEqual(out.map(n => n.to), [['Ankush ji']]);
  b.sh.Task_Master.writes.length = 0;
  A.deepEqual(sent(b, 'luv@x.com', 'task.edit', { taskId: 'T-0005', fields: { rock: 'Smart Buyer' } }), []);
  A.deepEqual(wrote(b), [18, 22, 27]); A.equal(b.sh.Task_Master.g[6][15], 'Done');
});
test('notification: naya kaam → owner (apne liye nahi); objection → us Function ke Manager, warna Admin (khud ko nahi)', () => {
  const b = book();
  const a = sent(b, 'luv@x.com', 'task.add', { person: 'Rupesh ji', task: 'Brochure', deadline: '2026-12-20', fn: 'Sales' });
  A.deepEqual(a.map(n => n.to), [['Rupesh ji']]); A.match(a[0].title, /T-0007/); A.match(a[0].body, /Luv ji: Brochure/);
  A.deepEqual(sent(b, 'luv@x.com', 'task.add', { task: 'Khud ka', deadline: '2026-12-20', fn: 'Sales' }), []);
  A.deepEqual(sent(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'objection', reason: 'time nahi hai' }).map(n => n.to), [['Krishan ji']]);
  A.deepEqual(sent(b, 'boss@x.com', 'task.status', { taskId: 'T-0004', action: 'objection', reason: 'owner tay nahi' }).map(n => n.to), [['Raghavendra ji']]);
  A.deepEqual(sent(b, 'luv@x.com', 'task.status', { taskId: 'T-0001', action: 'drop' }), []);
});
test('roz 10 baje: har aadmi ko "X naye, Y overdue"; monitor ko jo kaam kal se late hua', () => {
  const b = book(); b.sh.Task_Master.g[4][14] = 'Krishan ji';
  const out = plain(c.mpDaily_(b.book, NOW)), by = {}; out.forEach(n => { by[n.to[0]] = n.body; });
  A.deepEqual(Object.keys(by).sort(), ['Bhavesh ji', 'Krishan ji', 'Luv ji', 'Rupesh ji']);
  A.equal(by['Luv ji'], 'Aaj aapki plate: 1 naye, 0 overdue');
  A.equal(by['Rupesh ji'], 'Aaj aapki plate: 0 naye, 1 overdue');
  A.equal(by['Bhavesh ji'], 'Aaj aapki plate: 0 naye, 1 overdue');
  A.equal(by['Krishan ji'], 'Kal se late (aap monitor): T-0003 Bhavesh ji');
});
test('mpHandle_: notification lock chhodne ke baad; naye write actions lock me', () => {
  const h = cut(gs, 'function mpHandle_(', '\n}\n'); A.ok(h.indexOf('mpSend_') > h.indexOf('releaseLock'));
  A.match(cut(gs, 'var MP_WRITES', ';'), /objection\.resolve/); A.match(cut(gs, 'var MP_WRITES', ';'), /task\.edit/);
  A.match(cut(gs, 'function installMyPlateDaily', '\n}\n'), /atHour\(10\)/);
});

// ── Phase 3: Weekly Review ──
test('plate.list withMe: ek hi call me naam/role + Lists (app jaldi khule)', () => {
  const b = book(), r = call(b, 'luv@x.com', 'plate.list', { scope: 'mine', withMe: true });
  A.equal(r.me.name, 'Luv ji'); A.ok(r.me.people.includes('TBD')); A.ok(r.tasks.length);
  A.equal(call(b, 'luv@x.com', 'plate.list', { scope: 'mine' }).me, undefined);
});
test('weekly.get: Mon–Sun hafta, sheet jaisi ginti (due, due me se Done, koi bhi Done, overdue, %), Expected vs Actual, track', () => {
  const b = book(); b.sh.Task_Master.g[2][29] = 'Sab apna kaam dekhein'; b.sh.Task_Master.g[6][30] = 'Plan ban gaya';
  const r = call(b, 'boss@x.com', 'weekly.get', { weekStart: '2026-12-16' });
  A.equal(r.weekStart, '2026-12-14'); A.equal(r.weekEnd, '2026-12-20');
  const P = {}; r.people.forEach(p => { P[p.name] = p; });
  A.deepEqual(r.people.map(p => p.name), ['Luv ji', 'Bhavesh ji', 'Rupesh ji', 'Raghavendra ji', 'Sunil ji']);
  A.deepEqual([P['Luv ji'].due, P['Luv ji'].doneOfDue, P['Luv ji'].overdue, P['Luv ji'].completion, P['Luv ji'].track], [1, 0, 0, 0, 'On Track']);
  A.deepEqual([P['Rupesh ji'].due, P['Rupesh ji'].overdue, P['Rupesh ji'].track, P['Rupesh ji'].auto], [1, 1, 'Off Track', true]);
  A.deepEqual([P['Raghavendra ji'].due, P['Raghavendra ji'].doneAny, P['Raghavendra ji'].completion], [0, 1, null]);
  A.deepEqual(P['Luv ji'].items, [{ id: 'T-0001', task: 'Plate sheet', status: 'Assigned', expected: 'Sab apna kaam dekhein', actual: '' }]);
  A.deepEqual(P['Raghavendra ji'].items.map(i => i.actual), ['Plan ban gaya']);
  A.deepEqual(r.quiet, ['Krishan ji', 'Sunil Pankaj ji', 'Ankush ji']);
  err(() => call(b, 'ru@x.com', 'weekly.get', { weekStart: '2026-12-14' }), /Admin \/ Manager/);
  A.deepEqual(call(b, 'rg@x.com', 'weekly.get', { weekStart: '2026-12-14' }).people.map(p => p.name), ['Raghavendra ji']);
});
test('weekly.save: Admin hi; Weekly_Notes me hafta+naam (dobara = wahi row); is hafte ka ho to Weekly_Review H–K bhi', () => {
  const b = book(), S = d => call(b, 'luv@x.com', 'weekly.save', Object.assign({ weekStart: '2026-12-14', person: 'Rupesh ji', track: 'Off Track', note: 'Registry atki', focus: 'Patwari se milo', ea: '1 me se 0' }, d));
  err(() => call(b, 'rg@x.com', 'weekly.save', { weekStart: '2026-12-14', person: 'Rupesh ji', track: 'On Track' }), /Admin/);
  err(() => S({ track: 'Maybe' }), /On Track/);
  S();
  const n = b.sh.Weekly_Notes.g;
  A.equal(n[1][1], 'Week Start'); A.equal(+n[2][1], +D(2026, 12, 14)); A.equal(n[2][2], 'Rupesh ji'); A.deepEqual([n[2][3], n[2][4], n[2][5], n[2][6], n[2][7]], ['1 me se 0', 'Registry atki', 'Patwari se milo', 'Off Track', 'Luv ji']);
  const w = b.sh.Weekly_Review.g[8]; A.deepEqual([w[8], w[9], w[10], w[11]], ['1 me se 0', 'Registry atki', 'Patwari se milo', 'Off Track']);
  S({ note: 'NOC aa gayi', track: 'On Track' }); A.equal(n[2][4], 'NOC aa gayi'); A.equal(n[3], undefined);
  S({ weekStart: '2026-12-09' }); A.equal(+n[3][1], +D(2026, 12, 7)); A.equal(b.sh.Weekly_Review.g[8][9], 'NOC aa gayi');
  const P = call(b, 'boss@x.com', 'weekly.get', { weekStart: '2026-12-14' }).people.find(p => p.name === 'Rupesh ji');
  A.deepEqual([P.note, P.focus, P.ea, P.track, P.auto], ['NOC aa gayi', 'Patwari se milo', '1 me se 0', 'On Track', false]);
});

// ── Phase 4: AI ──
const ai = (b, email, action, data, reply, heard) => { const seen = {}; const env = { book: b.book, now: NOW,
  llm: msgs => { seen.msgs = msgs; return typeof reply === 'function' ? reply(msgs) : reply; }, stt: url => { seen.url = url; return heard || ''; } };
  return { r: plain(c.mpCall_(email, action, data || {}, env)), seen }; };
test('task.draft: bola/likha → saaf kaam + Objective/Expected/Deadline/Priority/Function; galat value hatao; kuch likha nahi jaata', () => {
  const b = book();
  const { r, seen } = ai(b, 'ru@x.com', 'task.draft', { text: 'kal tak tejas vihar ka brochure print karwana hai urgent' },
    'Sure!\n```json\n{"task":"Tejas Vihar brochure print karwana","objective":"Site visit me dena","expected":"500 brochure ready","deadline":"2026-12-19","priority":"High","fn":"sales"}\n```');
  A.deepEqual(r, { transcript: 'kal tak tejas vihar ka brochure print karwana hai urgent', task: 'Tejas Vihar brochure print karwana', objective: 'Site visit me dena', expected: '500 brochure ready', deadline: '2026-12-19', priority: 'High', fn: 'Sales' });
  const all = JSON.stringify(seen.msgs);
  A.match(all, /2026-12-18/); A.match(all, /Legal \/ Land/); A.doesNotMatch(all, /Rupesh|Krishan|Akshardham/);
  A.deepEqual(Object.values(b.sh).map(x => x.writes.length), [0, 0, 0, 0, 0]);
  const x = ai(b, 'ru@x.com', 'task.draft', { text: 'kuch karna hai' }, '{"task":"Kuch","deadline":"2026-12-01","priority":"Urgent","fn":"Cooking"}').r;
  A.deepEqual([x.deadline, x.priority, x.fn], ['', 'Medium', '']);
  const v = ai(b, 'ru@x.com', 'task.draft', { audio: 'https://res.cloudinary.com/x/a.webm' }, '{"task":"Patwari se milna"}', 'patwari se milna hai').r;
  A.equal(v.transcript, 'patwari se milna hai'); A.equal(v.task, 'Patwari se milna');
  err(() => ai(b, 'ru@x.com', 'task.draft', {}, '{}'), /Bolo ya likho/);
  err(() => ai(b, 'ru@x.com', 'task.draft', { audio: 'https://res.cloudinary.com/x/b.webm' }, '{}', '  '), /sunai nahi/);
  err(() => ai(b, 'ru@x.com', 'task.draft', { audio: 'https://evil.example/a.webm' }, '{}', 'x'), /awaaz/);
  err(() => ai(b, 'ru@x.com', 'task.draft', { text: 'abc def' }, 'no json here'), /AI se samajh nahi/);
});
test('ai.audit: Admin/Manager; AI ko naam ki jagah P1, P2 (kaam ke text me bhi); jawab me asli naam wapas; galat Task ID hatao', () => {
  const b = book(); b.sh.Task_Master.g[3][8] = 'Registry — Bhavesh ji se papers lo';
  err(() => ai(b, 'ru@x.com', 'ai.audit', {}, '{}'), /Admin \/ Manager/);
  // code Lists ke kram me: Krishan P1, Luv P2, Bhavesh P3, Rupesh P4, Raghavendra P5, Sunil Pankaj P6, Ankush P7 (TBD waise hi), phir baaki (Sunil ji P8)
  const { r, seen } = ai(b, 'boss@x.com', 'ai.audit', {}, JSON.stringify({ summary: 'P4 pe late kaam', suggestions: [
      { type: 'move', taskId: 'T-0002', to: 'P99', why: 'x' }, { type: 'move', taskId: 'T-9999', to: 'P1', why: 'x' }, { type: 'overload', person: 'P1', why: 'bahut kaam' }] }));
  const all = JSON.stringify(seen.msgs);
  A.doesNotMatch(all, /Rupesh|Bhavesh|Luv ji|Krishan|Raghavendra|Akshardham/); A.match(all, /T-0002/); A.match(all, /P3 se papers lo/); A.match(all, /P4/);
  A.deepEqual(r.suggestions.map(x => x.type), ['overload']); A.ok(r.people.length >= 4);
  A.equal(r.summary, 'Rupesh ji pe late kaam'); A.equal(r.suggestions[0].person, 'Krishan ji');
  const g = ai(b, 'boss@x.com', 'ai.audit', {}, '{"summary":"P4 ke kaam P2 ko do","suggestions":[{"type":"move","taskId":"T-0002","from":"P4","to":"P2","why":"P2 free hai"}]}');
  A.equal(g.r.summary, 'Rupesh ji ke kaam Luv ji ko do');
  A.deepEqual(g.r.suggestions, [{ type: 'move', taskId: 'T-0002', task: 'Registry — Bhavesh ji se papers lo', from: 'Rupesh ji', to: 'Luv ji', person: '', why: 'Luv ji free hai' }]);
});
test('AI calls lock nahi lete (likhte nahi), mpHandle_ asli llm/stt deta hai', () => {
  A.doesNotMatch(cut(gs, 'var MP_WRITES', ';'), /draft|audit/);
  const h = cut(gs, 'function mpHandle_(', '\n}\n'); A.match(h, /llm:/); A.match(h, /stt:/);
});

// ── UI helpers ──
const u = { Date, Math, JSON, String, Number };
vm.createContext(u); vm.runInContext(cut(html, '// ── MY PLATE ──', '// ── /MY PLATE helpers ──'), u);
const T = (id, status, daysLeft, o) => Object.assign({ id, status, daysLeft, deadline: daysLeft == null ? '' : 'x', myRole: 'Owner', doneOn: '' }, o);
test('agPlateRows (Saathi): sirf khule kaam, sabse pehle jo late hain', () => {
  const ts = [T('a', 'Accepted', 5, { task: 'Hoarding', priority: 'High' }), T('b', 'Done', -1, { task: 'X' }), T('c', 'Assigned', -2, { task: 'Rate list', proof: 'Photo' }),
    T('d', 'In Progress', null, { task: 'Video' }), T('e', 'Dropped', 1, { task: 'Y' })];
  A.deepEqual(JSON.parse(JSON.stringify(u.agPlateRows(ts))), [
    { id: 'c', task: 'Rate list', status: 'Assigned', daysLeft: -2, priority: '', proofNeeded: 'Photo' },
    { id: 'a', task: 'Hoarding', status: 'Accepted', daysLeft: 5, priority: 'High', proofNeeded: '' },
    { id: 'd', task: 'Video', status: 'In Progress', daysLeft: null, priority: '', proofNeeded: '' }]);
});
test('UI: tabs + counters + badge', () => {
  const ts = [T('a', 'Assigned', -4), T('b', 'Accepted', 0), T('c', 'Objection', 5), T('d', 'Done', -1, { doneOn: '2026-12-15' }), T('e', 'Done', -9, { doneOn: '2026-12-01' }), T('f', 'Dropped', 2), T('g', 'Assigned', 2, { myRole: 'Support' }), T('h', 'In Progress', null)];
  const tb = u.plTabs(ts, '2026-12-18');
  A.deepEqual(tb.naye.map(t => t.id), ['a', 'g']); A.deepEqual(tb.chal.map(t => t.id), ['b', 'c', 'h']); A.deepEqual(tb.done.map(t => t.id), ['d']);
  A.deepEqual(plain(u.plCounts(ts)), { open: 5, overdue: 1, next7: 3, accept: 1 });
  A.deepEqual(plain(u.plBadge(-4)), ['4 din late', 'red']); A.deepEqual(plain(u.plBadge(0)), ['Aaj', 'amber']);
  A.deepEqual(plain(u.plBadge(2)), ['2 din bache', 'amber']); A.equal(u.plBadge(5), null); A.equal(u.plBadge(null), null);
  A.equal(u.plSaturday('2026-12-18'), '2026-12-19');
  A.deepEqual(plain(u.plTeam([T('a', 'Assigned', -1, { person: 'A' }), T('b', 'Accepted', 3, { person: 'A' }), T('c', 'Done', 0, { person: 'B' }), T('d', 'Objection', null, { person: 'TBD' })], ['A', 'B', 'TBD'])),
    [{ name: 'A', open: 2, overdue: 1, tag: 'OK' }, { name: 'B', open: 0, overdue: 0, tag: 'Underload' }]);
  A.equal(u.plTeam(Array.from({ length: 11 }, (_, i) => T('x' + i, 'Accepted', 1, { person: 'A' })), ['A'])[0].tag, 'Overload');
  A.equal(u.plSuggest('Rashid ji free hain, unhe do', ['Luv ji', 'Rashid ji'], 'Luv ji'), 'Rashid ji');
  A.equal(u.plSuggest('mujhe time nahi', ['Luv ji', 'Rashid ji'], 'Luv ji'), '');
  A.equal(u.plMonday('2026-12-20'), '2026-12-14'); A.equal(u.plMonday('2026-12-14'), '2026-12-14'); A.equal(u.plMonday('2026-12-21'), '2026-12-21');
  A.equal(u.plWeekLabel('2026-12-14'), '14 – 20 Dec'); A.equal(u.plWeekLabel('2026-12-28'), '28 Dec – 3 Jan');
  A.deepEqual(plain(u.plHudPick([{ id: 'T-1', status: 'Accepted', myRole: 'Owner', task: 'a' }, { id: 'T-2', status: 'Done', myRole: 'Owner' }, { id: 'T-3', status: 'Assigned', myRole: 'Support' }, { id: 'T-4', status: 'In Progress', myRole: 'Owner', task: 'b' }], [{ plateId: 'T-4' }]).map(t => t.id)), ['T-1']); A.equal(u.plSaturday('2026-12-19'), '2026-12-19'); A.equal(u.plSaturday('2026-12-20'), '2026-12-26');
});

let bad = 0;
for (const [n, f] of tests) { try { f(); console.log('✓ ' + n); } catch (e) { bad++; console.log('✗ ' + n, '\n  ' + e.message.split('\n')[0]); } }
console.log(bad ? bad + ' failed' : 'all ' + tests.length + ' passed'); process.exit(bad ? 1 : 0);
