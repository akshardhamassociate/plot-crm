// Saathi: naam milana (index.html "// ── FUZZY ──") + prompt / LLM body (Code.gs "// ── SAATHI ──").  Run: node tests/saathi.test.cjs
const fs = require('fs'), vm = require('vm'), path = require('path'), A = require('assert');
const slice = (f, tag) => { const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), a = s.indexOf('// ── ' + tag + ' ──'), b = s.indexOf('// ── /' + tag + ' ──');
  if (a < 0 || b < 0) throw new Error(tag + ' block markers not found in ' + f); return s.slice(a, b); };
const c = { console, String, Math, Array, JSON }; vm.createContext(c); vm.runInContext(slice('index.html', 'FUZZY'), c);
const g = { console, String, JSON, Date, Utilities: { formatDate: () => '2026-12-29, Tuesday', sleep: () => {} }, OPENAI_URL: 'https://llm.test' }; vm.createContext(g); vm.runInContext(slice('Code.gs', 'SAATHI'), g);
const J = x => JSON.parse(JSON.stringify(x));

const tests = []; const test = (n, f) => tests.push([n, f]);

test('fzKey: ji / bhai hatao, h, double akshar, aakhri a, v=b', () => {
  A.equal(c.fzKey('Shaffat Ji'), 'safat');
  A.equal(c.fzKey('Ramesh bhai'), 'rames');
  A.equal(c.fzKey('Ramesha'), 'rames');
  A.equal(c.fzKey('Suneel'), c.fzKey('Sunil'));
  A.equal(c.fzKey('Vikram'), c.fzKey('Bikram'));
  A.equal(c.fzKey('ji'), '');
});
test('fzScore: 2 = pakka, 1 = ek akshar idhar-udhar, 0 = alag naam', () => {
  A.equal(c.fzScore('ramesh', 'Ramesh Meena'), 2);
  A.equal(c.fzScore('suneel ji', 'Sunil Pankaj Ji'), 2);
  A.equal(c.fzScore('vikram', 'Bikram Gurjar'), 2);
  A.equal(c.fzScore('mahendar', 'Mahendra Singh'), 1);
  A.equal(c.fzScore('ramesh', 'Suresh'), 0);
  A.equal(c.fzScore('ramesh meena', 'Ramesh Gurjar'), 0, 'har bola hua shabd milna chahiye');
  A.equal(c.fzScore('', 'Ramesh'), 0);
});
test('fzBest: team ka sabse sahi naam, na mile to khaali', () => {
  const T = ['Sunil Pankaj Ji', 'Krishan Ji', 'Kamana ji', 'Shaffat Ji'];
  A.equal(c.fzBest('suneel', T), 'Sunil Pankaj Ji');
  A.equal(c.fzBest('krisan', T), 'Krishan Ji');
  A.equal(c.fzBest('kamna', T), 'Kamana ji');
  A.equal(c.fzBest('xyz', T), '');
});
test('fzLeads: seedha milna pehle, phir mobile, phir milta-julta (shayad); 8 tak', () => {
  const L = [
    { id: '1', name: 'Mahendra Singh', mobile: '9876500001', colony: 'Green Park' },
    { id: '2', name: 'Mahendar Meena', mobile: '9876500002', colony: '' },
    { id: '3', name: 'Suresh', mobile: '9876500003', colony: 'Ram Nagar' },
  ];
  A.deepEqual(J(c.fzLeads('mahendar', L).map(x => [x.L.id, x.how])), [['2', 'pakka'], ['1', 'shayad']]);
  A.deepEqual(J(c.fzLeads('500003', L).map(x => [x.L.id, x.how])), [['3', 'pakka']]);
  A.deepEqual(J(c.fzLeads('green park', L).map(x => x.L.id)), ['1']);
  A.deepEqual(J(c.fzLeads('raam nagar', L).map(x => [x.L.id, x.how])), [['3', 'shayad']]);
  const many = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, name: 'Ramesh ' + i, mobile: '', colony: '' }));
  A.equal(c.fzLeads('ramesh', many).length, 8);
  A.equal(c.fzLeads('', L).length, 0);
});

test('agTimeLine: kis step me kitna time', () => {
  A.equal(c.agTimeLine({ t0: 0, stt: 1100, llm: 2400, tts: 900, n: 2 }, 6200), '⏱ 6.2 sec · sun 1.1 · soch 2.4 (2 baar) · bol 0.9 · baaki 1.8');
  A.equal(c.agTimeLine({ t0: 0, stt: 0, llm: 1000, tts: 500, n: 1 }, 2000), '⏱ 2.0 sec · soch 1.0 · bol 0.5 · baaki 0.5');
});
test('thought_signature: Gemini ka signature tool call ke saath aage-peeche jaye (warna doosri call 400)', () => {
  const sig = { google: { thought_signature: 'SIG123' } };
  const tc = J(g._agTc({ id: 'c1', type: 'function', function: { name: 'list_leads', arguments: '{"kind":"due_today"}' }, extra_content: sig }));
  A.deepEqual(tc, { id: 'c1', name: 'list_leads', args: '{"kind":"due_today"}', extra: sig });
  A.deepEqual(J(g._agTc({ id: 'c2', function: { name: 'x' } })), { id: 'c2', name: 'x', args: '{}' }, 'signature na ho to field hi nahi');
  const m = J(c.agTcMsg([tc]));
  A.deepEqual(m, { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'list_leads', arguments: '{"kind":"due_today"}' }, extra_content: sig }] });
  const back = J(g._agentSan([{ role: 'user', content: 'hi' }, m, { role: 'tool', tool_call_id: 'c1', content: '{}' }]));
  A.deepEqual(back[1].tool_calls[0].extra_content, sig, '_agentSan signature na giraye');
  A.equal(J(g._agentSan([m]))[0].tool_calls[0].extra_content.google.thought_signature, 'SIG123');
  const old = J(g._agentSan([{ role: 'assistant', content: '', tool_calls: [{ id: 'z', function: { name: 'my_plate', arguments: '{}' } }] }]));
  A.equal(old[0].tool_calls[0].extra_content.google.thought_signature, 'skip_thought_signature_validator', 'purani save chat (bina signature) bhi chale');
});
test('agPlateFor: Admin ke liye kisi ki bhi plate — naam thoda alag bola ho tab bhi', () => {
  const ts = [
    { id: '1', person: 'Bhavesh ji', task: 'HR policy', support: '' },
    { id: '2', person: 'Luv ji', task: 'Video', support: 'Bhavesh ji' },
    { id: '3', person: 'Raghavendra ji', task: 'Sales plan', support: '' },
  ];
  let r = J(c.agPlateFor(ts, 'bhavesh'));
  A.equal(r.name, 'Bhavesh ji'); A.deepEqual(r.tasks.map(t => t.id), ['1', '2'], 'apne + jisme support hai');
  A.equal(J(c.agPlateFor(ts, 'Ragvendra')).name, 'Raghavendra ji');
  r = J(c.agPlateFor(ts, 'Zeba')); A.equal(r.name, ''); A.equal(r.tasks.length, 0);
});
test('my_plate tool me name ka option (doosre ki plate)', () => {
  const t = g._agentTools().find(x => x.function.name === 'my_plate');
  A.ok(t.function.parameters.properties.name, 'name param');
});
test('agFit: bada tool result beech se na kate — poori lines hataye, JSON sahi rahe, "more" bataye', () => {
  const o = { name: 'Bhavesh ji', tasks: Array.from({ length: 30 }, (_, i) => ({ id: 'T' + i, task: 'x'.repeat(120) })) };
  const s = c.agFit(o, 2500);
  A.ok(s.length <= 2500, 'limit ke andar');
  const j = JSON.parse(s);                       // kata hua JSON yahan fail hota
  A.equal(j.name, 'Bhavesh ji'); A.ok(j.tasks.length > 5 && j.tasks.length < 30); A.equal(j.more, 30 - j.tasks.length);
  const arr = JSON.parse(c.agFit(Array.from({ length: 50 }, (_, i) => ({ n: 'lead ' + i, x: 'y'.repeat(80) })), 2500));
  A.ok(Array.isArray(arr) && arr.length < 50, 'array result bhi');
  A.equal(c.agFit({ ok: 1 }, 2500), '{"ok":1}', 'chhota waisa hi');
  const hi = JSON.parse(c.agFit({ stories: Array.from({ length: 10 }, (_, i) => ({ id: 's' + i, title: 'विनायक रेजीडेंसी में बदलाव की कहानी' })) }, 2500));
  A.ok(encodeURIComponent(JSON.stringify(hi)).length <= 2500, 'Devanagari: URL me jitna jaata hai utna naapo');
});
test('story tools Saathi ke paas (dhoondhna + nayi banana)', () => {
  const n = g._agentTools().map(x => x.function.name);
  A.ok(n.includes('story_find') && n.includes('story_draft'));
  const d = g._agentTools().find(x => x.function.name === 'story_draft').function.parameters;
  A.deepEqual(d.required, ['situation']);
});
test('_llmBody: 2.5 flash par sochna band (tez), purane model par nahi bhejo', () => {
  const m = [{ role: 'user', content: 'hi' }];
  const a = g._llmBody('gemini-2.5-flash', m, false, 'none');
  A.equal(a.reasoning_effort, 'none'); A.ok(a.tools && a.tools.length > 5); A.equal(a.tool_choice, 'auto');
  A.equal(g._llmBody('gemini-2.0-flash', m, false, 'none').reasoning_effort, undefined);
  A.equal(g._llmBody('gemini-2.5-flash', m, false).reasoning_effort, undefined, 'My Plate audit ka sochna waisa hi');
  A.equal(g._llmBody('gemini-2.5-flash', m, true, 'none').tools, undefined);
});
test('_openaiTools: busy (503) ya band model (404) par agla backup; 400 par seedha error', () => {
  const run = codes => { const sent = []; g.UrlFetchApp = { fetch: (u, o) => { const b = JSON.parse(o.payload); sent.push(b.model);
      const code = codes.shift(); return { getResponseCode: () => code, getContentText: () => code === 200 ? '{"ok":1}' : 'err' + code }; } };
    let out; try { out = g._openaiTools('k', [], true); } catch (e) { out = e.message; } return { out, sent }; };
  let r = run([503, 503, 200]);
  A.deepEqual(r.sent, ['gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-flash-latest']); A.equal(r.out.ok, 1);
  r = run([404, 200]); A.deepEqual(r.sent, ['gemini-2.5-flash', 'gemini-flash-latest']); A.equal(r.out.ok, 1);
  r = run([503, 503, 404, 200]); A.equal(r.sent[3], 'gemini-2.5-flash-lite'); A.equal(r.out.ok, 1);
  r = run([400]); A.deepEqual(r.sent, ['gemini-2.5-flash']); A.match(r.out, /LLM 400/);
  A.ok(!g.SAATHI_MODELS.includes('gemini-2.0-flash'), 'band ho chuka model list me nahi');
});
test('_agentSystem: gaon ki boli, andaza + ek sawal, naam Roman me, kaam ka hisaab', () => {
  const s = g._agentSystem();
  ['boli', 'andaza', 'Roman', 'shayad', 'bigha', 'Udaharan'].forEach(w => A.ok(s.includes(w), w));
  A.ok(!/app se bahar ki hai to politely bol do/.test(s), 'purana "bahar ki baat mana" wala tight rule hata');
});
test('SAATHI_BOLI: test ke liye kam se kam 15 gaon wale vaakya', () => {
  A.ok(g.SAATHI_BOLI.length >= 15);
  g.SAATHI_BOLI.forEach(x => { A.ok(x.say && x.want, JSON.stringify(x)); });
});

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('✓', n); } catch (e) { fail++; console.log('✗', n, '\n ', e.message); } }
  console.log(fail ? `${fail} failed` : `all ${tests.length} passed`); process.exit(fail ? 1 : 0);
})();
