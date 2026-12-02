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

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n     ', e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
