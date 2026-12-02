// Story Maker tests — index.html ke "// ── STORY ──" block ko vm me chalate hain.  Run: node tests/story.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = html.indexOf('// ── STORY ──'), b = html.indexOf('// ── /STORY ──');
if (a < 0 || b < 0) throw new Error('STORY block markers not found in index.html');
const src = html.slice(a, b);

function ctx(extra) {
  const els = {};
  const c = Object.assign({
    console, Date, Math, JSON, encodeURIComponent, setTimeout,
    user: { email: 'rupesh@x.com' }, isAdmin: () => false, hudMyName: () => 'Rupesh', esc: s => String(s),
    NAME_BY_EMAIL: { 'bhaveshakd3@gmail.com': 'Bhavesh' }, TEAM_PHONES: {}, toast: () => {}, render: () => {},
    document: { getElementById: id => els[id] || (els[id] = { value: '', textContent: '', innerHTML: '', style: {}, disabled: false }), querySelector: () => null },
    _aiCall: async () => { throw new Error('no ai in test'); }, _postServer: () => {}, modal: () => {}
  }, extra || {});
  c.__els = els;
  vm.createContext(c); vm.runInContext(src, c); return c;
}
const tests = [];
const test = (n, f) => tests.push([n, f]);

/* Task 2 */
test('_storyPayload: maps form, max 3 favourites sliced 1200, drops empty incident', () => {
  const c = ctx();
  const favs = [1, 2, 3, 4].map(i => ({ title: 'F' + i, text: 'x'.repeat(2000) }));
  const p = c._storyPayload({ audience: 'agent', situation: ' s ', goal: ' g ', length: '5m', style: 'logical', incident: '  ' }, favs);
  A.equal(p.audience, 'agent'); A.equal(p.situation, 's'); A.equal(p.goal, 'g'); A.equal(p.length, '5m'); A.equal(p.style, 'logical');
  A.ok(!('incident' in p)); A.equal(p.favorites.length, 3); A.equal(p.favorites[0].text.length, 1200);
});
test('_storyValidate: situation and goal required', () => {
  const c = ctx();
  A.equal(c._storyValidate({ situation: '', goal: 'x' }), 'Situation likho — kya atka hai.');
  A.equal(c._storyValidate({ situation: 'x', goal: ' ' }), 'Saamne wale se kya karwana hai, ye likho.');
  A.equal(c._storyValidate({ situation: 'x', goal: 'y' }), '');
});
test('_storyErr: missing Firestore rule → clear message', () => {
  const c = ctx();
  A.equal(c._storyErr({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }), 'Story save nahi hui — Firestore me "stories" ka rule chahiye (admin se kaho).');
  A.equal(c._storyErr(new Error('boom')), 'boom');
});
test('_storyGenerate: empty goal → no AI call, inline error', async () => {
  let calls = 0; const c = ctx({ _aiCall: async () => { calls++; return {}; } });
  await c._storyGenerate({ audience: 'customer', situation: 'kuch', goal: '', length: '3m', style: 'emotional' });
  A.equal(calls, 0); A.equal(c.__els.st_err.textContent, 'Saamne wale se kya karwana hai, ye likho.');
});

/* Task 3 */
test('_storyCan: permission matrix', () => {
  const c = ctx(); const me = 'rupesh@x.com', boss = 'krishan@x.com', vid = 'bhaveshakd3@gmail.com';
  const d = { status: 'draft', createdBy: me }, rv = { status: 'review', createdBy: me }, ap = { status: 'approved', createdBy: me, assignee: vid }, vd = { status: 'video', createdBy: me, assignee: vid };
  A.equal(c._storyCan('submit', d, me, false), true);  A.equal(c._storyCan('submit', rv, me, false), false);
  A.equal(c._storyCan('submit', d, 'other@x.com', false), false);
  A.equal(c._storyCan('edit', d, me, false), true);    A.equal(c._storyCan('edit', rv, me, false), false);
  A.equal(c._storyCan('edit', rv, boss, true), true);  A.equal(c._storyCan('edit', vd, boss, true), false);
  A.equal(c._storyCan('approve', rv, me, false), false); A.equal(c._storyCan('approve', rv, boss, true), true);
  A.equal(c._storyCan('approve', vd, boss, true), false);
  A.equal(c._storyCan('star', vd, me, false), false);  A.equal(c._storyCan('star', vd, boss, true), true);
  A.equal(c._storyCan('addVideo', ap, vid, false), true); A.equal(c._storyCan('addVideo', rv, vid, false), false);
  A.equal(c._storyCan('addVideo', ap, me, false), false); A.equal(c._storyCan('addVideo', ap, boss, true), true);
});
test('_storyNotebookText: title, story, Hindi, minutes', () => {
  const c = ctx();
  const t = c._storyNotebookText({ title: 'सूत्रधार', text: 'एक बार की बात है', length: '5m', audience: 'agent' });
  ['सूत्रधार', 'एक बार की बात है', 'Hindi', '5 minute'].forEach(k => A.ok(t.includes(k), 'has ' + k));
});
test('_storyVideoOk: only http(s) links', () => {
  const c = ctx();
  A.equal(c._storyVideoOk('https://youtu.be/abc'), true); A.equal(c._storyVideoOk('http://drive.google.com/x'), true);
  A.equal(c._storyVideoOk('javascript:alert(1)'), false); A.equal(c._storyVideoOk(''), false); A.equal(c._storyVideoOk('youtu.be/abc'), false);
});

/* Task 4 */
test('_storyFavs: max 3 newest favourites, trimmed', () => {
  const c = ctx();
  const list = [{ fav: true, ts: 1, title: 'old', text: 'a' }, { fav: false, ts: 9, title: 'nofav', text: 'b' }, { fav: true, ts: 5, title: 'f5', text: 'x'.repeat(3000) },
    { fav: true, ts: 7, title: 'f7', text: 'c' }, { fav: true, ts: 6, title: 'f6', text: 'd' }];
  const f = c._storyFavs(list);
  A.deepEqual(f.map(x => x.title), ['f7', 'f6', 'f5']); A.equal(f[2].text.length, 1200);
});
test('_storyLib: only video stories, case-insensitive search over title/tags/summary', () => {
  const c = ctx();
  const list = [{ status: 'video', title: 'Sutradhar', tags: ['Referrer'], summary: '' }, { status: 'approved', title: 'Referrer 2', tags: ['referrer'] },
    { status: 'video', title: 'Site visit', tags: ['visit'], summary: 'Log aa nahi rahe' }];
  A.equal(c._storyLib(list, '').length, 2);
  A.deepEqual(c._storyLib(list, 'referrer').map(x => x.title), ['Sutradhar']);
  A.deepEqual(c._storyLib(list, 'AA NAHI').map(x => x.title), ['Site visit']);
});

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n     ', e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
