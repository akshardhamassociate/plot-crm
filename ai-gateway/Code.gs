/**
 * AKD AI Gateway — sab AI tools ka ek hi backend (Phase 1: rewrite)
 * ------------------------------------------------------------------
 * Key yahin (Script Properties) me rehti hai, frontend me kabhi nahi.
 * Har call Usage_Log sheet me likhi jaati hai ("kisne kitna use kiya").
 *
 * Script Properties (Project Settings → Script properties):
 *   TEAM_ACCESS_CODE      (zaroori)  team ka shared code
 *   AI_PROVIDER           gemini | claude          (default: gemini)
 *   GEMINI_API_KEY        gemini ke liye
 *   CLAUDE_API_KEY        claude ke liye
 *   AI_MODEL_TEXT         (optional) default: gemini-2.5-flash / claude-haiku-5-5
 *   AI_MODEL_VISION       (optional) Phase 4
 *   AI_MODEL_FALLBACK     (optional) busy hone par; default: gemini-2.0-flash
 *   DAILY_LIMIT_PER_USER  (optional) default: 100
 *   LOG_SHEET_ID          setup() khud bharega
 *
 * Request  (POST, Content-Type: text/plain):
 *   { action, accessCode | idt, user, tool, payload }
 *   idt = Plot CRM (Firebase) login token → access code ki zarurat nahi
 * Response: { ok:true, data } | { ok:false, error }
 */

const P = PropertiesService.getScriptProperties();
function prop_(k, d) { const v = P.getProperty(k); return v === null || v === '' ? d : v; }

const ACTIONS = { rewrite: actRewrite_, crm_draft: actCrmDraft_, crm_reply_analyze: actCrmReply_, story_create: actStoryCreate_, story_log: actStoryLog_ };
const NO_LIMIT = { story_log: 1 };   // AI call nahi — din ki AI limit me nahi gina jaata
const LATER = { story_find: 2, crm_plan: 3, extract_image: 4 };

/* ───────────── HTTP ───────────── */

function doGet() { return json_({ ok: true, data: { service: 'AKD AI Gateway', status: 'chalu hai' } }); }

function doPost(e) {
  const t0 = Date.now();
  let req = {}, out, inLen = 0;
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    inLen = raw.length;
    try { req = JSON.parse(raw); } catch (_) { throw userErr_('Request samajh nahi aayi.'); }
    const email = req.idt ? authEmail_(req.idt) : '';
    if (!email && !checkCode_(req.accessCode)) throw userErr_(req.idt ? 'Login purana ho gaya — Plot CRM ek baar khol ke wapas aao.' : 'Access code galat hai. Sahi code daalein.');
    if (!cleanUser_(req.user)) req.user = email.split('@')[0];
    if (!cleanUser_(req.user)) throw userErr_('Apna naam daalein.');
    if (req.action === 'ping') {
      out = { ok: true, data: { pong: true } };
    } else {
      const fn = ACTIONS[req.action];
      if (!fn) throw userErr_(LATER[req.action] ? 'Ye feature Phase ' + LATER[req.action] + ' mein aayega.' : 'Galat action.');
      if (!NO_LIMIT[req.action]) rateLimit_(email || cleanUser_(req.user));
      out = { ok: true, data: fn(req.payload || {}, req) };
    }
  } catch (err) {
    if (!err.userMsg) console.error(err && err.stack || err);
    out = { ok: false, error: err.userMsg || 'AI abhi busy hai, 1 minute baad try karein.', _log: err.userMsg ? '' : String(err && err.message || err).slice(0, 300) };
  }
  const logNote = out._log; delete out._log;
  const body = JSON.stringify(out);
  log_(req, inLen, out.ok ? body.length : 0, out.ok ? 'ok' : 'error: ' + (logNote || out.error), Date.now() - t0);
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function userErr_(msg) { const e = new Error(msg); e.userMsg = msg; return e; }
function cleanUser_(u) { return String(u || '').trim().replace(/\s+/g, ' ').slice(0, 40); }

// Plot CRM wala Firebase project (public web key — secret nahi). Token Google se verify, 10 min cache.
const FB_WEB_KEY = 'AIzaSyCZ_kgx4ErVZjw0YYPyJiCT70DFyE0HUTA';
function authEmail_(idt) {
  const cache = CacheService.getScriptCache();
  const ck = 'idt_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(idt))).slice(0, 43);
  const hit = cache.get(ck); if (hit) return hit;
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB_WEB_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken: String(idt) })
  });
  if (r.getResponseCode() !== 200) return '';
  const u = (JSON.parse(r.getContentText()).users || [])[0];
  const email = u && u.email && !u.disabled ? String(u.email).toLowerCase() : '';
  if (email) cache.put(ck, email, 600);
  return email;
}

function checkCode_(code) {
  const real = prop_('TEAM_ACCESS_CODE', '');
  return !!real && String(code || '').trim() === real;
}

// ponytail: CacheService 6 ghante me khud mit jaata hai → limit asal me "har 6 ghante" lagti hai (din me max ~4x).
// Cost runaway rokne ke liye kaafi; exact daily count chahiye to Usage_Log se ginna.
function rateLimit_(user) {
  const max = Number(prop_('DAILY_LIMIT_PER_USER', 100));
  const key = 'rl_' + today_() + '_' + user.toLowerCase();
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const c = CacheService.getScriptCache();
    const n = Number(c.get(key) || 0);
    if (n >= max) throw userErr_('Aaj ki limit (' + max + ' message) poori ho gayi. Kal phir try karein.');
    c.put(key, String(n + 1), 21600);
  } finally { lock.releaseLock(); }
}

function today_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'); }

/* ───────────── Usage log ───────────── */

const LOG_HEADERS = ['Timestamp', 'User', 'Tool', 'Action', 'Input length', 'Output length', 'Result', 'Latency ms'];

function sheet_(name, headers) {
  const id = prop_('LOG_SHEET_ID', '');
  if (!id) throw new Error('LOG_SHEET_ID nahi — editor me setup() ek baar chalao');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(headers); sh.setFrozenRows(1); }
  return sh;
}

function log_(req, inLen, outLen, result, ms) {
  try {
    sheet_('Usage_Log', LOG_HEADERS).appendRow([   // appendRow atomic hai — lock ki zarurat nahi
      new Date(), cleanUser_(req.user), String(req.tool || '').slice(0, 40), String(req.action || '').slice(0, 40),
      inLen, outLen, String(result).slice(0, 300), ms
    ]);
  } catch (e) { console.error('log fail', e); }
}

/* ───────────── LLM adapter (Gemini / Claude) ───────────── */

/** o = { system, messages:[{role:'user'|'assistant', content}], images?:[{mime,b64}], json?, maxTokens?, temperature? } */
function callLLM(o) {
  const provider = prop_('AI_PROVIDER', 'gemini').toLowerCase();
  const isClaude = provider === 'claude';
  const vision = o.images && o.images.length;
  const def = isClaude ? 'claude-haiku-5-5' : 'gemini-2.5-flash';
  const model = vision ? prop_('AI_MODEL_VISION', prop_('AI_MODEL_TEXT', def)) : prop_('AI_MODEL_TEXT', def);
  const fallback = prop_('AI_MODEL_FALLBACK', isClaude ? '' : 'gemini-2.0-flash');
  const run = m => isClaude ? claude_(m, o) : gemini_(m, o);
  try { return run(model); }
  catch (e) {
    if (!isBusy_(e)) throw e;
    Utilities.sleep(1200);
    try { return run(model); }
    catch (e2) { if (!fallback || fallback === model || !isBusy_(e2)) throw e2; return run(fallback); }
  }
}

function isBusy_(e) { return e && (e.status === 429 || e.status >= 500); }

function post_(url, headers, body) {
  const r = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', headers: headers,
    payload: JSON.stringify(body), muteHttpExceptions: true
  });
  const code = r.getResponseCode(), text = r.getContentText();
  if (code >= 400) { const e = new Error('HTTP ' + code + ': ' + text.slice(0, 300)); e.status = code; throw e; }
  return JSON.parse(text);
}

function gemini_(model, o) {
  const key = prop_('GEMINI_API_KEY', '');
  if (!key) throw new Error('GEMINI_API_KEY Script Properties me nahi');
  const contents = o.messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  (o.images || []).forEach(im => contents[contents.length - 1].parts.push({ inlineData: { mimeType: im.mime, data: im.b64 } }));
  const gc = { temperature: o.temperature == null ? 0.7 : o.temperature, maxOutputTokens: o.maxTokens || 2048 };
  if (o.json) gc.responseMimeType = 'application/json';
  if (/2\.5-flash/.test(model)) gc.thinkingConfig = { thinkingBudget: 0 };   // "sochna" band → 2-3x tez
  const body = { contents: contents, generationConfig: gc };
  if (o.system) body.systemInstruction = { parts: [{ text: o.system }] };
  const r = post_('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
    { 'x-goog-api-key': key }, body);
  const c = r.candidates && r.candidates[0];
  const text = c && c.content && c.content.parts ? c.content.parts.map(p => p.text || '').join('') : '';
  if (!text) throw new Error('Gemini khaali jawab: ' + JSON.stringify(r).slice(0, 300));
  return text;
}

function claude_(model, o) {
  const key = prop_('CLAUDE_API_KEY', '');
  if (!key) throw new Error('CLAUDE_API_KEY Script Properties me nahi');
  const msgs = o.messages.map(m => ({ role: m.role, content: [{ type: 'text', text: m.content }] }));
  (o.images || []).forEach(im => msgs[msgs.length - 1].content.unshift({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.b64 } }));
  const body = { model: model, max_tokens: o.maxTokens || 2048, messages: msgs };
  const sys = (o.system || '') + (o.json ? '\n\nReply with ONLY one valid JSON object. No markdown, no extra text.' : '');
  if (sys) body.system = sys;
  const r = post_('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body);
  const text = (r.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  if (!text) throw new Error('Claude khaali jawab: ' + JSON.stringify(r).slice(0, 300));
  return text;
}

/** JSON chahiye: parse + validate, fail ho to ek baar dobara. */
function callJSON_(o, valid) {
  for (let i = 0; i < 2; i++) {
    const text = callLLM(Object.assign({}, o, { json: true }));
    try {
      const obj = JSON.parse(String(text).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
      if (valid(obj)) return obj;
    } catch (_) {}
  }
  throw new Error('AI ka jawab do baar sahi JSON nahi aaya');
}

/* ───────────── Action: rewrite ───────────── */

const RECIPIENTS = {
  customer: 'Customer (plot kharidne wala / lead)',
  office:   'Office / Team colleague',
  boss:     'Boss / Senior',
  agent:    'Agent / Partner / Referrer',
  vendor:   'Thekedar / Vendor',
  personal: 'Personal relation (rishtedaar / dost / jaan-pehchaan)'
};
const TONES = {
  customer: 'Very polite and respectful ("ji", "aap"), warm, never pushy. A follow-up means finishing what was started, not disturbing them. Offer help. Always leave the door open. Never blame the customer.',
  office:   'Clear, professional, short. Information format: what, when, why, who covers (only what the sender told).',
  boss:     'Respectful and professional.',
  agent:    'Respectful, appreciative, motivating, opportunity-focused (growth, "saath milkar"). Mention commission/reward only if the sender did.',
  vendor:   'Polite but firm; completely clear about the work and the timeline.',
  personal: 'Warm, natural, apnapan — not formal.'
};
const TYPES = {
  info: 'Jaankari (information)', followup: 'Follow-up', thanks: 'Dhanyavaad (thank you)', wishes: 'Shubhkamna (wishes)',
  visit: 'Site visit invite', sorry: 'Maafi / Clarification', leave: 'Chhutti / Leave intimation', other: 'Other (decide from the situation)'
};
const LANGS = {
  hindi:    'Hindi in Devanagari script ONLY. Simple everyday Hindi (not heavy shuddh Hindi). Common words like plot, site visit, call may be written in Devanagari.',
  hinglish: 'Hinglish: Hindi written in Roman (English) letters, the way people type on WhatsApp. No Devanagari at all.',
  english:  'Simple, clear Indian English. No Hindi words except "ji".'
};

const REWRITE_SYSTEM = [
  'You write WhatsApp messages for the team of Akshardham Associates, a residential plot/colony developer in Rajasthan (Jhalawar, Kota, Khanpur).',
  'A team member describes a situation in rough, broken Hindi/Hinglish/English. You turn it into a clean, ready-to-send message.',
  '',
  'HARD RULES',
  '1. Keep the sender\'s intent and facts. Fix grammar and meaning.',
  '2. NEVER invent facts: no prices, plot sizes, dates, times, offers, promises, phone numbers, names or addresses the sender did not give. If something is missing, stay generic. No placeholders like [Name], [Date], XYZ.',
  '3. Write AS the sender (first person) TO the recipient. Output only the message — no explanations or notes.',
  '4. Sign-off only where natural (office / leave / boss messages), using the sender\'s name given below. Never invent a designation.',
  '5. Never blame the recipient. If they missed a call or a visit, assume they got busy (e.g. "Aap shayad kisi kaam mein vyast ho gaye honge").',
  '6. Mention "Akshardham Associates" only where natural (customer / agent messages), never in office messages.',
  '',
  'OUTPUT: JSON {"short": "...", "medium": "...", "detailed": "..."}',
  '- short: 1–2 lines (~25 words)',
  '- medium: 3–4 lines (~50 words)',
  '- detailed: ~80–110 words, warm opening and closing, line breaks allowed',
  'All three carry the same facts; only length and warmth differ.',
  '',
  'EXAMPLES OF CORRECT HANDLING',
  '- "main aaj chhutti pe rahunga shaadi mein ja raha hoon" (Office, leave) → clean leave intimation: on leave today because of a wedding. No invented return date or cover person.',
  '- "aap aane wale the, phone nahi uthaya, 2 min mein call ka bola tha, call nahi kiya" (Customer, follow-up) → zero blame: "Aap shayad kisi kaam mein vyast ho gaye honge, jab bhi samay mile…". The reader should feel "ye decent log hain, agli baar phone uthana chahiye".',
  '- "thekedar se baat hui, unke 2-3 client hain, 2-3 din ka bola hai" (Agent, follow-up) → thank him for the call, confirm we will talk again in 2–3 days.',
  '- "uske bhai ka ilaj chal raha hai, 3-4 din baad free hoke site dekhenge, hamare jaan-pehchaan ke surgeon doctor hain" (Customer) → get-well wishes for the brother FIRST, offer help (our surgeon contact), then a gentle mention of the visit after 3–4 days.',
  '- "Bhanu Pratap ji ne hamare liye baat ki, unka dhanyavaad, agar wo customer lega to unhe hamari taraf se gift/inaam milega" (Agent/referrer, thanks) → sincere thanks + mention of our gift/reward if the deal happens.'
].join('\n');

function pick_(map, v, d) { return Object.prototype.hasOwnProperty.call(map, v) ? v : d; }

function actRewrite_(p, req) {
  const text = String(p.text || '').trim();
  if (!text) throw userErr_('Pehle apni baat likho ya bolo.');
  if (text.length > 2000) throw userErr_('Baat thodi chhoti karo (2000 akshar tak).');
  const lang = pick_(LANGS, p.language, 'hinglish');
  const to = pick_(RECIPIENTS, p.recipient, 'customer');
  const type = pick_(TYPES, p.type, 'other');
  const name = String(p.recipientName || '').trim().slice(0, 60);

  const system = REWRITE_SYSTEM + '\n\nTHIS MESSAGE\n' + [
    'Recipient: ' + RECIPIENTS[to] + (name ? ' — name: ' + name + ' (address respectfully, e.g. "' + name + ' ji")' : ' — name unknown (use a generic respectful greeting)'),
    'Tone: ' + TONES[to],
    'Message type: ' + TYPES[type],
    'Language: ' + LANGS[lang],
    'Emoji: ' + (p.emoji ? 'yes — 1 to 3 fitting emoji, not more' : 'no emoji at all'),
    'Sender name: ' + cleanUser_(req.user)
  ].join('\n');

  const out = callJSON_({
    system: system,
    messages: [{ role: 'user', content: 'Situation (sender ke apne shabdon mein):\n"""\n' + text + '\n"""' }],
    maxTokens: 1500, temperature: 0.7
  }, o => o && ['short', 'medium', 'detailed'].every(k => typeof o[k] === 'string' && o[k].trim()));

  return { short: out.short.trim(), medium: out.medium.trim(), detailed: out.detailed.trim() };
}

/* ───────────── Actions: Plot CRM (crm_draft, crm_reply_analyze) ───────────── */

const CONTACT_LABELS = [
  ['name', 'Name'], ['type', 'Contact type'], ['statusLabel', 'Stage'], ['colony', 'Interested colony/project'],
  ['city', 'Lives in'], ['occupation', 'Occupation'], ['need', 'Need / requirement'], ['family', 'Family / context'],
  ['relNotes', 'Relationship notes'], ['personalDates', 'Personal dates / events'], ['lineOfAction', 'Line of action (what we want from this relationship)']
];
const OUT_LABELS = { pos: 'positive', think: 'thinking / undecided', no: 'not interested', nopick: 'did not pick up' };

function contactBlock_(c) {
  const lines = CONTACT_LABELS.map(([k, l]) => c[k] ? l + ': ' + String(c[k]).slice(0, 400) : '').filter(Boolean);
  const h = (Array.isArray(c.history) ? c.history : []).slice(0, 5).map(x =>
    '- ' + [x.date, x.purpose, x.response, x.out ? '(' + (OUT_LABELS[x.out] || x.out) + ')' : ''].filter(Boolean).map(v => String(v).slice(0, 300)).join(' · '));
  return lines.join('\n') + (h.length ? '\nRecent interactions (newest first):\n' + h.join('\n') : '');
}

const CRM_RULES = [
  'You help the Akshardham Associates team (residential plot/colony developer in Rajasthan — Jhalawar, Kota, Khanpur) write the NEXT WhatsApp message to one contact from their CRM.',
  '',
  'HARD RULES',
  '1. Use ONLY facts from the contact details below. NEVER invent prices, plot sizes, dates, times, offers, promises, phone numbers or names. Do not mention or guess any price. No placeholders like [Name] or [Date].',
  '2. Write AS the team member (first person) TO the contact. Output only the message text.',
  '3. Customers: very polite ("ji", "aap"), warm, never pushy — a follow-up means finishing what was started, offer help, leave the door open. Agents/partners/referrers/sarpanch: respectful, appreciative, motivating, "saath milkar". Vendors: polite but clear.',
  '4. Never blame the contact. If they missed a call, assume they got busy.',
  '5. If the contact is in trouble (illness, family issue), show empathy first.',
  '6. Use the stage and recent interactions to decide what to say next; do not repeat the previous message.'
].join('\n');

function crmContact_(p) {
  const c = p && typeof p.contact === 'object' && p.contact ? p.contact : {};
  if (!String(c.name || '').trim()) throw userErr_('Lead ka naam nahi mila.');
  return c;
}

function actCrmDraft_(p, req) {
  const c = crmContact_(p);
  const lang = pick_(LANGS, p.language, 'hinglish');
  const extra = [];
  if (p.outcome === 'nopick') extra.push('Situation: Call was not picked just now. Send a short, polite note — no blame ("aap shayad vyast honge"), ask them to call back when free.');
  if (p.outcome === 'think') extra.push('Situation: On the call just now they said they will think / decide later. Thank them, gently keep the conversation open, offer help with any question.');
  if (p.hint) extra.push('Sender wants this message to be about: ' + String(p.hint).slice(0, 300));
  if (c.type === 'Colonizer') extra.push('End with this exact line: "Agar ye jaankari nahi chahiye to STOP likh dein, hum bhejna band kar denge."');

  const system = CRM_RULES + '\n\nCONTACT\n' + contactBlock_(c) + '\n\nTHIS MESSAGE\n' + extra.concat([
    'Language: ' + LANGS[lang],
    'Emoji: at most 1–2, only if natural',
    'Sender name: ' + cleanUser_(req.user)
  ]).join('\n') + '\n\nOUTPUT: JSON {"short": "...", "medium": "...", "detailed": "..."} — short 1–2 lines, medium 3–4 lines, detailed ~80–110 words. Same facts in all three.';

  const out = callJSON_({
    system: system, messages: [{ role: 'user', content: 'Is contact ke liye agla WhatsApp message banao.' }], maxTokens: 1500, temperature: 0.7
  }, o => o && ['short', 'medium', 'detailed'].every(k => typeof o[k] === 'string' && o[k].trim()));
  return { short: out.short.trim(), medium: out.medium.trim(), detailed: out.detailed.trim() };
}

const CRM_STATUSES = ['fresh', 'warm', 'visit', 'nurture', 'hot', 'booked', 'lost'];

function addDaysIST_(n) {
  const ymd = today_().split('-').map(Number);
  return new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2] + n)).toISOString().slice(0, 10);
}

function actCrmReply_(p, req) {
  const c = crmContact_(p);
  const reply = String(p.reply || '').trim().slice(0, 3000);
  if (!reply) throw userErr_('Customer ka reply paste karo.');
  const system = CRM_RULES + '\n\nCONTACT\n' + contactBlock_(c) + '\n\nTASK\n' + [
    'The contact just sent the WhatsApp reply given by the user. Analyse it for the team member.',
    'Return JSON with exactly these keys:',
    '"summary": 1–2 lines in simple Hinglish — what the contact is saying / wants',
    '"sentiment": "positive" | "neutral" | "negative"',
    '"suggestedStatus": one of fresh (Suspect), warm (Prospect), visit (Visitor), nurture (Nurture), hot (Hot — ready to buy soon), booked (Won), lost (Lost), or "" if no change. Only change when the reply clearly shows it.',
    '"nextDays": whole number of days from today for the next follow-up (0–60), or null if none needed',
    '"nextAction": short Hinglish next step (e.g. "Site visit fix karna")',
    '"draft": the next WhatsApp reply to send them, in Hinglish, following the hard rules'
  ].join('\n') + '\nCurrent stage: ' + (c.statusLabel || c.status || 'unknown') + '\nSender name: ' + cleanUser_(req.user);

  const o = callJSON_({
    system: system, messages: [{ role: 'user', content: 'Contact ka reply:\n"""\n' + reply + '\n"""' }], maxTokens: 1200, temperature: 0.4
  }, x => x && typeof x.summary === 'string' && x.summary.trim() && typeof x.draft === 'string' && x.draft.trim());

  const nd = Number(o.nextDays);
  const days = o.nextDays === null || o.nextDays === undefined || o.nextDays === '' || isNaN(nd) ? null : Math.max(0, Math.min(60, Math.round(nd)));
  return {
    summary: o.summary.trim(),
    sentiment: ['positive', 'neutral', 'negative'].indexOf(o.sentiment) >= 0 ? o.sentiment : 'neutral',
    suggestedStatus: CRM_STATUSES.indexOf(o.suggestedStatus) >= 0 ? o.suggestedStatus : '',
    nextDate: days === null ? '' : addDaysIST_(days),
    nextAction: String(o.nextAction || '').trim().slice(0, 200),
    draft: o.draft.trim()
  };
}

/* ───────────── Action: story_create (Story Maker — ASOS logic, sirf Akshardham ke liye) ───────────── */

const STORY_WORDS = { '30s': 70, '1m': 140, '3m': 400, '5m': 650, '10m': 1300 };
const STORY_STYLES = {
  emotional: 'EMOTIONAL — empathy, human connection, a real-feeling transformation',
  logical: 'LOGICAL — believable events, business thinking, evidence and credibility',
  inspirational: 'INSPIRATIONAL — vision, purpose, hope, long-term thinking',
  compare: 'TWO CHARACTERS — build the whole story on the two-character comparison described in the rules'
};
const STORY_AUD = {
  customer: 'Customer (family buying a plot)', agent: 'Agent / Partner / Referrer', colonizer: 'Colonizer (fellow developer)',
  sarpanch: 'Sarpanch / local influencer', team: 'Akshardham team member', vendor: 'Thekedar / Vendor / Builder'
};

// Kahani ke naam: aam naam (रमेश, मोहन…) nahi. Har kahani ke liye yahan se random naam chune jaate hain, taaki har baar naye lagein.
const STORY_NAMES = {
  // aaj ke (modern) naam — purane gaon-style naam (धन्नालाल, धापू…) hataye, Dec 2026
  men: ['आदित्य', 'विवेक', 'निखिल', 'गौरव', 'प्रतीक', 'अंकित', 'सौरभ', 'मयंक', 'कुणाल', 'हर्ष', 'अमन', 'रोहित', 'वरुण', 'तरुण', 'पीयूष', 'अभिषेक',
    'नितिन', 'सचिन', 'विशाल', 'अजय', 'मनीष', 'दीपक', 'अनुराग', 'आशीष', 'अक्षय', 'हिमांशु', 'जतिन', 'ललित', 'मोहित', 'नवीन', 'प्रवीण', 'सागर',
    'शुभम', 'तुषार', 'उमंग', 'विनय', 'यश', 'अर्जुन', 'आकाश', 'चेतन', 'धीरज', 'गगन', 'हितेश', 'जयेश', 'कपिल', 'लोकेश', 'मनोज', 'प्रशांत',
    'समीर', 'तेजस', 'उज्ज्वल', 'वैभव', 'विकास', 'अभय', 'भरत', 'देवेंद्र', 'गिरीश', 'हेमंत', 'नीरज', 'पवन', 'सुधीर', 'अतुल'],
  women: ['नेहा', 'प्रिया', 'श्वेता', 'दिव्या', 'निधि', 'मेघा', 'अंकिता', 'स्नेहा', 'शिखा', 'ऋचा', 'पूजा', 'सोनम', 'कृतिका', 'तान्या', 'रश्मि',
    'पल्लवी', 'कोमल', 'ज्योति', 'आरती', 'सपना', 'मोनिका', 'प्रीति', 'रुचि', 'स्वाति', 'वर्षा', 'अपर्णा', 'भावना', 'चेतना', 'दीपिका', 'गरिमा',
    'हर्षिता', 'जया', 'कविता', 'मानसी', 'नम्रता', 'पायल', 'रितु', 'साक्षी', 'तृप्ति', 'वैशाली', 'यामिनी', 'अदिति', 'खुशी', 'सिमरन', 'नैना'],
  kids: ['ईरा', 'कबीर', 'मिहिर', 'नव्या', 'युग', 'अन्वी', 'तनय', 'रिद्धि', 'वेदांत', 'आरोही', 'ध्रुव', 'सान्वी', 'अर्णव', 'काव्या', 'ऋषभ',
    'ईशा', 'विहान', 'परी', 'शौर्य', 'तारिणी']
};
function pickNames_() {
  const take = (a, n) => a.slice().sort(() => Math.random() - 0.5).slice(0, n);
  return { men: take(STORY_NAMES.men, 3), women: take(STORY_NAMES.women, 2), kids: take(STORY_NAMES.kids, 2) };
}

const STORY_PLACES = [   // colony → shehar (pakki jodi). App (index.html) me bhi yahi list — test dono ko barabar rakhta hai
  { colony: 'Vinayak Residency', hi: 'विनायक रेजीडेंसी', town: 'Jhalawar', townHi: 'झालावाड़' },
  { colony: 'Tejas Vihar', hi: 'तेजस विहार', town: 'Sarola', townHi: 'सरोला' },
  { colony: 'Gopal Vihar', hi: 'गोपाल विहार', town: 'Khanpur', townHi: 'खानपुर' },
  { colony: 'New Dwarika Nagar', hi: 'न्यू द्वारिका नगर', town: 'Khanpur', townHi: 'खानपुर' }
];
const STORY_SYSTEM = [
  'You are ASOS — Akshardham Story Operating System — a Business Story Engineer, behavioural psychologist and sales expert.',
  'People do not change because of information; stories change psychology, psychology changes behaviour. Design backwards: Business Goal → Desired Behaviour → Psychological State → Barriers → Story Strategy → Story → Action → Business Result.',
  '',
  'PLACES (fixed facts — never mix them up): ' + STORY_PLACES.map(x => x.colony + ' (' + x.hi + ') — ' + (x.town ? x.town + ' (' + x.townHi + ')' : 'town not given')).join('; ') + '. Any other Akshardham colony is in Khanpur (खानपुर). A colony is ONLY in its own town above: never put it in another town or say it is near another town. For a colony with "town not given", never name any town with it. A character may live anywhere, but the colony / plot always keeps its own town. When a "Colony for this story" is given, the story is about that colony only.',
  'BUSINESS (fixed — never ask for it): Akshardham Associates, residential plot / colony developer in Rajasthan since 2004 — Jhalawar, Kota, Khanpur and the new Sarola project (Tejas Vihar). Our colonies are listed under PLACES. Audiences: rural and semi-urban families, agents/referrers, sarpanch and local influencers, fellow colonizers, builders/thekedars, and our own team. Brand tone: trust, transparency, family-first, helpful, never pushy.',
  '',
  'GOLDEN RULES',
  '- Diagnose first, then write. The diagnosis is about THIS audience and situation, never generic.',
  '- Ethical persuasion only: never manipulate. Never exaggerate. Never fabricate facts presented as true: no invented prices, plot sizes, dates, offers, promises, statistics or named real people. If the user gives a real incident, build on it faithfully; otherwise the story is fictional but realistic.',
  '- SAY IT IS A STORY: the listener must never take an invented story for a real case. With no real incident, the narration itself shows it is imagined (e.g. opens with "मान लीजिए"). Built on a real incident, the last line says it is inspired by a true event and names are changed.',
  '- Respect the audience\'s intelligence. No clichés.',
  '',
  '33 STORY PRINCIPLES',
  'Before writing:',
  '1. ONE LESSON: know the single lesson in one sentence. Cut everything that does not serve it.',
  '2. ENDING FIRST: choose the one small moment where the person changes, then build the story towards it.',
  '3. OPPOSITE START: open in the opposite state of the ending (alone → together, afraid → at ease).',
  '4. DROP THE FIRST IDEA: the first plot that comes to mind is the predictable one. Find a fresher, truer one.',
  'People:',
  '5. CHARACTER FIRST: before anything happens, make the listener know the person — work, family, place, one small habit.',
  '6. CLEAR WANT: the person wants one concrete thing, for a reason that matters at home.',
  '7. SAME WORRY: give the person the listener\'s own worry, in words the listener would use.',
  '8. EFFORT BEFORE SUCCESS: we love people for trying. Show an honest attempt that does not work at first.',
  '9. FEW PEOPLE, FICTIONAL NAMES: at most three named people. Every person and company except Akshardham gets an invented name, even when the incident is real.',
  'Tension:',
  '10. REAL OBSTACLE: something outside (money, time, other people) and something inside (doubt, pride, habit).',
  '11. STAKES: make clear what is lost if nothing changes, and let it grow.',
  '12. BUT / THEREFORE: link events with \'lekin\' and \'isliye\', never \'phir… phir…\'.',
  '13. NO LUCKY RESCUE: luck may create trouble, never solve it. The person decides and acts; Akshardham only guides.',
  '14. TWO-CHARACTER COMPARISON (use when the lesson is about a choice or a habit): two people face the same situation and choose differently; show both results side by side. Example: one keeps saying "kal aaunga" and loses respect; the other says his real difficulty openly and earns respect and, later, help. Saying a clear no is not bad; putting people off is.',
  'Telling:',
  '15. HOOK WITH CONTEXT: open with a hook that grows out of the situation itself (a worry, a question, a moment), not random drama.',
  '16. TIME PERIOD AND PLACE: say when and where (e.g. "do saal pehle, Diwali ke baad") so it feels lived; never claim an exact real date that was not given.',
  '17. SHOW, DON\'T TELL: a scene the listener can see and hear, not a statement about feelings.',
  '18. ONE OBJECT: a small concrete thing (a key, a cup of tea, an old diary) that returns at the end with new meaning.',
  '19. SPOKEN LANGUAGE: short sentences, real dialogue, easy to read aloud.',
  '20. ONE SURPRISE: one honest turn the listener did not expect.',
  '21. FEELING, THEN REASON: first make them care, then give one believable reason. No list of benefits.',
  'Ending:',
  '22. VISIBLE CHANGE: show what the person now does differently.',
  '23. LISTENER FINDS THE LESSON: no lecture. The events prove it.',
  '24. LINE TO REMEMBER: one short closing line that people will repeat.',
  '25. CLEAR CTA: end with the CTA given below, warm and direct, never pushy.',
  'Akshardham house style (these win if anything above conflicts):',
  '26. NAMES: use only the names given below for this story. Never common names like रमेश, मोहन, सुरेश, राजेश, महेश, दिनेश, सुनील, राम, श्याम.',
  '27. CONTEXT AND NATURE: in the opening, set the context and show the nature (स्वभाव) of each main character through one small habit or line of speech.',
  '28. PURPOSE ON TOP, MORAL AT END (Panchatantra style): the story text starts with one line "उद्देश्य: …" and, just before the CTA, has one line "सीख: …".',
  '29. OPENING ORDER: उद्देश्य line → hook from the context → context and the nature of the characters → the story.',
  '30. CLEAR GAIN, CLEAR LOSS: near the end show plainly what was gained and what was lost, best in the words of the next generation (a son, daughter or grandchild).',
  '31. CTA ALWAYS: after the सीख line, the very last line is the CTA given below.',
  '32. MIND BLENDER: one moment in the middle that flips what the listener assumed: a reveal, a surprising truth or a question that makes them stop and think.',
  '33. FRAMEWORKS: when they fit, build the story on SPIN or the Change Formula (see STORY STRATEGY).',
  'Stories UNDER 150 WORDS: one person, one moment; use only 1, 2, 7, 26, 28 and 31.',
  'SELF-CHECK before answering: read it as the listener. If it sounds like an advertisement, could be about anyone, or the lesson is preached, rewrite it.',
  '',
  '- STRUCTURE: Character → Goal → Conflict → Decision → Action → Transformation → Lesson → Call To Action. The audience member is the hero; Akshardham is the guide.',
  '- PSYCHOLOGICAL PRINCIPLES (use only what naturally fits): Identity, Curiosity Gap, Loss Aversion, Social Proof, Authority, Commitment & Consistency, Reciprocity, truthful Scarcity, Hope, Fear Reduction, Trust Building, Mental Simulation, Peak-End Effect, Contrast, Future Self Visualization, Belonging, Ownership, Status, Meaning, Purpose.',
  '- STORY STRATEGY: pick the best-fitting category from [Founder Story, Customer Transformation Story, Failure Story, Lesson Story, Vision Story, Future Story, Case Study, Culture Story, Employee Story, Risk Story, Objection Story, Transformation Story, Social Proof Story, Hero Journey, Metaphor Story, Analogy Story, Historical Story, Personal Story, Decision Story, Problem-Solution Story, SPIN Story (Neil Rackham: Situation → Problem → Implication, what it will cost → Need-payoff, what solving it gives), Change Formula Story (Gleicher / Beckhard–Harris: Dissatisfaction × Vision × First Steps > Resistance; show all three beating the resistance)] and say why it fits the psychological shift needed.',
  '',
  'LANGUAGE: the story is for narration / a video — simple spoken Hindi written in Devanagari script, warm and easy to read aloud. Title in Hindi. Diagnosis lines and summary in simple Hinglish.'
].join('\n');

function actStoryCreate_(p, req) {
  const situation = String(p.situation || '').trim().slice(0, 1500);
  const goal = String(p.goal || '').trim().slice(0, 500);
  if (!situation) throw userErr_('Situation likho — kya atka hai.');
  if (!goal) throw userErr_('CTA likho — kahani ke ant mein kya karne ko kahein.');
  const purpose = String(p.purpose || '').trim().slice(0, 300);
  const nm = pickNames_();
  const place = STORY_PLACES.find(x => x.colony === String(p.colony || ''));
  const words = STORY_WORDS[p.length] || STORY_WORDS['3m'];
  const style = pick_(STORY_STYLES, p.style, 'emotional');
  const aud = STORY_AUD[p.audience] || STORY_AUD.customer;
  const incident = String(p.incident || '').trim().slice(0, 2000);
  const draft = String(p.draft || '').trim().slice(0, 6000);
  const known = (Array.isArray(p.knownTags) ? p.knownTags : []).slice(0, 40).map(t => String(t).slice(0, 40));
  const fb = String(p.feedback || '').trim().slice(0, 800);
  const pd = p.prevDiagnosis && typeof p.prevDiagnosis === 'object' ? p.prevDiagnosis : null;
  const favs = (Array.isArray(p.favorites) ? p.favorites : []).slice(0, 3)
    .map((f, i) => 'Example ' + (i + 1) + ' — ' + String(f.title || '').slice(0, 120) + ':\n' + String(f.text || '').slice(0, 1200));

  const system = STORY_SYSTEM + '\n\nTHIS STORY\n' + [
    'Audience: ' + aud,
    'Situation / what is stuck: ' + situation,
    purpose ? 'Purpose of this story: ' + purpose : 'Purpose: not given — decide it from the situation.',
    'CTA (the very last line; keep its meaning, say it in natural spoken Hindi): ' + goal,
    place ? 'Colony for this story: ' + place.colony + ' (' + place.hi + ')' + (place.town ? ', ' + place.town + ' (' + place.townHi + ')' : '') + ' — use only this colony and this town for the plot.' : 'Colony: not chosen — name a colony only if it helps, and then exactly as in PLACES.',
    'NAMES for this story — use only these: men ' + nm.men.join(', ') + '; women ' + nm.women.join(', ') + '; children ' + nm.kids.join(', ') + '.',
    'Style: ' + STORY_STYLES[style],
    'Length: about ' + words + ' words of story text (for narration).',
    incident ? 'Real incident to build on (keep its events, always change the names):\n' + incident : 'No real incident given — make it fictional but realistic, set in our region.'
  ].join('\n') +
  (draft ? '\n\nOWN DRAFT — the team member wrote this. Turn it into the story: keep its events, order and meaning; improve language, flow and ending:\n' + draft : '') +
  (known.length ? '\n\nEXISTING TAGS in our story bank — reuse these wherever they fit, add a new tag only when none does: ' + known.join(', ') : '') +
  (fb ? '\n\nUSER FEEDBACK on your previous diagnosis — revise the diagnosis to address it directly, then rewrite the story to match:\n' + fb +
    (pd ? '\nPrevious diagnosis: current=' + String(pd.current || '').slice(0, 500) + ' | desired=' + String(pd.desired || '').slice(0, 500) + ' | barrier=' + String(pd.barrier || '').slice(0, 500) + ' | strategy=' + String(pd.strategy || '').slice(0, 500) : '') : '') +
  (favs.length ? '\n\nFAVOURITE STORIES — the owner loved these; match their taste, tone and simplicity (do not copy them):\n' + favs.join('\n\n') : '') +
  '\n\nOUTPUT: JSON {"title": "...", "diagnosis": {"current": "audience\'s current psychology, 1 line", "desired": "the psychology we need them to reach, 1 line", "barrier": "main psychological barrier, 1 line", "strategy": "story type chosen + why, 1 line"}, "story": "the full story text", "summary": "2 lines", "tags": ["3-6 short situation tags in Hinglish"]}';

  const o = callJSON_({
    system: system, messages: [{ role: 'user', content: 'Diagnose karo aur kahani likho.' }], maxTokens: 8192, temperature: 0.8
  }, x => x && typeof x.story === 'string' && x.story.trim() && typeof x.title === 'string' && x.title.trim());

  const d = o.diagnosis && typeof o.diagnosis === 'object' ? o.diagnosis : {};
  return {
    title: o.title.trim().slice(0, 200),
    diagnosis: { current: String(d.current || '').slice(0, 300), desired: String(d.desired || '').slice(0, 300), barrier: String(d.barrier || '').slice(0, 300), strategy: String(d.strategy || '').slice(0, 300) },
    story: o.story.trim(),
    summary: String(o.summary || '').trim().slice(0, 500),
    tags: (Array.isArray(o.tags) ? o.tags : []).map(t => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 6)
  };
}

/* ───────────── Action: story_log (har story Google Sheet ke "Stories" tab me — ek story = ek row) ───────────── */

const STORY_HEADERS = ['Story ID', 'Banaya', 'Kisne banaya', 'Kiske liye', 'Lambai', 'Style', 'Situation', 'CTA', 'Sachchi ghatna',
  'Title', 'Kahani', 'Summary', 'Tags', 'Diagnosis', 'Status', 'Favourite', 'Approve kisne', 'Video kaun banayega', 'Video link', 'Last update', 'Purpose'];

function cell_(v) {   // '=' / '+' / '-' / '@' se shuru text formula na ban jaaye
  const t = String(v == null ? '' : v).slice(0, 45000);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function actStoryLog_(p) {
  const s = p && typeof p.story === 'object' && p.story ? p.story : {};
  const id = String(s.id || '').trim();
  if (!id) throw userErr_('Story ID nahi mili.');
  const d = s.diagnosis && typeof s.diagnosis === 'object' ? s.diagnosis : {};
  const when = ts => (ts && !isNaN(Number(ts))) ? Utilities.formatDate(new Date(Number(ts)), 'Asia/Kolkata', 'dd-MM-yyyy HH:mm') : '';
  const row = [id, when(s.createdAt), s.createdByName || s.createdBy, s.audience, s.length, s.style, s.situation, s.goal, s.incident,
    s.title, s.text, s.summary, (Array.isArray(s.tags) ? s.tags : []).join(', '),
    ['Soch: ' + (d.current || ''), 'Kahan tak: ' + (d.desired || ''), 'Rukawat: ' + (d.barrier || ''), 'Tareeka: ' + (d.strategy || '')].join(' | '),
    s.status, s.fav ? '⭐' : '', s.approvedByName || s.approvedBy, s.assigneeName || s.assignee, s.videoUrl, when(s.ts), s.purpose].map(cell_);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_('Stories', STORY_HEADERS);
    sh.getRange(1, 1, 1, STORY_HEADERS.length).setValues([STORY_HEADERS]);   // naye column ka header bhi
    const n = sh.getLastRow() - 1;
    const ids = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => String(r[0])) : [];
    const i = ids.indexOf(id);
    if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
    else sh.appendRow(row);
  } finally { lock.releaseLock(); }
  return { saved: true };
}

/* ───────────── Editor se ek baar chalao ───────────── */

/** Usage_Log wali Google Sheet banata hai (pehle se ho to wahi). Log me sheet ka link aayega. */
function setup() {
  let id = prop_('LOG_SHEET_ID', '');
  if (!id) { id = SpreadsheetApp.create('AKD AI Gateway — Usage').getId(); P.setProperty('LOG_SHEET_ID', id); }
  const sh = sheet_('Usage_Log', LOG_HEADERS);
  const first = sh.getParent().getSheets()[0];
  if (first.getName() === 'Sheet1' && first.getLastRow() === 0) sh.getParent().deleteSheet(first);
  console.log('Usage sheet: ' + sh.getParent().getUrl());
  if (!prop_('TEAM_ACCESS_CODE', '')) console.warn('TEAM_ACCESS_CODE abhi set nahi — Script Properties me daalo');
}

/** AI key sahi lagi hai ya nahi — editor me chala ke log dekho. */
function testRewrite() {
  console.log(JSON.stringify(actRewrite_({
    text: 'aap aane wale the, phone nahi uthaya, 2 min mein call ka bola tha, call nahi kiya',
    language: 'hinglish', recipient: 'customer', type: 'followup', emoji: false
  }, { user: 'Test' }), null, 2));
}
