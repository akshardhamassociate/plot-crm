// Break check — GitHub Actions har 15 min (office time). Niyam index.html ke "BREAK" block se (app jaise hi).
//  remind: break ka time nikla → us bande ko ek hi baar phone notification
//  eod:    7 baje tak (ya pichhle din ka) break band nahi hua → band + "wapas nahi aaye" laal nishaan (sirf ginti)
// Env FIREBASE_SA = Firebase service-account JSON (GitHub secret). Sirf brkOpen==true wale docs padhta hai (quota).
const fs = require('fs'), vm = require('vm');
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const B = {}; vm.createContext(B); vm.runInContext(html.slice(html.indexOf('// ── BREAK ──'), html.indexOf('// ── /BREAK ──')), B);
const APP_URL = 'https://akshardhamassociate.github.io/plot-crm/#att';
const ist = new Date(Date.now() + 5.5 * 3600e3).toISOString(), day = ist.slice(0, 10), now = ist.slice(11, 16);

(async () => {
  const snap = await db.collection('attendance').where('brkOpen', '==', true).get();
  let reminded = 0, closed = 0, sent = 0;
  for (const d of snap.docs) {
    const r = d.data(), b = r.brk, due = B.brkDue(r, day, now);
    if (!b) { await d.ref.set({ brkOpen: false }, { merge: true }); continue; }
    if (due === 'eod') {
      await d.ref.set({ brk: null, brkOpen: false, breaks: admin.firestore.FieldValue.arrayUnion(B.brkClose(b, now, 'eod')) }, { merge: true });
      closed++; continue;
    }
    if (due !== 'remind') continue;
    await d.ref.set({ brk: { ...b, reminded: true } }, { merge: true }); reminded++;
    const t = await db.collection('tokens').where('nameKey', '==', (r.nameKey || '').toLowerCase()).get();
    const tokens = t.docs.map(x => x.data().token).filter(Boolean);
    if (!tokens.length) continue;
    const BRK = vm.runInContext('BRK', B), K = BRK[b.k] || BRK.custom;
    const res = await admin.messaging().sendEachForMulticast({
      tokens,
      notification: { title: `${K.e} ${K.l} ${B.brkFmt(b.to)} tak tha`, body: 'Office pahunch kar Plot CRM kholo — break apne aap band ho jayega.' },
      android: { priority: 'high', notification: { channelId: 'reminders', sound: 'default' } },
      webpush: { fcmOptions: { link: APP_URL } }
    });
    sent += res.successCount;
  }
  console.log(`[${day} ${now}] open breaks: ${snap.size}, reminded: ${reminded}, closed (eod): ${closed}, sent: ${sent}`);
})().catch(e => { console.error(e); process.exit(1); });
