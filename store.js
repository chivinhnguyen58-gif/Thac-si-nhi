// Lưu trữ: Firebase (đồng bộ mọi máy) hoặc chế độ thử (chỉ trên trình duyệt này).
import { FIREBASE_CONFIG } from './config.js';

export const MODE = FIREBASE_CONFIG ? 'firebase' : 'local';

// ---------- Chế độ thử: localStorage ----------
const LKEY = 'ontap:v1';
function lget() { try { return JSON.parse(localStorage.getItem(LKEY)) || {}; } catch { return {}; } }
function lset(d) { localStorage.setItem(LKEY, JSON.stringify(d)); }

const local = {
  async start(onUser) { onUser({ email: 'chế độ thử' }); },
  async login() {}, async logout() {},
  async loadAll() {
    const d = lget();
    return { lessons: d.lessons || {}, stats: d.stats || {}, attempts: d.attempts || [] };
  },
  async saveLesson(id, questions) {
    const d = lget(); d.lessons = d.lessons || {};
    if (questions.length) d.lessons[id] = { questions, updatedAt: Date.now() }; else delete d.lessons[id];
    lset(d);
  },
  async saveAttempt(att, statsByLesson) {
    const d = lget();
    d.attempts = (d.attempts || []).filter(a => a.at !== att.at); d.attempts.push({ ...att, id: 'a' + att.at });
    d.stats = d.stats || {};
    for (const [lid, s] of Object.entries(statsByLesson)) d.stats[lid] = s;
    lset(d);
  },
  async deleteAttempts(ats) {
    const d = lget(); const set = new Set(ats);
    d.attempts = (d.attempts || []).filter(a => !set.has(a.at)); lset(d);
  },
};

// ---------- Firebase ----------
// Firestore không nhận mảng lồng mảng (blanks của câu điền khuyết) và giá trị undefined.
const toDb = qs => qs.map(({ warnings, num, blanks, ...q }) => {
  const o = JSON.parse(JSON.stringify(q));
  if (blanks) o.blanks = blanks.map(alts => ({ alts }));
  return o;
});
const fromDb = qs => (qs || []).map(q => q.blanks ? { ...q, blanks: q.blanks.map(b => Array.isArray(b) ? b : b.alts) } : q);
let fb, auth, db, uid;
const remote = {
  async start(onUser) {
    fb = await import('./vendor/firebase.js');
    const app = fb.initializeApp(FIREBASE_CONFIG);
    auth = fb.getAuth(app);
    await fb.setPersistence(auth, fb.browserLocalPersistence);
    db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
    fb.onAuthStateChanged(auth, u => { uid = u ? u.uid : null; onUser(u); });
  },
  async login(email, pass) { await fb.signInWithEmailAndPassword(auth, email, pass); },
  async logout() { await fb.signOut(auth); },
  async loadAll() {
    const base = ['users', uid];
    const [ls, ss, as] = await Promise.all([
      fb.getDocs(fb.collection(db, ...base, 'lessons')),
      fb.getDocs(fb.collection(db, ...base, 'stats')),
      fb.getDocs(fb.collection(db, ...base, 'attempts')),
    ]);
    const lessons = {}, stats = {}, attempts = [];
    ls.forEach(d => { const v = d.data(); lessons[d.id] = { ...v, questions: fromDb(v.questions) }; });
    ss.forEach(d => { stats[d.id] = d.data(); });
    as.forEach(d => attempts.push({ ...d.data(), id: d.id }));
    attempts.sort((a, b) => a.at - b.at);
    return { lessons, stats, attempts };
  },
  async saveLesson(id, questions) {
    const ref = fb.doc(db, 'users', uid, 'lessons', id);
    if (questions.length) await fb.setDoc(ref, { questions: toDb(questions), updatedAt: Date.now() });
    else await fb.deleteDoc(ref);
  },
  async saveAttempt(att, statsByLesson) {
    await fb.setDoc(fb.doc(db, 'users', uid, 'attempts', 'a' + att.at), att);
    await Promise.all(Object.entries(statsByLesson).map(([lid, s]) =>
      fb.setDoc(fb.doc(db, 'users', uid, 'stats', lid), s)));
  },
  async deleteAttempts(ats) {
    await Promise.all(ats.map(at => fb.deleteDoc(fb.doc(db, 'users', uid, 'attempts', 'a' + at))));
  },
};

export const store = MODE === 'firebase' ? remote : local;
