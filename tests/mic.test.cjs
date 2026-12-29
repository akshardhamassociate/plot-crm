// Har text box ka 🎤 — index.html ke "// ── MIC ──" aur Code.gs ke "// ── MIC ──" block.  Run: node tests/mic.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const slice = (f, tag) => { const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), a = s.indexOf('// ── ' + tag + ' ──'), b = s.indexOf('// ── /' + tag + ' ──');
  if (a < 0 || b < 0) throw new Error(tag + ' block markers not found in ' + f); return s.slice(a, b); };
const c = { console, String, Array }; vm.createContext(c); vm.runInContext(slice('index.html', 'MIC'), c);
const g = { console, String, Error }; vm.createContext(g); vm.runInContext(slice('Code.gs', 'MIC'), g);

const tests = []; const test = (n, f) => tests.push([n, f]);
const el = o => Object.assign({ tagName: 'INPUT', type: 'text', id: '', readOnly: false, disabled: false, dataset: {} }, o);

test('micWants: text, search aur textarea par mic; baaki par nahi', () => {
  A.equal(c.micWants(el({})), true);
  A.equal(c.micWants(el({ type: 'search' })), true);
  A.equal(c.micWants(el({ tagName: 'TEXTAREA', type: 'textarea' })), true);
  ['tel', 'email', 'password', 'number', 'date', 'checkbox', 'file'].forEach(t => A.equal(c.micWants(el({ type: t })), false, t));
  A.equal(c.micWants(el({ tagName: 'SELECT', type: 'select-one' })), false);
  A.equal(c.micWants(null), false);
});
test('micWants: readonly, disabled, data-nomic aur apne mic wale box chhodo', () => {
  A.equal(c.micWants(el({ readOnly: true })), false);
  A.equal(c.micWants(el({ disabled: true })), false);
  A.equal(c.micWants(el({ dataset: { nomic: '' } })), false);
  ['pa_task', 'ag_text', 'ai_text'].forEach(id => A.equal(c.micWants(el({ id })), false, id));
});
test('micInsert: khali box me seedha text', () => {
  A.deepEqual(JSON.parse(JSON.stringify(c.micInsert('', 0, 0, ' kal call karna '))), { value: 'kal call karna', pos: 14 });
});
test('micInsert: cursor par daalo, beech me space khud', () => {
  const o = c.micInsert('Ramesh ji plot', 9, 9, 'ne bola');
  A.equal(o.value, 'Ramesh ji ne bola plot'); A.equal(o.pos, 17);
  A.equal(c.micInsert('abc', 3, 3, 'def').value, 'abc def');
});
test('micInsert: chuna hua text badal do; khali awaaz se kuch nahi badle', () => {
  A.equal(c.micInsert('purana naya', 0, 6, 'achha').value, 'achha naya');
  A.deepEqual(JSON.parse(JSON.stringify(c.micInsert('abc', 1, 1, '  '))), { value: 'abc', pos: 1 });
});

test('sttOnly_: sirf Cloudinary ka link, text trim karke', () => {
  let got = '';
  A.equal(g.sttOnly_('https://res.cloudinary.com/x/video/upload/a.webm', u => { got = u; return '  namaste  '; }), 'namaste');
  A.equal(got, 'https://res.cloudinary.com/x/video/upload/a.webm');
  A.throws(() => g.sttOnly_('https://evil.com/a.webm', () => 'x'), /link/);
  A.throws(() => g.sttOnly_('', () => 'x'), /link/);
});

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('✓', n); } catch (e) { fail++; console.log('✗', n, '\n ', e.message); } }
  console.log(fail ? `${fail} failed` : `all ${tests.length} passed`); process.exit(fail ? 1 : 0);
})();
