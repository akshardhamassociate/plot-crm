// Smart Call Log — call ke baad AI message.  Run: node tests/calllog-ai.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'calllog.html'), 'utf8');
const a = html.indexOf('// ── CL AI ──'), b = html.indexOf('// ── /CL AI ──');
if (a < 0 || b < 0) throw new Error('CL AI block markers not found in calllog.html');
const c = { today: () => '2026-12-01', encodeURIComponent };
vm.createContext(c); vm.runInContext(html.slice(a, b), c);

A.equal(c._clAiShould('nopick'), true);
A.equal(c._clAiShould('think'), true);
['pos', 'no', 'other', '', undefined].forEach(k => A.equal(c._clAiShould(k), false));

const p = c._clAiPayload({ name: 'Ramesh', mob: '9829012345' }, 'Plot ki baat', 'busy tha', 'nopick');
A.equal(p.contact.name, 'Ramesh'); A.equal(p.outcome, 'nopick'); A.equal(p.contact.type, 'Customer Lead');
A.deepEqual(JSON.parse(JSON.stringify(p.contact.history)), [{ date: '2026-12-01', purpose: 'Plot ki baat', response: 'busy tha', out: 'nopick' }]);
A.ok(!JSON.stringify(p).includes('9829012345'), 'number not sent to AI');

A.equal(c._clAiWa('98290 12345', 'hi'), 'https://wa.me/919829012345?text=hi');
A.equal(c._clAiWa('', 'hi'), 'https://wa.me/?text=hi');
console.log('calllog ai tests OK');

// Final review fixes I3/I4 — DOM stub
(async () => {
  const els = { ai_body: { innerHTML: '' }, ai_sub: { textContent: '' } };
  let calls = 0;
  const d = { today: () => '2026-12-01', encodeURIComponent, AbortController, setTimeout, clearTimeout, window: {}, me: { name: 'Kamana' },
    document: { getElementById: id => els[id] || null }, openModal: () => {}, _idt: async () => 'T',
    fetch: async () => { calls++; throw new TypeError('Failed to fetch'); } };
  vm.createContext(d); vm.runInContext(html.slice(a, b), d);
  d.clAiOpen({ name: 'Ramesh', mob: '9829012345' }, 'Plot', '', 'nopick');
  A.equal(calls, 0, 'I4: no AI call until tapped'); A.ok(els.ai_body.innerHTML.includes('clAiGen()'), 'I4: tap button shown');
  await d.clAiGen();
  A.equal(calls, 1);
  A.ok(els.ai_body.innerHTML.includes('Internet nahi mil raha'), 'I3: friendly network message');
  A.ok(!els.ai_body.innerHTML.includes('Failed to fetch'), 'I3: no raw error');
  A.ok(els.ai_body.innerHTML.includes('Dobara banao'), 'I3: retry button');
  console.log('calllog fix tests OK');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
