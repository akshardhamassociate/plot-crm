# Plot CRM AI Communicator — Phase 2A spec

Agreed with Krishan on 2026-12-01. Source: the "Akshardham AI Communication Suite" brief, Module 2, adapted to the real Plot CRM (Firestore, not Sheets).

## What the user gets
1. **Rishta fields on every lead** (all optional):
   - Contact type: Customer Lead · Agent/Partner · Referrer · Colonizer · Legal/Conversion · Sarpanch/Influencer · Trainer/Other service · Vendor/Thekedar
   - Rishta notes
   - Zaroori tarikhein
   - "STOP bola" (opt-out)
   - The existing **Line of Action** (`L.lineOfAction`) is reused, not duplicated.
2. **"✨ Message banao" on the lead page.**
   - AI reads the lead (name, stage, colony, recent follow-ups, rishta fields, line of action) and gives 3 drafts: short / medium / detailed.
   - The user edits a draft, then taps WhatsApp, which opens that lead's own number.
   - The lead records "AI message bheja · date".
3. **Post-call suggestion.** When a follow-up is saved with result 📵 Nahi uthaya or 🤔 Soch raha, a polite follow-up draft pops up, one tap to WhatsApp. This happens in Plot CRM (Add follow-up) and in Smart Call Log (call modal, status nopick/think).
4. **"Reply aaya."** The user pastes the customer's WhatsApp reply. AI returns: summary, mood (positive/neutral/negative), suggested stage, next follow-up date, next action, next message draft. "Haan, update karo" saves a follow-up entry (so reminders work as today) and the stage change.

## Hard rules
- AI never sends anything. A human taps WhatsApp.
- AI never invents prices, plot details, dates, offers or promises.
- Opt-out leads (`optOut`) get no AI drafts.
- Every AI call goes through the existing AI Gateway, with Plot CRM login (idt), and is logged in Usage_Log.
- No new APK. UI text is Hinglish; mobile-first; existing colours.
