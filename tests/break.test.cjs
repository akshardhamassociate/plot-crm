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
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'lunch', from: '13:00' } }, true, '14:10'), 'close');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'visit', from: '13:00' } }, true, '14:10'), 'visitform');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'lunch' } }, false, '14:10'), '');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'lunch', from: '13:02' } }, true, '13:02'), '', 'abhi break dabaya, office se nikle bhi nahi — band mat karo (1:02–1:02 wala lunch)');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'visit', from: '13:02' } }, true, '13:09'), '', '10 min ke andar visit form bhi nahi');
  A.equal(c.brkOnSeen({ ...inRec, brk: { k: 'lunch', from: '13:02' } }, true, '13:12'), 'close', '10 min baad office me = wapas');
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

// ── Ghera (Kota office ke 250m ghere se bahar/andar — phone khud batata hai) ──
test('gheraIST: phone ka epoch ms → IST din + HH:MM', () => {
  A.deepEqual(P(c.gheraIST(Date.UTC(2026, 11, 28, 8, 5))), { date: '2026-12-28', t: '13:35' });
  A.deepEqual(P(c.gheraIST(Date.UTC(2026, 11, 28, 19, 0))), { date: '2026-12-29', t: '00:30' });   // raat 12:30 IST = agla din
});
test('gheraAway: bahar 1:35 se 2:50 — bina break = poore 75 min laal', () => {
  const r = { inTime: '10:00', ghera: [{ t: '13:35', e: 'exit' }, { t: '14:50', e: 'enter' }] };
  A.deepEqual(P(c.gheraAway(r, '17:00')), [{ from: '13:35', to: '14:50', k: 'out', mins: 75, free: 75 }]);
});
test('gheraAway: 10 min se chhota bahar (gate pe khade) gina nahi jata', () => {
  const r = { inTime: '10:00', ghera: [{ t: '12:00', e: 'exit' }, { t: '12:08', e: 'enter' }] };
  A.deepEqual(P(c.gheraAway(r, '17:00')), []);
});
test('gheraAway: lunch laga ke gaye — break ke andar ka time laal nahi, upar wala laal', () => {
  const r = { inTime: '10:00', ghera: [{ t: '13:00', e: 'exit' }, { t: '14:30', e: 'enter' }],
    breaks: [{ k: 'lunch', from: '13:00', to: '14:00', back: '14:30' }] };
  A.equal(c.gheraAway(r, '17:00')[0].free, 0);          // back 14:30 tak break hi tha
  const r2 = { inTime: '10:00', ghera: [{ t: '13:00', e: 'exit' }, { t: '14:30', e: 'enter' }],
    breaks: [{ k: 'lunch', from: '13:00', to: '14:00', back: '14:00' }] };
  A.equal(c.gheraAway(r2, '17:00')[0].free, 30);
  const r3 = { inTime: '10:00', ghera: [{ t: '13:00', e: 'exit' }], brk: { k: 'lunch', from: '13:10', to: '14:10' } };
  A.deepEqual(P(c.gheraAway(r3, '13:40')), [{ from: '13:00', to: '13:40', k: 'out', mins: 40, free: 10, now: true }]);   // abhi bhi bahar
});
test('gheraAway: punch-in se pehle / punch-out ke baad ka bahar nahi ginta', () => {
  const r = { inTime: '10:00', outTime: '18:00', ghera: [{ t: '09:30', e: 'exit' }, { t: '10:20', e: 'enter' }, { t: '17:45', e: 'exit' }] };
  A.deepEqual(P(c.gheraAway(r, '19:00')), [{ from: '10:00', to: '10:20', k: 'out', mins: 20, free: 20 }, { from: '17:45', to: '18:00', k: 'out', mins: 15, free: 15 }]);
});
test('gheraAway: location band — "on" (app khula) tak; bahar rehte band kiya to bahar hi ginta hai', () => {
  const r = { inTime: '10:00', ghera: [{ t: '14:10', e: 'off' }, { t: '15:05', e: 'on' }] };
  A.deepEqual(P(c.gheraAway(r, '17:00')), [{ from: '14:10', to: '15:05', k: 'off', mins: 55, free: 55 }]);
  const r2 = { inTime: '10:00', ghera: [{ t: '13:00', e: 'exit' }, { t: '13:20', e: 'off' }, { t: '14:00', e: 'on' }, { t: '14:30', e: 'enter' }] };
  A.deepEqual(P(c.gheraAway(r2, '17:00')), [{ from: '13:00', to: '14:30', k: 'out', mins: 90, free: 90 }]);
  A.deepEqual(P(c.gheraAway({ inTime: '10:00' }, '17:00')), []);
});
test('gheraAway: events kisi bhi order me aayein — time se sort', () => {
  const r = { inTime: '10:00', ghera: [{ t: '14:50', e: 'enter' }, { t: '13:35', e: 'exit' }] };
  A.equal(c.gheraAway(r, '17:00')[0].mins, 75);
});
test('gheraBack: break chal raha + uske baad ghere me aaye = wapsi ka asli time', () => {
  const b = { k: 'lunch', from: '13:00', to: '14:00' };
  A.equal(c.gheraBack({ brk: b, ghera: [{ t: '12:59', e: 'exit' }, { t: '14:12', e: 'enter' }] }), '14:12');
  A.equal(c.gheraBack({ brk: b, ghera: [{ t: '12:30', e: 'enter' }] }), '');     // break se pehle wala enter nahi
  A.equal(c.gheraBack({ brk: null, ghera: [{ t: '14:12', e: 'enter' }] }), '');
});

console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
