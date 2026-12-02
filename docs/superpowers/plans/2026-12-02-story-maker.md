# Plot CRM Story Maker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring ASOS-style story making into Plot CRM, fixed to Akshardham, with a review → approve → video → library workflow.

**Architecture:**
- The Gateway gets a `story_create` action built on `callJSON_`.
- `index.html` gets a `// ── STORY ──` … `// ── /STORY ──` block: pure helpers (tested with vm) plus a `stories` view and modals. Data lives in Firestore `stories/{id}`.
- Approve reuses the existing `_postServer('tag', …)` push.

**Tech Stack:** Vanilla JS single file, Firebase compat 10.12.5, Apps Script V8 Gateway (Gemini). Tests use node vm + assert in `.cjs` files.

**Spec:** `docs/superpowers/specs/2026-12-02-story-maker.md`

## Global Constraints
- Gateway action name: `story_create`. Client tool tag: `story-maker`. Client calls go through the existing `_aiCall(action, payload)`. That function's 35 s timeout becomes a parameter, and story calls use 90 s.
- Length → target Hindi word count:
  - `30s`: 70
  - `1m`: 140
  - `3m`: 400
  - `5m`: 650
  - `10m`: 1300
- Styles: `emotional | logical | inspirational`. Audiences: `customer | agent | colonizer | sarpanch | team | vendor`.
- Story status values: `draft | review | approved | video`.
- Approver = `isAdmin()`.
- Favourite examples: at most 3, each sliced to 1200 chars.
- Story text must be Devanagari Hindi. No invented prices, dates or promises. If no incident is given, the story is fictional-but-realistic, and real named people are never invented as fact.

## Review Focus
1. **Missing Firestore rule (permission-denied):** the user sees `Story save nahi hui — Firestore me "stories" ka rule chahiye (admin se kaho).` instead of a silent failure. Test in Task 2.
2. **Non-admin tries approve/star** via a stale UI: the action is ignored (`_storyCan` false). Test in Task 3.
3. **Video link not http(s):** it is rejected with an inline error. Test in Task 3.
4. **Very long 10-minute story:** the JSON is still parsed. The server uses `maxTokens` 8192; the client timeout is 90 s. Test in Task 1 (asserts `maxOutputTokens` ≥ 8192).
5. **Empty situation or goal:** an inline error appears and no AI call is made. Test in Task 2.

---

### Task 1: Gateway `story_create`

**Files:**
- Modify: `ai-gateway/Code.gs`. Add `story_create` to `ACTIONS`, remove it from `LATER`, and add `actStoryCreate_`.
- Test: `ai-gateway/test.cjs`

**Interfaces:**
- Produces:
  - `actStoryCreate_(p, req) -> {title, diagnosis:{current, barrier, strategy}, story, summary, tags:[string]}`
  - Payload `p = {audience, situation, goal, length, style, incident?, favorites?:[{title,text}]}`
- [ ] **Step 1: Failing tests:**
  - A happy path returns all fields, with `tags` as an array of at most 6 items.
  - The system prompt contains `Akshardham Associates`, `Character → Goal → Conflict`, `about 650 words` for `5m`, `Devanagari`, and the favourite title.
  - An unknown style → emotional.
  - Empty `situation` → `Situation likho — kya atka hai.`
  - Empty `goal` → `Saamne wale se kya karwana hai, ye likho.`
  - `generationConfig.maxOutputTokens >= 8192`.
  - At most 3 favourites, each ≤ 1200 chars.
- [ ] **Step 2:** `node ai-gateway/test.cjs`. Expected: FAIL (`Phase 2`).
- [ ] **Step 3: Implement.**
  - The system prompt has three parts: the ASOS philosophy and golden rules (condensed), a fixed Akshardham profile, and the output spec.
  - Akshardham profile: residential plot/colony developer, Rajasthan (Jhalawar, Kota, Khanpur, Sarola-Tejas Vihar), since 2004; colonies Vinayak Residency, Gopal Vihar, New Dwarika Nagar; audiences are rural/semi-urban families, agents, sarpanch, colonizers; tone is trust, transparency, family-first, never pushy.
  - JSON keys: `title`, `diagnosis{current,barrier,strategy}`, `story`, `summary`, `tags`.
- [ ] **Step 4:** Tests → `story tests OK`.
- [ ] **Step 5:** Commit and push. Confirm the "Deploy AI Gateway" run is green.

### Task 2: Story Maker screen (create + save + list)

**Files:**
- Modify: `index.html`
  - STORY block before `// ── AI CRM ──`
  - `render()` route `stories`
  - More tile + sidebar entry `📖 Story Maker`
  - `_aiCall` gets an optional timeout argument
- Create: `tests/story.test.cjs`

**Interfaces:**
- Consumes: `_aiCall(action, payload, timeoutMs=35000)`.
- Produces:
  - `STORY_LEN`, `STORY_AUD`, `STORY_STYLE`
  - `openStories(tab='make')`
  - `_storyPayload(form, favs) -> payload`
  - `_storyGenerate()`
  - `async _storySave(status) -> id`
  - `_storyErr(e) -> string`. It maps a Firestore `permission-denied` to the rule message.
  - `storiesLoad()`, which fills `story.list`
  - State object `story = {tab, list, draft, busy}`
- [ ] **Step 1: Failing tests:**
  - `_storyPayload` maps the form, adds `favorites` (max 3, sliced 1200) and omits an empty incident.
  - `_storyErr({code:'permission-denied'})` gives the rule message.
  - `_storyValidate({situation:'', goal:'x'})` gives `Situation likho — kya atka hai.`
  - The generate path with an empty goal makes no fetch.
- [ ] **Step 2:** `node tests/story.test.cjs`. Expected: FAIL (markers missing).
- [ ] **Step 3: Implement.**
  - Tabs: `✍️ Banao | 📋 Stories | ⭐ Favourites | 🎬 Library`.
  - **Banao:** audience chips, situation, goal, length chips, style chips, optional incident, then Generate.
  - The result card shows the diagnosis (3 lines), title and an editable story textarea, plus buttons "🔁 Doosri style", "💾 Draft save" and "📨 Review ke liye bhejo".
  - **Stories tab:** a list with a status pill, newest first.
- [ ] **Step 4:** Tests pass, plus the syntax check.
- [ ] **Step 5:** Commit.

### Task 3: Review → approve → video workflow

**Files:**
- Modify: `index.html`, STORY block
- Test: `tests/story.test.cjs`

**Interfaces:**
- Produces:
  - `_storyCan(action, s, email, admin) -> bool`, for these actions:
    - `edit`: owner while draft, or admin while not video
    - `submit`: owner while draft
    - `approve`: admin while review or draft
    - `star`: admin
    - `addVideo`: admin, or the assignee while approved
  - `openStory(id)`
  - `_storyApprove(id)`, which writes `{status:'approved', assignee, assigneeName, approvedBy, approvedAt}` and pushes via `_postServer('tag', {leadId:'', leadName:'📖 '+title, to:[assignee], by, msg:'Story approve hui — video banao'})`
  - `_storyNotebookText(s) -> string`
  - `_storyVideoOk(url) -> bool`
  - `_storyAddVideo(id)`
- [ ] **Step 1: Failing tests:**
  - The permission matrix: a non-admin cannot approve or star; the assignee can addVideo only while approved; the owner can submit only while draft.
  - `_storyNotebookText` includes the title, the story, `Hindi`, and the minute count for the length.
  - `_storyVideoOk('javascript:x')` → false. `https://youtu.be/x` → true.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** the story modal with role-based buttons. Approve has an assignee `<select>` from `NAME_BY_EMAIL`. A WhatsApp nudge to the assignee uses `TEAM_PHONES[name]` when available.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit.

### Task 4: Favourites + Video Library

**Files:**
- Modify: `index.html`, STORY block
- Test: `tests/story.test.cjs`

**Interfaces:**
- Produces:
  - `_storyFavs(list) -> [{title,text}]`: up to 3 newest `fav`
  - `_storyLib(list, q) -> list`: only `video` status, matched over title, tags and summary
  - `_storyToggleFav(id)`
  - `_storyShare(id)`
- [ ] **Step 1: Failing tests:**
  - `_storyFavs` returns at most 3 newest favourites, trimmed.
  - `_storyLib` keeps only video stories and filters case-insensitively by a tag.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The ⭐ toggle shows in the modal for admins.
  - The Favourites tab lists `fav` stories.
  - The Library tab has a search box, with cards showing title, summary, tags, "▶️ Video" and "📲 WhatsApp" (`wa.me/?text=` with title + summary + link).
  - Generate passes `_storyFavs(story.list)`.
- [ ] **Step 4:** All suites pass. Preview at 360 px.
- [ ] **Step 5:** Commit, push, verify live, update memory, and give the user the Firestore rule snippet.
