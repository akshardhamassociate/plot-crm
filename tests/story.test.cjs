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
    _aiCall: async () => { throw new Error('no ai in test'); }, _postServer: () => {}, modal: () => {}, route: { view: 'stories' }, fmtDate: d => d, uid: () => 'u1', IC: { wa: '' }
  }, extra || {});
  c.__els = els;
  vm.createContext(c); vm.runInContext(src + ';this.story=story;this.STORY_CTA=STORY_CTA;', c); return c;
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
  A.equal(c._storyValidate({ situation: 'x', goal: ' ' }), 'CTA likho — kahani ke ant mein kya karne ko kahein.');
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
  A.equal(calls, 0); A.equal(c.story.genErr, 'CTA likho — kahani ke ant mein kya karne ko kahein.');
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
  A.equal(c._storyCan('addVideo', ap, me, false), true); A.equal(c._storyCan('addVideo', ap, 'other@x.com', false), false); A.equal(c._storyCan('addVideo', ap, boss, true), true);
});
test('NotebookLM: story text has only the story; prompt has Hindi and no-new-facts; format follows length', () => {
  const c = ctx(), st = { title: 'सूत्रधार', text: 'एक बार की बात है', length: '5m', audience: 'agent' };
  A.equal(c._storyNotebookText(st), 'सूत्रधार\n\nएक बार की बात है');
  const p = c._storyVideoPrompt(st);
  A.ok(p.includes('Hindi') && p.includes('Agent') && !p.includes('एक बार की बात है'));
  A.equal(c._storyVideoFormat(st), 'Explainer'); A.equal(c._storyVideoFormat({ length: '1m' }), 'Short');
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

/* Final review fixes */
function dbStub(fresh, writes) {
  const ref = { id: 'x', get: async () => ({ exists: !!fresh, data: () => fresh }), set: async (d) => writes.push(d) };
  return { collection: () => ({ doc: id => Object.assign({}, ref, { id }) }),
    runTransaction: async fn => fn({ get: async r => r.get(), set: (r, d) => writes.push(d) }) };
}
test('fix C1: typed text syncs to state (oninput) and busy disables the button', () => {
  const c = ctx(); c.story.tab = 'make';
  const h = c.storiesHTML();
  ['story.form.situation=this.value', 'story.form.goal=this.value', 'story.form.incident=this.value'].forEach(k => A.ok(h.includes(k), 'oninput ' + k));
  c.story.busy = true; A.ok(/id="st_go"[^>]*disabled/.test(c.storiesHTML()), 'busy → disabled');
  c.story.busy = false; c.story.res = { title: 'T', story: 'S', form: {} };
  const r = c.storiesHTML(); A.ok(r.includes('story.res.title=this.value') && r.includes('story.res.story=this.value'), 'result edits sync');
});
test('fix C1: generate result lands in state (not detached DOM), sets editId, 150s timeout', async () => {
  let ms; const c = ctx({ _aiCall: async (a, p, t) => { ms = t; return { title: 'T', story: 'S' }; } });
  await c._storyGenerate({ audience: 'customer', situation: 's', goal: 'g', length: '10m', style: 'emotional' });
  A.equal(c.story.res.title, 'T'); A.equal(c.story.busy, false); A.ok(c.story.editId, 'editId set → no duplicate on double save');
  A.ok(ms >= 150000, 'timeout >= 150s');
  const c2 = ctx({ _aiCall: async () => { throw new Error('AI busy'); } });
  await c2._storyGenerate({ situation: 's', goal: 'g' }); A.equal(c2.story.genErr, 'AI busy'); A.equal(c2.story.busy, false);
});
test('fix C1/M6: double save uses one id', async () => {
  const ids = []; const c = ctx({ db: { collection: () => ({ doc: id => ({ set: async () => { ids.push(id); } }) }) }, uid: (() => { let n = 0; return () => 'id' + (++n); })() });
  c.story.res = { title: 'T', story: 'S', form: {} }; c.story.editId = 'fixed1';
  await Promise.all([c._storySave('draft'), c._storySave('draft')]);
  A.ok(ids.every(x => x === 'fixed1'), 'same id: ' + ids.join(','));
});
test('fix I2: stale UI cannot roll back an approved story', async () => {
  const writes = []; const c = ctx({ db: dbStub({ status: 'approved', createdBy: 'rupesh@x.com' }, writes) });
  c.story.list = [{ id: 's1', status: 'draft', createdBy: 'rupesh@x.com', title: 't', text: 'x' }];
  await c._storyUpdate('s1', 'review');
  A.equal(writes.length, 0, 'no write'); A.ok(c.__els.so_err.textContent.includes('badal chuki'), 'stale message');
});
test('fix I2: fresh state allows the write', async () => {
  const writes = []; const c = ctx({ db: dbStub({ status: 'draft', createdBy: 'rupesh@x.com' }, writes) });
  c.story.list = [{ id: 's1', status: 'draft', createdBy: 'rupesh@x.com', title: 't', text: 'x' }];
  await c._storyUpdate('s1', 'review'); A.equal(writes.length, 1); A.equal(writes[0].status, 'review');
});
test('fix I3: unsafe videoUrl is never rendered as a link', () => {
  let shown = ''; const c = ctx({ modal: h => { shown = h; }, IC: { wa: '' } });
  const bad = { id: 's9', status: 'video', title: 't', text: 'x', videoUrl: 'javascript:alert(1)' };
  c.story.list = [bad];
  A.ok(!c._stLibCard(bad).includes('javascript:'), 'lib card'); c.openStory('s9'); A.ok(!shown.includes('javascript:'), 'modal');
});
test('fix M9: huddle-only users can open Story Maker', () => {
  A.ok(/isHuddleOnly\(\) && !\[[^\]]*'stories'/.test(html), "'stories' in huddle-only allow-list");
});

/* Ext: desired line + Diagnosis sudhaaro */
test('ext: result card shows desired line and refine box', () => {
  const c = ctx();
  const h = c._storyResHTML({ title: 'T', story: 'S', diagnosis: { current: 'c', desired: 'Bharosa', barrier: 'b', strategy: 's' }, form: {} });
  A.ok(h.includes('Kahan tak le jaana hai') && h.includes('Bharosa'), 'desired'); A.ok(h.includes('id="st_fb"') && h.includes('_storyRefine()'), 'refine box');
});
test('ext: _storyRefine empty feedback → error, no call; with feedback sends feedback + prevDiagnosis', async () => {
  let body = null; const c = ctx({ _aiCall: async (a, p) => { body = p; return { title: 'T2', story: 'S2', diagnosis: {} }; } });
  c.story.res = { title: 'T', story: 'S', diagnosis: { current: 'c'.repeat(800), barrier: 'b' }, form: { audience: 'customer', situation: 's', goal: 'g', length: '1m', style: 'emotional' } };
  c.__els.st_fb = { value: '  ' }; await c._storyRefine();
  A.equal(body, null); A.equal(c.story.genErr, 'Kya sudhaarna hai, likho.');
  c.__els.st_fb = { value: 'Paperwork ka dar dikhao' }; await c._storyRefine();
  A.equal(body.feedback, 'Paperwork ka dar dikhao'); A.equal(body.prevDiagnosis.barrier, 'b'); A.ok(body.prevDiagnosis.current.length <= 500);
  A.equal(c.story.res.title, 'T2');
});

/* Sheet mirror */
test('sheet: _storySave mirrors the saved story to story_log', async () => {
  const calls = []; const c = ctx({ _aiCall: async (a, p) => { calls.push([a, p]); return {}; },
    db: { collection: () => ({ doc: id => ({ set: async () => {} }) }) }, storiesLoad: async () => {} });
  c.story.res = { title: 'T', story: 'S', form: { audience: 'agent' } }; c.story.editId = 'id9';
  await c._storySave('review');
  const l = calls.find(x => x[0] === 'story_log'); A.ok(l, 'story_log called');
  A.equal(l[1].story.id, 'id9'); A.equal(l[1].story.status, 'review'); A.equal(l[1].story.title, 'T');
});
test('sheet: approve/video writes mirror the updated story', async () => {
  const calls = [], writes = [];
  const c = ctx({ _aiCall: async (a, p) => { calls.push([a, p]); return {}; }, db: dbStub({ status: 'approved', createdBy: 'x', assignee: 'rupesh@x.com' }, writes) });
  c.story.list = [{ id: 's1', status: 'approved', createdBy: 'x', assignee: 'rupesh@x.com', title: 't', text: 'x' }];
  c.__els.so_vid = { value: 'https://youtu.be/v' };
  await c._storyAddVideo('s1');
  const l = calls.find(x => x[0] === 'story_log'); A.ok(l, 'story_log called');
  A.equal(l[1].story.id, 's1'); A.equal(l[1].story.status, 'video'); A.equal(l[1].story.videoUrl, 'https://youtu.be/v');
});

/* Meeting 2 */
test('tags: clean, case-insensitive unique, max 8', () => {
  const c = ctx();
  A.equal(c._storyTags('Site visit, #bharosa ,, site VISIT').join('|'), 'Site visit|bharosa');
  A.equal(c._storyTags('1,2,3,4,5,6,7,8,9,10').length, 8); A.equal(c._storyTags('').length, 0);
});
test('tag counts: most used first, case merged, bad tags ignored', () => {
  const c = ctx(); const r = c._storyTagCounts([{ tags: ['Bharosa', 'daam'] }, { tags: ['bharosa'] }, { tags: 'oops' }, {}]);
  A.equal(r.map(x => x.join(':')).join('|'), 'Bharosa:2|daam:1');
});
test('payload: own draft and known tags go to AI only when present', () => {
  const c = ctx(), f = { audience: 'team', situation: 's', goal: 'g', length: '1m', style: 'compare', draft: ' mera draft ' };
  const p = c._storyPayload(f, [], ['daam']); A.equal(p.draft, 'mera draft'); A.equal(p.knownTags.join(), 'daam');
  const q = c._storyPayload(Object.assign({}, f, { draft: ' ' }), []); A.ok(!('draft' in q) && !('knownTags' in q));
});
test('tag permission: admin or creator, even after the video is ready', () => {
  const c = ctx(), v = { status: 'video', createdBy: 'rupesh@x.com' };
  A.equal(c._storyCan('tag', v, 'rupesh@x.com', false), true); A.equal(c._storyCan('tag', v, 'x@x.com', true), true); A.equal(c._storyCan('tag', v, 'x@x.com', false), false);
});
test('saving tags on a ready video writes only tags', async () => {
  const writes = []; const fresh = { status: 'video', createdBy: 'rupesh@x.com' };
  const c = ctx({ db: dbStub(fresh, writes) }); c.document.getElementById = id => id === 'so_tags' ? { value: 'daam, bharosa' } : (id === 'so_title' || id === 'so_text') ? null : { style: {} };
  c.story.list = [Object.assign({ id: 's1', title: 't', text: 'x' }, fresh)];
  await c._storySaveTags('s1');
  A.equal(writes.length, 1); A.equal(writes[0].tags.join(), 'daam,bharosa'); A.ok(!('text' in writes[0]) && !('status' in writes[0]));
});
test('library shows tag filter chips from ready videos only', () => {
  const c = ctx(); c.story.tab = 'lib'; c.story.loaded = true;
  c.story.list = [{ id: 'a', status: 'video', title: 'A', tags: ['daam'] }, { id: 'b', status: 'draft', title: 'B', tags: ['chhupa'] }];
  const h = c.storiesHTML(); A.ok(h.includes('data-t="daam"')); A.ok(!h.includes('chhupa'));
});

/* Meeting 3 */
test('template: purpose goes to AI; CTA starts with the audience default and follows audience changes until edited', () => {
  const c = ctx();
  A.equal(c.story.form.goal, c.STORY_CTA.customer);
  c.__els.st_goal = { value: c.STORY_CTA.customer }; c._stPick('audience', 'agent'); A.equal(c.story.form.goal, c.STORY_CTA.agent);
  c.__els.st_goal.value = 'Mera apna CTA'; c._stPick('audience', 'vendor'); A.equal(c.story.form.goal, 'Mera apna CTA');
  A.equal(c._storyPayload({ audience: 'team', purpose: ' Taalna chhudana ', situation: 's', goal: 'g', length: '1m', style: 'compare' }, []).purpose, 'Taalna chhudana');
  A.ok(!('purpose' in c._storyPayload({ audience: 'team', purpose: ' ', situation: 's', goal: 'g' }, [])));
  ['customer', 'agent', 'colonizer', 'sarpanch', 'team', 'vendor'].forEach(k => A.ok(c.STORY_CTA[k], 'default CTA for ' + k));
});
test('make form shows the 3-line template in order: purpose, situation, CTA', () => {
  const c = ctx(); c.story.tab = 'make'; const h = c.storiesHTML();
  const a = h.indexOf('id="st_purpose"'), b = h.indexOf('id="st_situation"'), d = h.indexOf('id="st_goal"');
  A.ok(a > 0 && a < b && b < d, 'order'); A.ok(h.includes('story.form.purpose=this.value'));
});
test('video prompt asks NotebookLM to keep the purpose line, moral and CTA', () => {
  const p = ctx()._storyVideoPrompt({ audience: 'customer' }); A.ok(p.includes('uddeshya') && p.includes('seekh') && p.includes('CTA'));
});

/* ── Colony ↔ shehar ki galti + kisne banayi ── */
test('STORY_PLACES: same list in app and AI Gateway', () => {
  const gs = fs.readFileSync(path.join(__dirname, '..', 'ai-gateway', 'Code.gs'), 'utf8');
  const g = {}; vm.createContext(g); vm.runInContext(gs.slice(gs.indexOf('const STORY_PLACES'), gs.indexOf('];', gs.indexOf('const STORY_PLACES')) + 2) + ';this.P=STORY_PLACES;', g);
  const c = ctx(); vm.runInContext('this.P=STORY_PLACES', c);
  A.deepEqual(JSON.parse(JSON.stringify(c.P)), JSON.parse(JSON.stringify(g.P)));
  const tv = c.P.find(x => x.colony === 'Tejas Vihar'), vr = c.P.find(x => x.colony === 'Vinayak Residency');
  A.equal(tv.town, 'Sarola'); A.equal(vr.town, 'Jhalawar');
  A.equal(c.P.find(x => x.colony === 'Gopal Vihar').town, 'Khanpur'); A.equal(c.P.find(x => x.colony === 'New Dwarika Nagar').town, 'Khanpur');
  A.equal(JSON.parse(JSON.stringify(c.storyPlaceWarn('गोपाल विहार, झालावाड़'))).length, 1);
});
test('storyPlaceWarn: colony next to the wrong town is flagged, right town is fine', () => {
  const c = ctx(), w = t => JSON.parse(JSON.stringify(c.storyPlaceWarn(t)));
  A.equal(w('गौरव ने तेजस विहार, झालावाड़ में प्लॉट लिया').length, 1);
  A.match(w('गौरव ने तेजस विहार, झालावाड़ में प्लॉट लिया')[0], /Sarola/);
  A.equal(w('झालावाड़ की तेजस विहार कॉलोनी').length, 1, 'town before colony');
  A.equal(w('Tejas Vihar in Jhalawar').length, 1, 'English too');
  A.deepEqual(w('विनायक रेजीडेंसी, झालावाड़ में सुंदर प्लॉट। सरोला के तेजस विहार में भी।'), []);
  A.deepEqual(w(''), []);
});
test('_storyPayload: sends the chosen colony only when it is one of ours', () => {
  const c = ctx();
  A.equal(c._storyPayload({ audience: 'customer', situation: 's', goal: 'g', colony: 'Tejas Vihar' }, [], []).colony, 'Tejas Vihar');
  A.equal(c._storyPayload({ audience: 'customer', situation: 's', goal: 'g', colony: '' }, [], []).colony, undefined);
});
test('storyMaker + storyByPerson: who made stories — everyone listed, 0 too', () => {
  const c = ctx();
  A.equal(c.storyMaker({ createdByName: 'Luv', createdBy: 'x@y' }), 'Luv');
  A.equal(c.storyMaker({ createdBy: 'bhaveshakd3@gmail.com' }), 'Bhavesh');
  A.equal(c.storyMaker({ createdBy: 'akd.raghav@gmail.com' }), 'akd.raghav');
  const r = JSON.parse(JSON.stringify(c.storyByPerson([{ createdByName: 'Luv' }, { createdByName: 'Luv' }, { createdBy: 'bhaveshakd3@gmail.com' }], ['Luv', 'Bhavesh', 'Rupesh Ji'])));
  A.deepEqual(r, [['Luv', 2], ['Bhavesh', 1], ['Rupesh Ji', 0]]);
});

test('_storySave: a new story always records who made it (even with the anti-duplicate id)', async () => {
  const saved = [];
  const db = { collection: () => ({ doc: id => ({ set: async (d) => saved.push([id, d]) }), orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }) }) };
  const c = ctx({ db, alert: m => { throw new Error(m); } });
  vm.runInContext("story.res={title:'T',story:'S',form:{audience:'customer'}}; story.editId='u9';", c);
  await c._storySave('review');
  A.equal(saved.length, 1); A.equal(saved[0][0], 'u9');
  A.equal(saved[0][1].createdBy, 'rupesh@x.com'); A.equal(saved[0][1].createdByName, 'Rupesh'); A.ok(saved[0][1].createdAt > 0);
});

test('storyFind (Saathi): shabd se kahani dhoondhe — title/tag/summary/kisne, sabse milti pehle', () => {
  const c = ctx(), J = x => JSON.parse(JSON.stringify(x));
  const L = [
    { id: 'a', title: 'Ramlal ka pehla plot', tags: ['site visit', 'bharosa'], summary: 'Gaon ka kisan', text: 'x'.repeat(3000), createdByName: 'Luv', status: 'approved' },
    { id: 'b', title: 'Daam ka darr', tags: ['daam'], summary: 'Mehenga lagta hai', text: 'kahani b', createdBy: 'bhaveshakd3@gmail.com' },
    { id: 'c', title: 'Agent ki kamai', tags: ['agent'], summary: '', text: 'c' },
  ];
  A.equal(J(c.storyFind(L, 'daam wali kahani'))[0].id, 'b');
  A.equal(J(c.storyFind(L, 'bhavesh'))[0].id, 'b', 'banane wale ke naam se');
  A.equal(J(c.storyFind(L, 'bharosa')).length, 3, 'Roman shabd Devanagari kahani se na mile tab bhi nayi kahaniyan aayen (Gemini khud chune)');
  A.equal(J(c.storyFind(L, 'zzzz'))[0].id, 'a', 'kuch na mile to sabse nayi pehle');
  const r = J(c.storyFind(L, 'site visit bharosa'))[0];
  A.equal(r.id, 'a'); A.equal(r.by, 'Luv'); A.equal(r.text, undefined, 'list me poori kahani nahi');
  A.equal(J(c.storyFind(L, '')).length, 3, 'khaali = sabse nayi');
  A.ok(J(c.storyFind(L, 'a', 'a'))[0].text.length <= 600, 'id se kahani, 600 tak (Devanagari URL me 9 guna)');
});
test('storyDraft (Saathi): boli hui baat se form — galat audience/length/style par default, CTA audience se', () => {
  const c = ctx(), J = x => JSON.parse(JSON.stringify(x));
  let f = J(c.storyDraft({ audience: 'sarpanch', situation: ' Gaon wale bharosa nahi karte ', length: '1m', style: 'logical' }));
  A.equal(f.audience, 'sarpanch'); A.equal(f.situation, 'Gaon wale bharosa nahi karte'); A.equal(f.length, '1m'); A.equal(f.style, 'logical');
  A.equal(f.goal, c.STORY_CTA.sarpanch, 'CTA na bola to audience wala');
  f = J(c.storyDraft({ audience: 'xyz', situation: 's', length: '7m', style: 'funny', goal: 'Call karo' }));
  A.equal(f.audience, 'customer'); A.equal(f.length, '3m'); A.equal(f.style, 'emotional'); A.equal(f.goal, 'Call karo');
});

(async () => {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n     ', e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
