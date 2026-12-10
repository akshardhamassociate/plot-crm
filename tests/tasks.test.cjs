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

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('✓', n); } catch (e) { fail++; console.log('✗', n, '\n ', e.message); } }
  console.log(fail ? `${fail} failed` : `all ${tests.length} passed`); process.exit(fail ? 1 : 0);
})();
