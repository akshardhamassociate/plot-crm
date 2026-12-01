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

/* Task 3 */
test('_aiWaUrl: 10-digit number → that chat, otherwise contact picker', () => {
  const c = ctx();
  A.equal(c._aiWaUrl('98290 12345', 'hi'), 'https://wa.me/919829012345?text=hi');
  A.equal(c._aiWaUrl('+91 98290-12345', 'a b'), 'https://wa.me/919829012345?text=a%20b');
  A.equal(c._aiWaUrl('123', 'hi'), 'https://wa.me/?text=hi');
});
test('_aiMarkSent: newest first, capped at 20, sets lastAiMsgDate', () => {
  const c = ctx(); const L = { aiMsgs: Array.from({ length: 20 }, (_, i) => ({ text: 'old' + i })) };
  c._aiMarkSent(L, 'naya', 'Rupesh');
  A.equal(L.aiMsgs.length, 20); A.equal(L.aiMsgs[0].text, 'naya'); A.equal(L.aiMsgs[0].by, 'Rupesh'); A.equal(L.lastAiMsgDate, '2026-12-01');
});
test('openAiDraft: STOP (optOut) lead → no gateway call, shows STOP text', async () => {
  let calls = 0, shown = '';
  const c = ctx({ fetch: async () => { calls++; return { json: async () => ({ ok: true, data: {} }) }; },
    leads: [{ id: 'L1', name: 'Ram', mobile: '9829012345', optOut: true }], modal: h => { shown = h; } });
  await c.openAiDraft('L1');
  A.equal(calls, 0); A.ok(shown.includes('Isne STOP bola hai — AI message nahi banega.'));
});

/* Task 4 */
test('_aiPostCall: nopick/think open the draft, others and STOP leads do not', () => {
  const opened = [];
  const c = ctx(); c.openAiDraft = (id, out) => opened.push(id + ':' + out);
  A.equal(c._aiPostCall({ id: 'L1' }, 'nopick'), true);
  A.equal(c._aiPostCall({ id: 'L1' }, 'think'), true);
  ['pos', 'no', '', undefined].forEach(o => A.equal(c._aiPostCall({ id: 'L1' }, o), false));
  A.equal(c._aiPostCall({ id: 'L2', optOut: true }, 'nopick'), false);
  A.deepEqual(opened, ['L1:nopick', 'L1:think']);
});

/* Task 5 */
const R = { summary: 'Interested hai', sentiment: 'positive', suggestedStatus: 'hot', nextDate: '2026-12-03', nextAction: 'Site visit', draft: 'Dhanyavaad' };
test('_aiReplyFollowUp: valid stage change, follow-up shape', () => {
  const c = ctx(); const fu = c._aiReplyFollowUp({ status: 'warm' }, R, 'Rupesh');
  A.equal(fu.prev, 'warm'); A.equal(fu.next, 'hot'); A.equal(fu.out, 'pos'); A.equal(fu.ai, true);
  A.equal(fu.purpose, 'WhatsApp reply'); A.equal(fu.response, 'Interested hai'); A.equal(fu.nextDate, '2026-12-03');
  A.equal(fu.nextAction, 'Site visit'); A.equal(fu.by, 'Rupesh'); A.equal(fu.date, '2026-12-01'); A.ok(fu.id);
});
test('_aiReplyFollowUp: invalid/empty stage keeps current; negative → no', () => {
  const c = ctx();
  A.equal(c._aiReplyFollowUp({ status: 'warm' }, Object.assign({}, R, { suggestedStatus: 'super' }), 'x').next, 'warm');
  A.equal(c._aiReplyFollowUp({ status: 'warm' }, Object.assign({}, R, { suggestedStatus: '' }), 'x').next, 'warm');
  A.equal(c._aiReplyFollowUp({ status: 'warm' }, Object.assign({}, R, { sentiment: 'negative' }), 'x').out, 'no');
  A.equal(c._aiReplyFollowUp({ status: 'warm' }, Object.assign({}, R, { sentiment: 'neutral' }), 'x').out, 'think');
});
test('_aiAnalyze: empty reply → inline error, no gateway call', async () => {
  let calls = 0;
  const els = { ai_reply: { value: '   ' }, ai_rerr: { textContent: '', style: {} }, ai_rres: { innerHTML: '' }, ai_rgo: { disabled: false, textContent: '' } };
  const c = ctx({ document: { getElementById: id => els[id] || null }, fetch: async () => { calls++; }, leads: [{ id: 'L1', name: 'Ram', status: 'warm' }] });
  await c._aiAnalyze('L1');
  A.equal(calls, 0); A.equal(els.ai_rerr.textContent, 'Customer ka reply paste karo.');
});
test('_aiAnalyze: reply over 3000 chars is sliced before sending', async () => {
  let body;
  const els = { ai_reply: { value: 'y'.repeat(4000) }, ai_rerr: { textContent: '', style: {} }, ai_rres: { innerHTML: '' }, ai_rgo: { disabled: false, textContent: '' } };
  const c = ctx({ document: { getElementById: id => els[id] || null }, IC: { wa: '' }, fmtDate: d => d,
    fetch: async (u, o) => { body = JSON.parse(o.body); return { json: async () => ({ ok: true, data: R }) }; },
    leads: [{ id: 'L1', name: 'Ram', status: 'warm', followUps: [] }] });
  await c._aiAnalyze('L1');
  A.equal(body.action, 'crm_reply_analyze'); A.equal(body.payload.reply.length, 3000);
  A.ok(els.ai_rres.innerHTML.includes('Interested hai'));
});

/* Final review fixes */
test('fix I1: reply with no next date keeps the existing future reminder', () => {
  const c = ctx();
  const L = { status: 'warm', followUps: [{ nextDate: '2026-12-05', nextAction: 'Call karna' }] };
  const fu = c._aiReplyFollowUp(L, Object.assign({}, R, { nextDate: '', nextAction: '' }), 'x');
  A.equal(fu.nextDate, '2026-12-05'); A.equal(fu.nextAction, 'Call karna');
  const old = { status: 'warm', followUps: [{ nextDate: '2026-11-20', nextAction: 'purana' }] };
  A.equal(c._aiReplyFollowUp(old, Object.assign({}, R, { nextDate: '' }), 'x').nextDate, '');
  A.equal(c._aiReplyFollowUp(L, R, 'x').nextDate, '2026-12-03');   // AI date wins when given
});
test('fix I2: merging duplicates keeps STOP and rishta fields', () => {
  const c = ctx();
  const keep = { relNotes: 'mera note' }, rest = [{ optOut: true, contactType: 'Agent/Partner', relNotes: 'doosra', personalDates: '26 Jan', lastAiMsgDate: '2026-11-30' }];
  c._aiMergeRel(keep, rest);
  A.equal(keep.optOut, true); A.equal(keep.contactType, 'Agent/Partner'); A.equal(keep.relNotes, 'mera note');
  A.equal(keep.personalDates, '26 Jan'); A.equal(keep.lastAiMsgDate, '2026-11-30');
});
test('fix I4: post-call popup does not call AI until the user taps', async () => {
  let calls = 0;
  const c = ctx({ fetch: async () => { calls++; return { json: async () => ({ ok: true, data: {} }) }; },
    leads: [{ id: 'L1', name: 'Ram', status: 'warm' }], modal: () => {}, document: { getElementById: () => null } });
  await c.openAiDraft('L1', 'nopick');
  A.equal(calls, 0);
});

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n     ', e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
