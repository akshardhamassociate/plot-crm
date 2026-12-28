// Attendance Break — index.html "BREAK" block (pure niyam; app aur brk-reminder.js dono yahi chalate hain).  Run: node tests/break.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cut = (src, s, e) => { const i = src.indexOf(s), j = src.indexOf(e, i); if (i < 0 || j < 0) throw new Error('marker missing: ' + s); return src.slice(i, j); };
const c = {}; vm.createContext(c); vm.runInContext(cut(html, '// ── BREAK ──', '// ── /BREAK ──'), c);
const P = x => JSON.parse(JSON.stringify(x));
let fails = 0; const test = (n, f) => { try { f(); console.log('✓', n); } catch (e) { fails++; console.log('✗', n, '\n ', e.message); } };

test('brkStart: Lunch = abhi se 1 ghanta; Custom / Site Visit = aadmi ka diya wapsi time', () => {
  A.deepEqual(P(c.brkStart('lunch', '13:05')), { k: 'lunch', from: '13:05', to: '14:05' });
  A.deepEqual(P(c.brkStart('custom', '13:00', '16:00')), { k: 'custom', from: '13:00', to: '16:00' });
  A.deepEqual(P(c.brkStart('visit', '11:30', '13:15')), { k: 'visit', from: '11:30', to: '13:15' });
});
test('brkStart: wapsi time khaali / beeta hua / 10 ghante se zyada = error', () => {
  A.ok(c.brkStart('custom', '13:00', '').err);
  A.ok(c.brkStart('custom', '13:00', '12:30').err);
  A.ok(c.brkStart('visit', '08:00', '19:30').err);
  A.ok(c.brkStart('chai', '13:00', '14:00').err);
});
test('brkClose: late minute ginta hai; Site Visit ka haal saath jaata hai', () => {
  A.deepEqual(P(c.brkClose({ k: 'lunch', from: '13:05', to: '14:05' }, '14:40', 'office')), { k: 'lunch', from: '13:05', to: '14:05', back: '14:40', over: 35, how: 'office' });
  A.deepEqual(P(c.brkClose({ k: 'lunch', from: '13:05', to: '14:05' }, '14:00', 'office')).over, 0);
  A.deepEqual(P(c.brkClose({ k: 'visit', from: '11:00', to: '13:00' }, '12:50', 'office', { who: 'Sharma ji', res: 'Soch rahe hain', note: '' })),
    { k: 'visit', from: '11:00', to: '13:00', back: '12:50', over: 0, how: 'office', who: 'Sharma ji', res: 'Soch rahe hain' });
});
test('brkClose eod: wapas nahi aaye — back khaali, noReturn laal nishaan', () => {
  A.deepEqual(P(c.brkClose({ k: 'lunch', from: '13:05', to: '14:05' }, '19:00', 'eod')), { k: 'lunch', from: '13:05', to: '14:05', back: '', over: 0, how: 'eod', noReturn: true });
});
test('brkLive: chal raha / time se upar / lunch ke baad wapas nahi aaye / kuch nahi', () => {
  const r = { brk: { k: 'lunch', from: '13:05', to: '14:05' } };
  A.deepEqual(P(c.brkLive(r, '13:50')), { k: 'brk', b: r.brk, left: 15, over: 0 });
  A.deepEqual(P(c.brkLive(r, '14:30')), { k: 'over', b: r.brk, left: -25, over: 25 });
  A.equal(c.brkLive({ breaks: [{ k: 'lunch', noReturn: true }] }, '19:10').k, 'noret');
  A.equal(c.brkLive({ breaks: [{ k: 'lunch', back: '14:00' }] }, '15:00').k, '');
  A.equal(c.brkLive(null, '15:00').k, '');
});
test('brkDue (server): time nikla = ek hi baar yaad-dihani; 7 baje ya pichhla din = band', () => {
  const b = { k: 'lunch', from: '13:05', to: '14:05' };
  A.equal(c.brkDue({ date: '2026-12-26', brk: b }, '2026-12-26', '14:00'), '');
  A.equal(c.brkDue({ date: '2026-12-26', brk: b }, '2026-12-26', '14:10'), 'remind');
  A.equal(c.brkDue({ date: '2026-12-26', brk: { ...b, reminded: true } }, '2026-12-26', '14:40'), '');
  A.equal(c.brkDue({ date: '2026-12-26', brk: b }, '2026-12-26', '19:00'), 'eod');
  A.equal(c.brkDue({ date: '2026-12-25', brk: b }, '2026-12-26', '10:00'), 'eod');
  A.equal(c.brkDue({ date: '2026-12-26' }, '2026-12-26', '15:00'), '');
});
test('brkOnSeen: app khulne par — office me = break band (visit = form), bahar + break nahi = poochho', () => {
  const inRec = { inTime: '10:05' };
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'lunch' } }, true, '14:10'), 'close');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'visit' } }, true, '14:10'), 'visitform');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'lunch' } }, false, '14:10'), '');
  A.equal(c.brkOnSeen(inRec, false, '15:00'), 'nudge');
  A.equal(c.brkOnSeen(inRec, true, '15:00'), '');
  A.equal(c.brkOnSeen(inRec, false, '09:30'), '', 'office time se pehle nahi');
  A.equal(c.brkOnSeen(inRec, false, '18:45'), '', '6:30 ke baad nahi');
  A.equal(c.brkOnSeen({ ...inRec, outTime: '18:00' }, false, '15:00'), '', 'punch out ho gaya');
  A.equal(c.brkOnSeen({}, false, '15:00'), '', 'punch in hi nahi');
});
test('brkVisitErr: kisko visit + kya hua dono zaroori', () => {
  A.ok(c.brkVisitErr({ who: '', res: 'Soch rahe hain' }));
  A.ok(c.brkVisitErr({ who: 'Sharma ji', res: '' }));
  A.equal(c.brkVisitErr({ who: 'Sharma ji', res: 'Deal pakki' }), '');
});
test('brkWaText: WhatsApp yaad-dihani Hindi me, wapsi time ke saath', () => {
  const t = c.brkWaText('Bhavesh', { k: 'lunch', from: '13:05', to: '14:05' });
  A.ok(/लंच/.test(t) && /2:05/.test(t), t);
});
test('brkFmt: 14:05 → 2:05 PM', () => { A.equal(c.brkFmt('14:05'), '2:05 PM'); A.equal(c.brkFmt('09:30'), '9:30 AM'); A.equal(c.brkFmt('12:10'), '12:10 PM'); });

test('agBreakWho (Saathi): kaun late, kaun break par, kaun wapas nahi aaya', () => {
  const rows = [
    { name: 'Luv', inTime: '10:00', brk: { k: 'lunch', from: '13:00', to: '14:00' } },
    { name: 'Rupesh Ji', inTime: '10:00', brk: { k: 'visit', from: '13:00', to: '16:00' } },
    { name: 'Kamana ji', inTime: '10:00', brk: null, breaks: [{ k: 'lunch', noReturn: true }] },
    { name: 'Ankush', inTime: '10:00', brk: null, breaks: [{ k: 'lunch', over: 0 }] }];
  A.deepEqual(P(c.agBreakWho(rows, '14:20')), {
    late: [{ name: 'Luv', break: 'Lunch', tak: '2:00 PM', minLate: 20 }],
    onBreak: [{ name: 'Rupesh Ji', break: 'Site Visit', tak: '4:00 PM', minLeft: 100 }],
    noReturn: ['Kamana ji'] });
});

console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
