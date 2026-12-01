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
