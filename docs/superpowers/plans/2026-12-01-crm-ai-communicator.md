# Plot CRM AI Communicator (Phase 2A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Rishta fields, "✨ Message banao", post-call suggestions and the "Reply aaya" analysis to Plot CRM, powered by the existing AI Gateway.

**Architecture:**
- The Gateway (`ai-gateway/Code.gs`, auto-deployed on push) gets two new actions, `crm_draft` and `crm_reply_analyze`, built on the existing `callJSON_` / Gemini adapter.
- `index.html` calls the Gateway directly with the Firebase idt and stores the new fields on the lead doc via the existing `putLead(L)`.
- The reply flow writes a normal `followUps[]` entry, so reminders, Today and Synopsis keep working unchanged.
- `calllog.html` reuses `crm_draft` with minimal contact data.

**Tech Stack:**
- Vanilla JS single-file pages (GitHub Pages)
- Apps Script V8 Gateway
- Firebase compat 10.12.5
- Tests: node `vm` + `assert`, no frameworks

**Spec:** `docs/superpowers/specs/2026-12-01-crm-ai-communicator.md`

## Global Constraints
- Gateway URL is `https://script.google.com/macros/s/AKfycbwz71omYbmbjrg3ykIu2Zv4w984mMA6IcjOSkzRpPF2q35bYeNHARL661EW-8r4uyJL_w/exec`. POST only, with `Content-Type: text/plain;charset=utf-8`.
- Every request carries `{action, idt, user, tool, payload}`. Values for `tool`: `plot-crm` in index.html, `call-log` in calllog.html.
- Draft output shape is identical to `rewrite`: `{short, medium, detailed}`, all non-empty strings.
- Do not restyle anything outside the touched cards. No new libraries. No new APK.
- `optOut === true` → no drafts. The UI shows: `Isne STOP bola hai — AI message nahi banega.`
- Status keys allowed from AI: `fresh, warm, visit, nurture, hot, booked, lost`. Anything else is treated as "no change".
- Next date is computed server-side as IST today + `nextDays` (0–60). The AI never returns a calendar date.

## Review Focus
1. **Opt-out lead:** "Message banao" and the post-call popup must not call the Gateway. Test in Task 3 and Task 4.
2. **Lead without a 10-digit mobile:** the WhatsApp button falls back to `wa.me/?text=` (pick contact) instead of a broken number. Test in Task 3.
3. **AI suggests an invalid or same stage, or `nextDays` out of range:** the follow-up keeps the current status, and the date is clamped or omitted. Test in Task 1 and Task 5.
4. **Empty or huge pasted reply:** empty → inline error, no call. Over 3000 chars → truncated before sending. Test in Task 5.
5. **Gateway error / expired login:** the friendly error is shown inside the modal, the modal stays open, and the user can retry. Test in Task 2.

---

### Task 1: Gateway actions `crm_draft` + `crm_reply_analyze`

**Files:**
- Modify: `ai-gateway/Code.gs`. Add both to `ACTIONS` and remove them from `LATER`.
- Create: `ai-gateway/test.js`. This moves the scratch test `$TEMP/gwtest.js` into the repo and extends it.

**Interfaces:**
- Produces:
  - `actCrmDraft_(p, req) -> {short, medium, detailed}`, where `p = {contact, outcome?, hint?}`.
  - `actCrmReply_(p, req) -> {summary, sentiment, suggestedStatus, nextDate, nextAction, draft}`.
  - `contact` = `{name, type, status, statusLabel, colony, city, occupation, need, family, relNotes, personalDates, lineOfAction, history:[{date,purpose,response,out}]}`. Every field is an optional string, except `history`, which has at most 5 items.
  - `outcome` ∈ `nopick | think | ''`. `hint` is free text up to 300 chars.

- [ ] **Step 1: Write failing tests in `ai-gateway/test.js`.** Keep all existing gwtest cases and add these:
  - `crm_draft` with an idt returns `{short,medium,detailed}`.
  - The system prompt contains the contact name, the `statusLabel`, the line of action, and `"Do not mention or guess any price"`.
  - `outcome:'nopick'` adds `Call was not picked` to the prompt.
  - Missing `contact.name` → error `Lead ka naam nahi mila.`
  - `crm_reply_analyze` with reply `''` → error `Customer ka reply paste karo.`
  - The reply is sliced to 3000 chars in the user message.
  - AI returns `suggestedStatus:'super'` → `''`.
  - AI returns `nextDays:90` → `nextDate` is IST today + 60. `nextDays:null` → `nextDate:''`.
  - Use a stubbed `formatDate` that returns `2026-12-01`. Expect `'2027-01-30'` for +60.
- [ ] **Step 2: Run** `node ai-gateway/test.js`. Expected: FAIL with `Galat action` / `Phase 2`.
- [ ] **Step 3: Implement** in `Code.gs`.
  - Shared `contactBlock_(c)` turns the contact into labelled lines. It skips empty fields and caps each field at 400 chars.
  - Draft system prompt = the REWRITE_SYSTEM hard rules 1–6, plus:
    - "Use the contact's stage and history to choose what to say next"
    - "Do not mention or guess any price"
    - Opt-out line text for type Colonizer: `Agar ye jaankari nahi chahiye to STOP likh dein, hum bhejna band kar denge.`
  - Default language is Hinglish; payload `language` accepts `hindi | hinglish | english`, same map as rewrite.
  - Reply analysis: JSON `{summary, sentiment, suggestedStatus, nextDays, nextAction, draft}`.
    - Validate `sentiment` ∈ positive/neutral/negative, else neutral.
    - Map `nextDays` → `nextDate` with `Utilities.formatDate` + day math in IST.
- [ ] **Step 4: Run** `node ai-gateway/test.js`. Expected: `gateway tests OK`, `idt tests OK`, `crm tests OK`.
- [ ] **Step 5: Commit** `ai-gateway/Code.gs ai-gateway/test.js`. Push. Confirm the "Deploy AI Gateway" run goes green.
  - Probe: `curl` POST `{"action":"crm_draft","idt":"x","user":"t"}` → `Login purana ho gaya…`. That message proves the new deploy is live.

### Task 2: CRM AI client + Rishta card

**Files:**
- Modify: `index.html`. Add the constants near `AUDIT_URL`, the helpers near `_postServer`, and the card in `detailHTML()` right after the Line of Action card.
- Create: `tests/ai-crm.test.js`. It extracts functions by marker comments `// ── AI CRM ──` … `// ── /AI CRM ──` with `vm`.

**Interfaces:**
- Produces:
  - `GATEWAY_URL` (constant).
  - `CONTACT_TYPES` = `['Customer Lead','Agent/Partner','Referrer','Colonizer','Legal/Conversion','Sarpanch/Influencer','Trainer/Other service','Vendor/Thekedar']`.
  - `async _aiCall(action, payload) -> data`. It throws `Error(friendly msg)`, and the message is the Gateway's `error`.
  - `_aiContact(L) -> contact` (shape from Task 1).
  - `openRel(id)` and `saveRel(id)`, which write `L.contactType, L.relNotes, L.personalDates, L.optOut` via `putLead`.
- Lead fields added: `contactType` (string), `relNotes` (string), `personalDates` (string), `optOut` (bool), `aiMsgs` (array), `lastAiMsgDate` (`YYYY-MM-DD`).

- [ ] **Step 1: Write failing tests:**
  - `_aiContact` on a lead with 7 follow-ups returns `history.length===5`, newest first.
  - It maps `status:'hot'` → `statusLabel:'Hot'`.
  - It defaults `type` to `'Customer Lead'`.
  - It omits `rec` and `photo`.
  - `_aiCall` with a stubbed fetch returning `{ok:false,error:'X'}` rejects with message `X`.
  - A network throw rejects with `Internet nahi mil raha — net check karke dobara try karo.`
- [ ] **Step 2: Run** `node tests/ai-crm.test.js`. Expected: FAIL (`_aiContact is not defined`).
- [ ] **Step 3: Implement** the helpers between the markers.
  - `_aiCall` sends `idt: await _idt()`, `user: hudMyName() || email`, `tool:'plot-crm'`, with a 35 s AbortController.
  - Rishta card follows the Need analysis card pattern (`sec` + `card` + `kv`). It shows type, notes, dates, a `🚫 STOP bola` pill and `Last AI message`.
  - The modal has a select + 2 textareas + a checkbox.
- [ ] **Step 4: Run** the tests → PASS. Run the syntax check on all inline scripts of index.html.
- [ ] **Step 5: Commit.**

### Task 3: "✨ Message banao"

**Files:**
- Modify: `index.html`. The button goes in the detail action rows, next to "WhatsApp Template". The modal functions go inside the AI CRM markers.
- Test: `tests/ai-crm.test.js`

**Interfaces:**
- Consumes: `_aiCall`, `_aiContact` from Task 2.
- Produces:
  - `openAiDraft(id, outcome='')`
  - `_aiWaUrl(mobile, text) -> string`
  - `_aiMarkSent(L, text, by)`, which pushes `{ts, by, text}` to the front of `L.aiMsgs` (cap 20) and sets `L.lastAiMsgDate = today()`.

- [ ] **Step 1: Write failing tests:**
  - `_aiWaUrl('98290 12345','hi')` → `https://wa.me/919829012345?text=hi`.
  - `_aiWaUrl('123','hi')` → `https://wa.me/?text=hi`.
  - `_aiMarkSent` caps `aiMsgs` at 20 and sets `lastAiMsgDate`.
  - `openAiDraft` on an `optOut` lead does not call `_aiCall` (spy) and renders the STOP text.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The modal has:
  - An optional "Kis baare me? (optional)" hint input.
  - A Generate button and a skeleton while loading.
  - 3 editable textareas, each with Copy + 📲 WhatsApp.
  - WhatsApp opens `_aiWaUrl`, then `_aiMarkSent`, then `putLead`.
  - Errors show inline and the modal stays open.
- [ ] **Step 4: Run** the tests → PASS. Preview at 360×746 with a stubbed `_aiCall`, and screenshot the modal.
- [ ] **Step 5: Commit.**

### Task 4: Post-call suggestion (Plot CRM)

**Files:**
- Modify: `index.html`, function `saveFU` (≈line 2053).

**Interfaces:**
- Consumes: `openAiDraft(id, outcome)` from Task 3.

- [ ] **Step 1: Write failing tests:**
  - `_aiPostCall(L, out)` returns `true` and calls `openAiDraft(L.id, out)` for `nopick` and `think`.
  - It returns `false` for `pos`, `no` and `''`.
  - It returns `false` when `L.optOut`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `_aiPostCall` and call it at the end of `saveFU`, after `_wonCheck`.
  - The draft modal header in this mode reads `Call ke baad message 🙏`.
- [ ] **Step 4: Run** the tests → PASS.
- [ ] **Step 5: Commit.**

### Task 5: "Reply aaya"

**Files:**
- Modify: `index.html`. Add a button "💬 Reply aaya" beside "✨ Message banao". Functions go inside the markers.

**Interfaces:**
- Consumes: `_aiCall`, `_aiContact`.
- Produces:
  - `openAiReply(id)`
  - `_aiReplyFollowUp(L, r, by) -> fu`
  - `fu` = `{id, date:today(), by, purpose:'WhatsApp reply', response:r.summary, nextDate:r.nextDate, nextAction:r.nextAction, prev:L.status, next: valid(r.suggestedStatus)&&r.suggestedStatus!==L.status ? r.suggestedStatus : L.status, out: {positive:'pos',neutral:'think',negative:'no'}[r.sentiment], ai:true}`

- [ ] **Step 1: Write failing tests:**
  - `_aiReplyFollowUp` with `suggestedStatus:'hot'` on a warm lead → `next:'hot'`.
  - With `'super'` → `next:'warm'`.
  - Sentiment `negative` → `out:'no'`.
  - Empty textarea → no `_aiCall`, inline error `Customer ka reply paste karo.`
  - A reply over 3000 chars is sliced before sending.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the modal.
  - Paste box → "✨ Samjho".
  - Result card: summary, mood emoji, `stage: Warm → Hot`, next date, next action.
  - The draft has Copy + WhatsApp, same as Task 3.
  - "Haan, update karo" → `L.followUps.unshift(fu)`, `L.status = fu.next`, `putLead`, `_wonCheck(L, fu.prev)`.
  - "Nahi" closes the modal without saving.
- [ ] **Step 4: Run** the tests → PASS. Preview the result card at 360 px.
- [ ] **Step 5: Commit.**

### Task 6: Post-call suggestion (Smart Call Log)

**Files:**
- Modify: `calllog.html`, function `saveCallModal` (≈line 1129). Add a small draft modal plus a `GATEWAY_URL` constant.

**Interfaces:**
- Consumes: Gateway `crm_draft`, with `contact = {name, type:'Customer Lead', history:[{date, purpose, response, out}]}` and `outcome` = `status.key` when it is `nopick` or `think`.

- [ ] **Step 1: Write a failing test** (`tests/calllog-ai.test.js`, vm on the marker block):
  - `_clAiShould('nopick')===true`
  - `_clAiShould('pos')===false`
  - The payload built by `_clAiPayload(ctx, purpose, resp, key)` has `contact.name===ctx.name` and `outcome===key`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Reuse calllog's `_idt()`, `toast()` and the existing modal CSS.
  - WhatsApp goes to `ctx.mob` via the same 10-digit rule.
- [ ] **Step 4: Run** the tests → PASS, plus the calllog syntax check.
- [ ] **Step 5: Commit**, push everything, and verify that Pages serves the new index.html and calllog.html. Then update the memory file `ai-comm-suite.md`.
