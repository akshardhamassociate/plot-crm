# Plot CRM Story Maker — spec

Agreed with the user on 2026-12-02 from a meeting transcript. The base is the existing ASOS artifact (https://claude.ai/artifact/XgNkXtQMrBrD7GJjCaodSo). ASOS stays untouched; this is the same logic, only for Akshardham.

## ASOS logic to keep
- **Diagnose first, story second.** Diagnosis covers current psychology → desired psychology → barriers → story strategy (from ASOS's category list).
- **Story structure:** Character → Goal → Conflict → Decision → Action → Transformation → Lesson → Call To Action. The customer is the hero; Akshardham is the guide.
- **Ethical persuasion only.** Never fabricate facts presented as true. If no real incident is given, the story is "fictional but realistic".
- **Styles:** Emotional / Logical / Inspirational.

## What changes vs ASOS
- **Business is fixed** to Akshardham Associates, so there's no industry, product or company form.
- **Four inputs only:**
  - Audience: Customer / Agent-Partner / Colonizer / Sarpanch-Influencer / Team member / Thekedar-Vendor
  - Situation (what is stuck)
  - What we want them to do
  - Length: 30 sec / 1 / 3 / 5 / 10 min
- Optional: a real incident ("sachchi ghatna"), and the style (default Emotional).
- **One AI call** returns a short diagnosis (shown as 3 lines) plus one full story in simple Hindi (Devanagari) for narration/video, with a title, a 2-line summary and tags. "Doosri style me" regenerates the story in another style.
- **⭐ Favourites:** admin-starred stories are sent to the AI (max 3, trimmed) as taste examples.
- **AI runs through the existing AI Gateway** (Gemini, Plot CRM login, Usage_Log). No key in the frontend.

## Workflow (Firestore collection `stories`)
1. **draft:** any team member generates a story, edits it, and saves it.
2. **review:** the creator taps "Review ke liye bhejo".
3. **approved:** an admin (`isAdmin()` = ADMIN_EMAILS) edits if needed, then approves and picks the video maker from the team list. The assignee gets an app push (reusing the `tag` push) plus an optional WhatsApp nudge.
4. **video:** the assignee (or an admin) taps "📋 NotebookLM ke liye copy", makes the video in NotebookLM by hand, then pastes the video link. The story enters the 🎬 Video Library. There is no official NotebookLM video API (the Enterprise API is audio only), so this step stays manual.
5. **Library:** shows all `video` stories with search over title and tags, and 📲 WhatsApp share (title + link).

## Rules
- AI never sends anything. Humans share.
- Firestore needs a rule for `stories` (read/write for signed-in users). The user adds it in the console, and the app shows a clear message if it is missing.
- UI text is Hinglish, the story text is Hindi; mobile-first; existing colours; no new APK.
