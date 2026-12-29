// Task Management tests — index.html ke "// ── TASKS ──" block ko vm me chalate hain.  Run: node tests/tasks.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = html.indexOf('// ── TASKS ──'), b = html.indexOf('// ── /TASKS ──');
if (a < 0 || b < 0) throw new Error('TASKS block markers not found in index.html');
const src = html.slice(a, b);
const c = { console, Date, Math, JSON, today: () => '2026-12-19', esc: s => String(s), user: { email: 'luv@x.com' }, hudMyName: () => 'Luv' };
vm.createContext(c); vm.runInContext(src, c);

const tests = []; const test = (n, f) => tests.push([n, f]);

test('tkPeriod: daily=date, weekly=Monday, monthly=YYYY-MM', () => {
  A.equal(c.tkPeriod('daily', '2026-12-19'), '2026-12-19');
  A.equal(c.tkPeriod('weekly', '2026-12-19'), '2026-12-14');   // Sat → Mon
  A.equal(c.tkPeriod('weekly', '2026-12-20'), '2026-12-14');   // Sun → same week's Mon
  A.equal(c.tkPeriod('monthly', '2026-12-19'), '2026-12');
});
test('tkIsPending: routine pending until this period is done; daily skips Sunday', () => {
  const r = { type: 'routine', freq: 'daily', start: '2026-12-19' };
  A.equal(c.tkIsPending(r, '2026-12-19'), true);
  A.equal(c.tkIsPending(r, '2026-12-18'), false, 'before start');
  A.equal(c.tkIsPending(Object.assign({}, r, { done: { '2026-12-19': { proof: 'x' } } }), '2026-12-19'), false);
  A.equal(c.tkIsPending(r, '2026-12-20'), false, 'Sunday');
  const w = { type: 'routine', freq: 'weekly', start: '2026-12-01', done: { '2026-12-14': { proof: 'x' } } };
  A.equal(c.tkIsPending(w, '2026-12-19'), false); A.equal(c.tkIsPending(w, '2026-12-21'), true);
});
test('tkIsPending: one-off open until done, never if cancelled', () => {
  const t = { type: 'assigned', start: '2026-12-15', status: 'open' };
  A.equal(c.tkIsPending(t, '2026-12-19'), true);
  A.equal(c.tkIsPending(Object.assign({}, t, { status: 'done' }), '2026-12-19'), false);
  A.equal(c.tkIsPending(Object.assign({}, t, { status: 'cancelled' }), '2026-12-19'), false);
  A.equal(c.tkIsPending({ type: 'routine', freq: 'daily', start: '2026-12-01', status: 'cancelled' }, '2026-12-19'), false);
});
test('tkDueLine: days taken, days left, last day, late', () => {
  A.equal(c.tkDueLine({ start: '2026-12-15', due: '2026-12-23' }, '2026-12-19'), 'ज़िम्मेदारी ली: 4 दिन हुए · 4 दिन बचे');
  A.equal(c.tkDueLine({ start: '2026-12-15', due: '2026-12-19' }, '2026-12-19'), 'ज़िम्मेदारी ली: 4 दिन हुए · आज आख़िरी दिन');
  A.equal(c.tkDueLine({ start: '2026-12-10', due: '2026-12-17' }, '2026-12-19'), 'ज़िम्मेदारी ली: 9 दिन हुए · ⚠ 2 दिन देर');
  A.equal(c.tkDueLine({ start: '2026-12-19' }, '2026-12-19'), 'ज़िम्मेदारी ली: आज');
});
test('tkParseBulk: pipe or tab, Hindi/English freq, names matched loosely, bad lines reported', () => {
  const names = ['Rupesh Ji', 'Ankush Mehra', 'Kamana ji'];
  const r = c.tkParseBulk('Rupesh Ji | daily | 20 calls\nankush mehra\tहफ्ता\tSite photo\nKamana | monthly | Report\nXyz | daily | a\nRupesh Ji | yearly | b\n\n', names);
  A.deepEqual(JSON.parse(JSON.stringify(r.rows)), [
    { owner: 'Rupesh Ji', freq: 'daily', title: '20 calls' },
    { owner: 'Ankush Mehra', freq: 'weekly', title: 'Site photo' },
    { owner: 'Kamana ji', freq: 'monthly', title: 'Report' }]);
  A.equal(r.bad.length, 2); A.ok(r.bad[0].includes('Xyz'));
});
test('tkDonePatch: proof required; routine marks the period, one-off closes', () => {
  A.throws(() => c.tkDonePatch({ type: 'self' }, '2026-12-19', '  ', '', 'Luv'), /proof/i);
  const p = c.tkDonePatch({ type: 'routine', freq: 'weekly' }, '2026-12-19', 'done', '', 'Luv');
  A.deepEqual(Object.keys(p), ['done.2026-12-14']); A.equal(p['done.2026-12-14'].proof, 'done'); A.equal(p['done.2026-12-14'].by, 'Luv');
  const q = c.tkDonePatch({ type: 'assigned' }, '2026-12-19', '', 'http://img', 'Luv');
  A.equal(q.status, 'done'); A.equal(q.proofUrl, 'http://img'); A.equal(q.doneDate, '2026-12-19');
});
test('tkPersonText: numbered pending list with due lines, routine marked, app link', () => {
  const t = c.tkPersonText('Rupesh Ji', [
    { title: '20 calls', type: 'routine', freq: 'daily', start: '2026-12-01' },
    { title: '20 gaon visit', type: 'assigned', start: '2026-12-15', due: '2026-12-23', by: 'Krishan Ji' }], '2026-12-19');
  A.ok(t.includes('Rupesh Ji')); A.ok(t.includes('1. 🔁 20 calls'));
  A.ok(t.includes('2. 20 gaon visit — ज़िम्मेदारी ली: 4 दिन हुए · 4 दिन बचे'));
  A.ok(t.includes('#tasks'));
});
test('tkGroupText: one-offs grouped by owner, most urgent first; routine left out', () => {
  const t = c.tkGroupText([
    { title: 'A', type: 'self', owner: 'Rupesh Ji', start: '2026-12-15', due: '2026-12-25' },
    { title: 'B', type: 'assigned', owner: 'Rupesh Ji', start: '2026-12-10', due: '2026-12-17' },
    { title: 'R', type: 'routine', freq: 'daily', owner: 'Rupesh Ji', start: '2026-12-01' },
    { title: 'C', type: 'assigned', owner: 'Ankush Mehra', start: '2026-12-19' }], '2026-12-19');
  A.ok(t.indexOf('*Ankush Mehra*') < t.indexOf('*Rupesh Ji*'), 'owners sorted');
  A.ok(t.indexOf('• B') < t.indexOf('• A'), 'late first'); A.ok(!t.includes('• R'));
});

test('tkMine: only my pending tasks, routine first, then most urgent deadline', () => {
  const all = [
    { id: '1', type: 'self', ownerKey: 'luv', start: '2026-12-15', due: '2026-12-25', status: 'open' },
    { id: '2', type: 'assigned', ownerKey: 'luv', start: '2026-12-10', due: '2026-12-17', status: 'open' },
    { id: '3', type: 'routine', freq: 'daily', ownerKey: 'luv', start: '' },
    { id: '4', type: 'self', ownerKey: 'luv', start: '2026-12-15', status: 'done' },
    { id: '5', type: 'self', ownerKey: 'rupesh ji', start: '2026-12-15', status: 'open' },
    { id: '6', type: 'self', ownerKey: 'luv', start: '2026-12-15', status: 'open' }];
  A.deepEqual(c.tkMine(all, 'Luv', '2026-12-19').map(t => t.id), ['3', '2', '1', '6']);
});

test('tkSheetSync: shows server error instead of failing silently; success shows counts', async () => {
  let shown = '', body, loads = 0;
  Object.assign(c, { AUDIT_URL: 'https://x/exec', _idt: async () => 'TOK', toast: m => { shown = m; }, alert: m => { shown = m; },
    tkLoad: async () => { loads++; },
    fetch: async (u, o) => { body = JSON.parse(o.body); return { json: async () => ({ ok: false, error: 'Sirf admin sync kar sakte hain' }) }; } });
  await c.tkSheetSync();
  A.equal(body.type, 'kra_sync'); A.equal(body.idt, 'TOK'); A.ok(shown.includes('Sirf admin sync kar sakte hain'), shown); A.equal(loads, 0);
  c.fetch = async () => ({ json: async () => ({ ok: true, data: { synced: 12, cancelled: 1 } }) });
  await c.tkSheetSync();
  A.ok(shown.includes('12') && shown.includes('1 band'), shown); A.equal(loads, 1);
});

test('tkReminders: only people with pending work, team order, each list sorted (routine, then urgent)', () => {
  const all = [
    { type: 'self', owner: 'Luv', ownerKey: 'luv', start: '2026-12-15', due: '2026-12-25', status: 'open', title: 'L1' },
    { type: 'routine', freq: 'daily', owner: 'Luv', ownerKey: 'luv', start: '', title: 'L0' },
    { type: 'self', owner: 'Rupesh Ji', ownerKey: 'rupesh ji', start: '2026-12-15', status: 'done', title: 'R' },
    { type: 'assigned', owner: 'Ankush Mehra', ownerKey: 'ankush mehra', start: '2026-12-10', due: '2026-12-17', status: 'open', title: 'A' },
    { type: 'self', owner: 'Naya Banda', ownerKey: 'naya banda', start: '2026-12-15', status: 'open', title: 'N' }];
  const r = c.tkReminders(all, ['Rupesh Ji', 'Ankush Mehra', 'Luv'], '2026-12-19');
  A.deepEqual(r.map(x => x.name), ['Ankush Mehra', 'Luv', 'Naya Banda']);
  A.deepEqual(r[1].list.map(t => t.title), ['L0', 'L1']); A.equal(r[0].late, 1); A.equal(r[1].late, 0);
});

/* ── Huddle + Tasks merge ── */
const D = '2026-12-19';
const mk = (o) => Object.assign({ owner: 'Luv', ownerKey: 'luv', start: '2026-12-15', status: 'open' }, o);
test('tkDonePatch: routine entry remembers the day it was done', () => {
  const p = c.tkDonePatch({ type: 'routine', freq: 'weekly' }, D, 'ok', '', 'Luv');
  A.equal(p['done.2026-12-14'].date, D);
});
test('tkMissPatch: reason required, stored per day, task stays open', () => {
  A.throws(() => c.tkMissPatch({ type: 'self' }, D, ' ', 'Luv'), /wajah/i);
  const p = c.tkMissPatch({ type: 'self' }, D, 'Barish', 'Luv');
  A.deepEqual(Object.keys(p), ['miss.' + D]); A.equal(p['miss.' + D].rm, 'Barish');
  A.equal(c.tkIsPending(mk({ type: 'self', miss: { [D]: { rm: 'Barish' } } }), D), true);
});
test('tkDayStatus: done today / missed today with reason / open', () => {
  A.equal(c.tkDayStatus(mk({ type: 'routine', freq: 'daily', done: { [D]: { proof: 'p', proofUrl: 'u', date: D } } }), D).st, 'done');
  A.equal(c.tkDayStatus(mk({ type: 'self', status: 'done', doneDate: D, proof: 'p' }), D).proof, 'p');
  const m = c.tkDayStatus(mk({ type: 'self', miss: { [D]: { rm: 'Barish' } } }), D); A.equal(m.st, 'notdone'); A.equal(m.rm, 'Barish');
  A.equal(c.tkDayStatus(mk({ type: 'self' }), D).st, '');
});
test('tkDayList: my pending + done today; not done-earlier, not others', () => {
  const all = [mk({ id: 'p', type: 'self', title: 'P' }),
    mk({ id: 'dt', type: 'self', status: 'done', doneDate: D, title: 'DT' }),
    mk({ id: 'de', type: 'self', status: 'done', doneDate: '2026-12-18', title: 'DE' }),
    mk({ id: 'r', type: 'routine', freq: 'daily', start: '', title: 'R', done: { [D]: { proof: 'x', date: D } } }),
    mk({ id: 'w', type: 'routine', freq: 'weekly', start: '', title: 'W', done: { '2026-12-14': { proof: 'x', date: '2026-12-15' } } }),
    mk({ id: 'o', type: 'self', owner: 'Rupesh Ji', ownerKey: 'rupesh ji', title: 'O' })];
  A.deepEqual(c.tkDayList(all, 'Luv', D).map(t => t.id).sort(), ['dt', 'p', 'r']);
});
test('tkSelfRows: trims, drops blanks and duplicates of my open tasks', () => {
  A.deepEqual(JSON.parse(JSON.stringify(c.tkSelfRows(['  Branding meet ', '', '20 calls', 'branding  MEET', 'Naya'], [mk({ type: 'routine', title: '20 Calls' })]))),
    ['Branding meet', 'Naya']);
});
test('hudMirrorTasks: task rows with status + old standup lines that are not tasks are kept', () => {
  const list = [mk({ type: 'self', title: 'A', status: 'done', doneDate: D, proof: 'pf', proofUrl: 'u' }), mk({ type: 'self', title: 'B', miss: { [D]: { rm: 'wajah' } } }), mk({ type: 'routine', freq: 'daily', title: 'C', start: '' })];
  const rows = JSON.parse(JSON.stringify(c.hudMirrorTasks(list, D, [{ t: 'a', st: '' }, { t: 'Saathi line', st: 'done', rm: 'x' }])));
  A.deepEqual(rows.map(r => [r.t, r.st]), [['A', 'done'], ['B', 'notdone'], ['C', ''], ['Saathi line', 'done']]);
  A.equal(rows[0].proofUrl, 'u'); A.equal(rows[1].rm, 'wajah');
});
test('hudOrphans: today standup lines (Saathi / old form) not yet tasks and not done', () => {
  const o = c.hudOrphans([{ t: 'A' }, { t: 'New one', st: '' }, { t: 'Done one', st: 'done' }, { t: 'Part', st: 'partial' }, { t: '' }], [mk({ title: 'a' })]);
  A.deepEqual(JSON.parse(JSON.stringify(o)), ['New one', 'Part']);
});

/* ── Hafte ka kaam % + chhoote din (Mon 14 – Sat 19 Dec; aaj Thu 17) ── */
const WK = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'], T = '2026-12-17', noOff = () => false;
const st = (ts, off) => JSON.parse(JSON.stringify(c.tkWeekStats(ts, WK, T, off || noOff)));
test('tkWeekStats daily: past days due, today only if done, missed listed', () => {
  const r = { type: 'routine', freq: 'daily', title: 'Calls', start: '', done: { '2026-12-14': {}, '2026-12-15': {}, '2026-12-17': {} } };
  const s = st([r]); A.equal(s.due, 4); A.equal(s.done, 3); A.deepEqual(s.missed, [{ title: 'Calls', date: '2026-12-16' }]);
  A.equal(st([r], x => x === '2026-12-16').due, 3, 'leave/holiday not due');
  A.equal(st([Object.assign({}, r, { start: '2026-12-16' })]).due, 2, 'before start not due');
  A.equal(st([Object.assign({}, r, { start: '', since: '2026-12-16' })]).due, 2, 'sheet "since" = start');
  A.equal(st([Object.assign({}, r, { status: 'cancelled' })]).due, 0);
});
test('tkWeekStats weekly/monthly: counted when done, or missed once period is over', () => {
  A.deepEqual([st([{ type: 'routine', freq: 'weekly', title: 'W', start: '' }]).due], [0]);
  const wd = st([{ type: 'routine', freq: 'weekly', title: 'W', start: '', done: { '2026-12-14': { date: '2026-12-16' } } }]); A.equal(wd.done, 1); A.equal(wd.due, 1);
  const over = JSON.parse(JSON.stringify(c.tkWeekStats([{ type: 'routine', freq: 'weekly', title: 'W', start: '' }], WK, '2026-12-21', noOff)));
  A.equal(over.due, 1); A.equal(over.done, 0); A.equal(over.missed[0].title, 'W');
  A.equal(st([{ type: 'routine', freq: 'monthly', title: 'M', start: '', done: { '2026-12': { date: '2026-12-15' } } }]).done, 1);
  A.equal(st([{ type: 'routine', freq: 'monthly', title: 'M', start: '', done: { '2026-12': { date: '2026-12-02' } } }]).due, 0, 'done in another week');
});
test('tkWeekStats one-off: deadline passed in week = due (missed if open), done in week = done', () => {
  const s = st([
    { type: 'assigned', title: 'Late', start: '2026-12-10', due: '2026-12-15', status: 'open' },
    { type: 'self', title: 'Future', start: '2026-12-10', due: '2026-12-18', status: 'open' },
    { type: 'self', title: 'Done', start: '2026-12-10', due: '2026-12-20', status: 'done', doneDate: '2026-12-16' },
    { type: 'self', title: 'Gone', start: '2026-12-10', due: '2026-12-15', status: 'cancelled' }]);
  A.equal(s.due, 2); A.equal(s.done, 1); A.deepEqual(s.missed.map(m => m.title), ['Late']);
});
test('boardTotal: 30% discipline (of 18) + 70% kaam done %, out of 100', () => {
  A.equal(c.boardTotal(18, { due: 10, done: 10 }), 100);
  A.equal(c.boardTotal(9, { due: 4, done: 2 }), 50);
  A.equal(c.boardTotal(18, { due: 0, done: 0 }), 30, 'no tasks = no 70% part');
});

/* ── Saathi se Done / Nahi hua ── */
test('tkVoiceApply: matches spoken tasks, Done needs proof, Nahi hua needs reason, rest left for standup', () => {
  const list = [mk({ id: 'c', type: 'routine', freq: 'daily', title: '20 calls + synopsis', start: '' }), mk({ id: 'g', type: 'assigned', title: 'Gajanan ji ko inform' }), mk({ id: 's', type: 'self', title: 'Site visit Sharma ji' })];
  const v = c.tkVoiceApply(list, [{ t: '20 calls', st: 'done', rm: '22 call kiye' }, { t: 'gajanan ji ko inform', st: 'notdone', rm: 'phone band' },
    { t: 'Site visit Sharma ji', st: 'done', rm: '' }, { t: 'Bank gaya', st: 'done', rm: 'cheque jama' }, { t: 'Site visit', st: '' }], D, 'Luv');
  A.deepEqual(v.patches.map(p => [p.id, p.st]), [['c', 'done'], ['g', 'notdone']]);
  A.equal(v.patches[0].patch['done.' + D].proof, '22 call kiye'); A.equal(v.patches[1].patch['miss.' + D].rm, 'phone band');
  A.deepEqual(JSON.parse(JSON.stringify(v.need)), ['Site visit Sharma ji']);
  A.deepEqual(v.left.map(x => x.t), ['Bank gaya']);
  const p = c.tkVoiceApply(list, [{ t: 'Site visit Sharma ji', st: 'partial', rm: 'aadha' }], D, 'Luv');
  A.equal(p.patches[0].st, 'notdone'); A.match(p.patches[0].patch['miss.' + D].rm, /aadha/);
});
test('tkAdd keeps other modals open (Saathi chat) — closes only its own form', () => {
  const src = html.slice(html.indexOf('async function tkAdd('), html.indexOf('function tkBulkOpen'));
  A.ok(!src.includes("document.querySelector('.modal-bg')"), 'must not close any modal blindly');
});

test('left employee (Rahul) gone from team lists and blocked at login', () => {
  A.ok(!/'Rahul'/.test(html), 'Rahul still in a team list');
  const h = html.slice(html.indexOf('auth.onAuthStateChanged(u=>{'), html.indexOf('auth.onAuthStateChanged(u=>{') + 200);
  A.match(h, /LEFT_EMAILS\.includes[\s\S]*signOut/);
  A.match(html, /LEFT_EMAILS = \['akdpankaj@gmail\.com'\]/);
});

/* ── Simple Huddle / Tasks ── */
test('tkNewRow: just Kaam + Deadline; other person = Assigned; Routine only for admin', () => {
  const j = x => JSON.parse(JSON.stringify(x));
  A.deepEqual(j(c.tkNewRow({ title: ' Bank jaana ', due: '' }, 'Luv', false, D)), { title: 'Bank jaana', type: 'self', owner: 'Luv', freq: '', start: D, due: '' });
  A.equal(c.tkNewRow({ title: 'X', owner: 'Rupesh Ji', due: D }, 'Luv', false, D).type, 'assigned');
  A.equal(c.tkNewRow({ title: 'X', owner: 'Luv', due: D }, 'Luv', false, D).type, 'self', 'own name = self');
  const r = j(c.tkNewRow({ title: 'Calls', owner: 'Rupesh Ji', routine: true, freq: 'weekly', due: D }, 'Luv', true, D));
  A.equal(r.type, 'routine'); A.equal(r.freq, 'weekly'); A.equal(r.due, '');
  A.equal(c.tkNewRow({ title: 'Calls', routine: true, freq: 'weekly' }, 'Rupesh Ji', false, D).type, 'self', 'non-admin cannot make routine');
  A.throws(() => c.tkNewRow({ title: ' ' }, 'Luv', false, D), /Kaam likho/);
  A.throws(() => c.tkNewRow({ title: 'X', due: '2020-01-01' }, 'Luv', false, D), /Deadline/);
  A.throws(() => c.tkNewRow({ title: 'X' }, '', false, D), /naam/);
});
const fnSrc = name => { const i = html.indexOf('function ' + name + '('); return html.slice(i, html.indexOf('\nfunction ', i + 10)); };
test('Huddle card: one list, Done + Nahi hua always, no morning/evening switch or save/submit buttons', () => {
  const h = fnSrc('hudTaskCard');
  ['Morning plan', 'Evening report', 'Save plan', 'Submit report', "mode==='report'"].forEach(k => A.ok(!h.includes(k), 'still has ' + k));
  A.ok(h.includes('Nahi hua') && h.includes('hudAddExtra') && h.includes('hudPlanOk'));
});
test('Huddle page + Tasks page: all Hinglish, Tasks has no second "mere kaam" list', () => {
  const h = fnSrc('huddleHTML');
  ['Plan in the morning', 'My standups', 'Team board', 'No plan yet', 'Add a blocker', 'Plans in', 'Reports in', 'Tap a tile'].forEach(k => A.ok(!h.includes(k), 'English: ' + k));
  A.ok(!fnSrc('tasksHTML').includes('Routine — aaj / is hafte'), 'Tasks still repeats my list');
  const n = fnSrc('tkNewOpen'); A.ok(!n.includes('tk_start') && !n.includes('tk_type'), 'form still has Shuru / Type');
});

/* ── Huddle nahi bharne walon ka alag message ── */
test('hudDefaulters: no plan vs report adhoori; leave / off people skipped', () => {
  const items = [{ nameKey: 'luv', tasks: [{ t: 'a', st: 'done' }, { t: 'b', st: 'notdone' }] },
    { nameKey: 'rupesh ji', tasks: [{ t: 'a', st: 'done' }, { t: 'b', st: '' }, { t: 'c', st: '' }] },
    { nameKey: 'bhavesh', tasks: [] }];
  const r = JSON.parse(JSON.stringify(c.hudDefaulters(['Luv', 'Rupesh Ji', 'Bhavesh', 'Kamana ji', 'Ankush Mehra'], items, n => n === 'Ankush Mehra')));
  A.deepEqual(r.noPlan, ['Bhavesh', 'Kamana ji']);
  A.deepEqual(r.noReport, [{ name: 'Rupesh Ji', left: 2 }]);
});
test('hudNudgeText: group message names both lists; all done = thank-you line', () => {
  const t = c.hudNudgeText('12 Dec', { noPlan: ['Bhavesh', 'Kamana ji'], noReport: [{ name: 'Rupesh Ji', left: 2 }] });
  A.match(t, /Huddle अधूरा — 12 Dec/); A.match(t, /• Bhavesh/); A.match(t, /• Kamana ji/); A.match(t, /• Rupesh Ji — 2 काम/); A.match(t, /#huddle/);
  A.match(c.hudNudgeText('12 Dec', { noPlan: [], noReport: [] }), /सबने Huddle भर दिया/);
});
test('hudNudgePerson: personal WhatsApp line for not-filled and for report adhoori', () => {
  A.match(c.hudNudgePerson('Bhavesh', 0, '12 Dec'), /Bhavesh जी.*Huddle अभी तक नहीं भरा/s);
  A.match(c.hudNudgePerson('Rupesh Ji', 2, '12 Dec'), /2 काम पर अभी Done या Nahi hua नहीं लगा/);
  A.ok(!/Ji जी/.test(c.hudNudgePerson('Rupesh Ji', 2, '12 Dec')), 'no double ji');
});

test('tkGroups: roz / is hafte / is mahine / baaki alag hisse, kram wahi, index list ka', () => {
  const L = [{ type: 'routine', freq: 'weekly', title: 'w' }, { type: 'self', title: 's' }, { type: 'routine', freq: 'daily', title: 'd1' },
    { type: 'routine', freq: 'monthly', title: 'm' }, { type: 'routine', freq: 'daily', title: 'd2' }];
  const g = JSON.parse(JSON.stringify(c.tkGroups(L)));
  A.deepEqual(g.map(x => x.k), ['daily', 'weekly', 'monthly', 'other']);
  A.deepEqual(g[0].items, [2, 4]); A.deepEqual(g[1].items, [0]); A.deepEqual(g[3].items, [1]);
  A.match(g[0].l, /Roz/); A.match(g[1].l, /hafte/); A.match(g[2].l, /mahine/);
  A.deepEqual(JSON.parse(JSON.stringify(c.tkGroups([{ type: 'self' }]))).map(x => x.k), ['other'], 'khaali hisse nahi dikhte');
});
test('routine kaam contract ke kram me: position, phir 1.1.2 se pehle 1.1.10 nahi', () => {
  const r = t => ({ type: 'routine', freq: 'daily', title: t, ownerKey: 'k', start: '2026-12-01' });
  const L = c.tkMine([r('सेल्स 1.1.10 · c'), r('HR 1.1.1 · x'), r('सेल्स 1.1.2 · b'), r('सेल्स 1.1.1 · a')], 'k', '2026-12-19');
  A.deepEqual(L.map(t => t.title), ['HR 1.1.1 · x', 'सेल्स 1.1.1 · a', 'सेल्स 1.1.2 · b', 'सेल्स 1.1.10 · c']);
});
/* ── Firestore reads bachana (21 Dec: "429 Quota exceeded") ── */
const k = { console, Date, Math, JSON, setTimeout, today: () => '2026-12-19', esc: s => String(s), user: { email: 'luv@x.com' }, hudMyName: () => 'Luv', alert: m => { throw new Error(m); } };   // alag context: upar ka ek test tkLoad ko stub karta hai
vm.createContext(k); vm.runInContext(src, k);
function fakeDb(docs) {
  const log = { gets: [], updates: [] };
  const q = f => ({ where: (k, op, v) => q(f.concat([[k, op, v]])),
    get: async () => { log.gets.push(f); return { docs: docs.filter(x => f.every(([k, op, v]) => op === 'in' ? v.includes(x[k]) : x[k] === v)).map(x => ({ id: x.id, data: () => JSON.parse(JSON.stringify(x)) })) }; } });
  k.db = { collection: () => Object.assign(q([]), { doc: id => ({ id, update: async p => log.updates.push([id, p]), delete: async () => {} }) }),
    batch: () => ({ set() {}, commit: async () => {} }) };
  return log;
}
const R = (id, o) => Object.assign({ id, title: id, type: 'routine', freq: 'daily', ownerKey: 'luv', owner: 'Luv', start: '2026-12-01', status: 'open' }, o);
function resetTk(admin) { k.canViewAllHA = () => admin; k.isAdmin = () => admin; k.route = { view: 'x' }; k.render = () => {}; k.toast = () => {}; k.uid = () => 'new1';
  k.document = { querySelector: () => null, getElementById: () => null }; vm.runInContext("tk={all:[],tab:'mine',err:'',loaded:false,busy:false}", k); }
const tkAll = () => JSON.parse(JSON.stringify(vm.runInContext('tk.all', k)));

test('tkLoad: admin ke liye band (cancelled) kaam server se padhe hi nahi jaate', async () => {
  resetTk(true); fakeDb([R('a'), R('b', { status: 'cancelled' }), R('c', { type: 'self', status: 'done' })]);
  await k.tkLoad(); A.deepEqual(tkAll().map(t => t.id), ['a', 'c']);
});
test('tkLoad: 2 minute me page dobara khole to dobara read nahi; true = zaroor padho', async () => {
  resetTk(true); const log = fakeDb([R('a')]);
  await k.tkLoad(); await k.tkLoad(); A.equal(log.gets.length, 1);
  await k.tkLoad(true); A.equal(log.gets.length, 2);
});
test('tkLoad: naam badla to purani list nahi dikhti, dobara padhta hai', async () => {
  resetTk(false); const log = fakeDb([R('a')]); await k.tkLoad(); const n = log.gets.length;
  k.hudMyName = () => 'Bhavesh'; try { await k.tkLoad(); } finally { k.hudMyName = () => 'Luv'; }
  A.ok(log.gets.length > n); A.deepEqual(tkAll(), []);
});
test('Nahi hua save: sirf wahi kaam badalta hai, poori list dobara nahi padhi jaati', async () => {
  resetTk(true); const log = fakeDb([R('a'), R('b')]); await k.tkLoad(); const n = log.gets.length;
  k.val = () => 'client nahi mila'; k.hudMirror = () => {}; await k.tkMissSave('a');
  A.equal(log.updates.length, 1); A.equal(log.gets.length, n, 'koi naya read nahi');
  A.equal(k.tkDayStatus(tkAll()[0], '2026-12-19').st, 'notdone'); A.equal(k.tkDayStatus(tkAll()[1], '2026-12-19').st, '');
});
test('Done save: list me turant Done, purane din ka record bacha, koi naya read nahi', async () => {
  resetTk(true); const log = fakeDb([R('a', { done: { '2026-12-18': { proof: 'kal' } } })]); await k.tkLoad(); const n = log.gets.length;
  k.val = () => '20 call'; k.hudMirror = () => {}; k._postServer = () => {}; await k.tkDoneSave('a');
  const t = tkAll()[0]; A.equal(log.gets.length, n); A.equal(k.tkDayStatus(t, '2026-12-19').proof, '20 call'); A.equal(t.done['2026-12-18'].proof, 'kal');
});
test('Naya kaam: list me turant judta hai, koi naya read nahi', async () => {
  resetTk(true); const log = fakeDb([R('a')]); await k.tkLoad(); const n = log.gets.length;
  await k.tkAdd([{ title: 'Naya', type: 'self', owner: 'Luv' }]);
  A.equal(log.gets.length, n); A.deepEqual(tkAll().map(t => [t.id, t.title]), [['a', 'a'], ['new1', 'Naya']]);
});
test('hudMirror: Done ke baad Huddle ki list aur team board memory se badalte hain, poori history dobara nahi padhi jaati', async () => {
  resetTk(true); const log = fakeDb([R('a')]); await k.tkLoad(); let loads = 0, saved;
  const col = k.db.collection; k.db.collection = n => n === 'standups' ? { doc: () => ({ get: async () => ({ exists: false }), set: async d => { saved = d; } }) } : col(n);
  Object.assign(k, { route: { view: 'huddle' }, hud: { date: '2026-12-19', editing: false, draft: { date: '2026-12-18', issues: [] }, mine: [{ id: 'old', date: '2026-12-18' }], items: [{ id: 'x', name: 'Zed' }] },
    hudFillDraftFor() {}, hudLoad: () => { loads++; }, pushHuddleSheet() {}, home: {}, stdTasks: () => [], stdIssues: () => [], stdYesterday: () => [] });
  await vm.runInContext(src.slice(src.indexOf('async function hudMirror(){'), src.indexOf('// aaj ke standup me Saathi')) + ';hudMirror()', k);
  A.equal(loads, 0); A.equal(saved.tasks.length, 1);
  A.deepEqual(k.hud.mine.map(x => x.date), ['2026-12-19', '2026-12-18']); A.deepEqual(k.hud.items.map(x => x.name), ['Luv', 'Zed']);
});
/* ── Huddle Board view ── */
test('tkBoardCols: Karna hai / Ho gaya / Nahi hua khane + filter (Roz / hafte / mahine / baaki) ki ginti', () => {
  const L = [mk({ type: 'routine', freq: 'daily', title: 'd1' }), mk({ type: 'routine', freq: 'weekly', title: 'w1' }), mk({ type: 'self', title: 's1' }), mk({ type: 'routine', freq: 'daily', title: 'd2' })];
  const st = [{ st: 'done' }, { st: '' }, { st: 'notdone' }, { st: '' }];
  const all = JSON.parse(JSON.stringify(c.tkBoardCols(L, st, 'all')));
  A.deepEqual([all.todo, all.done, all.no], [[3, 1], [0], [2]], 'har khane me pehle Roz, phir hafte, mahine, baaki');
  A.deepEqual(all.counts, { all: 4, daily: 2, weekly: 1, monthly: 0, other: 1 });
  const roz = JSON.parse(JSON.stringify(c.tkBoardCols(L, st, 'daily')));
  A.deepEqual([roz.todo, roz.done, roz.no], [[3], [0], []]);
});
test('tkSplitTitle: "AI KRA 1 · ..." ka chhota label alag, aage ka (Roz) hata ke', () => {
  A.deepEqual(JSON.parse(JSON.stringify(c.tkSplitTitle('AI KRA 1 · AI kahan use ho sakta hai (Roz)'))), { pre: 'AI KRA 1', rest: 'AI kahan use ho sakta hai' });
  A.deepEqual(JSON.parse(JSON.stringify(c.tkSplitTitle('Digital Marketing KRA 7 · Ads ki sachchai (Monthly)'))), { pre: 'Digital Marketing KRA 7', rest: 'Ads ki sachchai' });
  A.deepEqual(JSON.parse(JSON.stringify(c.tkSplitTitle('T-0039 · CRM intelligent banana'))), { pre: 'T-0039', rest: 'CRM intelligent banana' });
  A.deepEqual(JSON.parse(JSON.stringify(c.tkSplitTitle('20 gaon ki visit'))), { pre: '', rest: '20 gaon ki visit' });
});
test('tkUndoPatch: aaj ka Done / Nahi hua wapas — sirf aaj ka record hatta hai', () => {
  const r = mk({ type: 'routine', freq: 'weekly', done: { '2026-12-14': { proof: 'x', date: D } }, miss: { [D]: { rm: 'y' } } });
  A.deepEqual(JSON.parse(JSON.stringify(c.tkUndoPatch(r, D, 'done'))), { 'done.2026-12-14': vm.runInContext('TK_DEL', c) });
  A.deepEqual(JSON.parse(JSON.stringify(c.tkUndoPatch(r, D, 'notdone'))), { ['miss.' + D]: vm.runInContext('TK_DEL', c) });
  A.deepEqual(JSON.parse(JSON.stringify(c.tkUndoPatch(mk({ type: 'self', status: 'done', doneDate: D }), D, 'done'))), { status: 'open', doneDate: '', proof: '', proofUrl: '' });
});
test('_tkLocal: TK_DEL wala field memory se bhi hatta hai, baaki din bache rehte hain', () => {
  resetTk(true); vm.runInContext("tk.all=[{id:'a',done:{'2026-12-18':{p:1},'2026-12-19':{p:2}}}]", k);
  const DEL = vm.runInContext('TK_DEL', k); k._tkLocal('a', { 'done.2026-12-19': DEL }); A.ok(DEL, 'TK_DEL hona chahiye'); A.deepEqual(vm.runInContext('Object.keys(tk.all[0].done)', k), ['2026-12-18']);
});
/* ── Huddle report (WhatsApp) — har bande ki ek line, sirf "Nahi hua" wale kaam naam se ── */
test('hudReportData: har bande ka total / ho gaye / nahi hue / baaki, sirf nahi hue kaam wajah ke saath, aur kisne nahi bhara', () => {
  const items = [
    { name: 'Luv', tasks: [{ t: 'AI KRA 1 · AI plan (Roz)', st: 'done' }, { t: 'AI KRA 2 · Data collect (Roz)', st: 'notdone', rm: 'Data nahi mila' }, { t: 'AI KRA 3 · Sales me AI (Weekly)', st: '' }, { t: '', st: '' }] },
    { name: 'Ankush', tasks: [{ t: 'Sales KRA 1 · Lead (Roz)', st: 'done' }, { t: 'Sales KRA 2 · Visit (Roz)', st: 'done' }] },
  ];
  const r = JSON.parse(JSON.stringify(c.hudReportData(items, ['Ankush', 'Luv', 'Kamana'])));
  A.deepEqual(r.people.map(p => [p.n, p.tot, p.done, p.no, p.left]), [['Ankush', 2, 2, 0, 0], ['Luv', 3, 1, 1, 1]], 'sabse zyada % pehle; khaali line gini nahi');
  A.deepEqual(r.people[1].miss, [{ pre: 'AI KRA 2', rest: 'Data collect', rm: 'Data nahi mila' }]);
  A.deepEqual(r.pending, ['Kamana']);
  A.deepEqual([r.tot, r.done], [5, 3]);
});
test('agTaskRows (Saathi): sirf baaki kaam, deadline nikli ho to kitne din late', () => {
  const d = '2026-12-19';
  const list = [
    { id: 'r1', type: 'routine', freq: 'daily', title: 'Daily calls', ownerKey: 'luv', status: 'open', start: '2026-12-01' },
    { id: 'r2', type: 'routine', freq: 'daily', title: 'Site photo', ownerKey: 'luv', status: 'open', start: '2026-12-01', done: { '2026-12-19': { proof: 'x', date: d } } },
    { id: 's1', type: 'self', title: 'Brochure', ownerKey: 'luv', status: 'open', due: '2026-12-17' },
    { id: 's2', type: 'assigned', title: 'Banner', ownerKey: 'luv', status: 'open', due: '2026-12-22' },
    { id: 's3', type: 'self', title: 'Done wala', ownerKey: 'luv', status: 'done', doneDate: d }];
  A.deepEqual(JSON.parse(JSON.stringify(c.agTaskRows(list, d))), [
    { id: 'r1', title: 'Daily calls', type: 'routine', due: '', late: 0 },
    { id: 's1', title: 'Brochure', type: 'self', due: '2026-12-17', late: 2 },
    { id: 's2', title: 'Banner', type: 'assigned', due: '2026-12-22', late: 0 }]);
});

test('tkKraBoard: har insaan ke KRA/KPI is period ke haal ke saath, EXECS ke kram me', () => {
  const R = (o) => Object.assign({ type: 'routine', status: 'open', start: '2026-12-01' }, o);
  const all = [
    R({ id: 'a', title: 'Daily report', freq: 'daily', owner: 'Sunil', ownerKey: 'sunil', done: { '2026-12-19': { proof: 'x' } } }),
    R({ id: 'b', title: 'Site photo', freq: 'daily', owner: 'Sunil', ownerKey: 'sunil', miss: { '2026-12-19': { rm: 'barish' } } }),
    R({ id: 'c', title: 'Weekly call review', freq: 'weekly', owner: 'Sunil', ownerKey: 'sunil', done: { '2026-12-14': { proof: 'x', date: '2026-12-15' } } }),
    R({ id: 'd', title: 'Mahine ka hisaab', freq: 'monthly', owner: 'Luv', ownerKey: 'luv' }),
    R({ id: 'e', title: 'Band KRA', freq: 'daily', owner: 'Luv', ownerKey: 'luv', status: 'cancelled' }),
    { id: 'f', type: 'self', title: 'Apna kaam', owner: 'Luv', ownerKey: 'luv', status: 'open' },
    R({ id: 'g', title: 'Naya KRA', freq: 'daily', owner: 'Zeba', ownerKey: 'zeba' }),
  ];
  const b = JSON.parse(JSON.stringify(c.tkKraBoard(all, ['Luv', 'Sunil'], '2026-12-19')));
  A.deepEqual(b.map(x => x.name), ['Luv', 'Sunil', 'Zeba'], 'EXECS pehle, baaki baad me');
  const s = b[1];
  A.equal(s.total, 3); A.equal(s.done, 2, 'weekly is hafte hua to hafte bhar done');
  A.deepEqual(s.items.map(i => [i.t.id, i.st, i.rm]), [['a', 'done', ''], ['b', 'notdone', 'barish'], ['c', 'done', '']]);
  A.deepEqual(b[0].items.map(i => [i.t.id, i.st]), [['d', '']], 'cancelled aur non-routine bahar');
});
(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('✓', n); } catch (e) { fail++; console.log('✗', n, '\n ', e.message); } }
  console.log(fail ? `${fail} failed` : `all ${tests.length} passed`); process.exit(fail ? 1 : 0);
})();
