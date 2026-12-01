// Plot CRM AI client tests — index.html ke "// ── AI CRM ──" block ko vm me chalate hain.  Run: node tests/ai-crm.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = html.indexOf('// ── AI CRM ──'), b = html.indexOf('// ── /AI CRM ──');
if (a < 0 || b < 0) throw new Error('AI CRM block markers not found in index.html');
const src = html.slice(a, b);

function ctx(extra) {
  const c = Object.assign({
    console, Date, Math, JSON, AbortController, setTimeout, clearTimeout, encodeURIComponent,
    stMap: { warm: { l: 'Prospect' }, hot: { l: 'Hot' }, fresh: { l: 'Suspect' } },
    user: { email: 'rupesh@x.com' }, hudMyName: () => 'Rupesh',
    _idt: async () => 'TOKEN', esc: s => String(s), today: () => '2026-12-01', uid: () => 'u1',
    fetch: async () => ({ json: async () => ({ ok: true, data: {} }) })
  }, extra || {});
  vm.createContext(c); vm.runInContext(src, c); return c;
}
const tests = [];
const test = (n, f) => tests.push([n, f]);

/* Task 2 */
test('_aiContact: last 5 follow-ups newest first, labels, default type, no media', () => {
  const c = ctx();
  const fus = Array.from({ length: 7 }, (_, i) => ({ date: '2026-11-0' + (7 - i), purpose: 'p' + i, response: 'r' + i, out: 'think', rec: 'http://x', photo: 'http://y' }));
  const k = c._aiContact({ name: 'Ram', mobile: '9829012345', status: 'hot', colony: 'Vinayak', followUps: fus, need: { budget: '20L', timeline: '3 mahine' }, lineOfAction: 'LOA' });
  A.equal(k.history.length, 5); A.equal(k.history[0].purpose, 'p0');
  A.equal(k.statusLabel, 'Hot'); A.equal(k.type, 'Customer Lead'); A.equal(k.lineOfAction, 'LOA');
  A.ok(!JSON.stringify(k).includes('http://'), 'no rec/photo urls'); A.ok(k.need.includes('20L'));
  A.ok(!('mobile' in k), 'mobile not sent to AI');
});
test('_aiCall: gateway error message is thrown as-is', async () => {
  let body;
  const c = ctx({ fetch: async (u, o) => { body = JSON.parse(o.body); return { json: async () => ({ ok: false, error: 'X' }) }; } });
  await A.rejects(c._aiCall('crm_draft', { a: 1 }), { message: 'X' });
  A.equal(body.idt, 'TOKEN'); A.equal(body.user, 'Rupesh'); A.equal(body.tool, 'plot-crm'); A.equal(body.action, 'crm_draft');
});
test('_aiCall: network failure → friendly message', async () => {
  const c = ctx({ fetch: async () => { throw new TypeError('Failed to fetch'); } });
  await A.rejects(c._aiCall('crm_draft', {}), { message: 'Internet nahi mil raha — net check karke dobara try karo.' });
});

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n     ', e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
