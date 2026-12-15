import { CATALOG, findLesson } from './catalog.js';
import { parseQuestions, questionsToText, checkBlank } from './parser.js';
import { store, MODE } from './store.js';

const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LET = 'ABCDEF';

let data = { lessons: {}, stats: {}, attempts: [] };
let user = null;
const prefs = Object.assign({ subject: 'sinhly', shuffleQ: true, shuffleO: true, fillMode: 'type', pick: 'all', n: 10 },
  JSON.parse(localStorage.getItem('ontap:prefs') || '{}'));
const savePrefs = () => localStorage.setItem('ontap:prefs', JSON.stringify(prefs));

// ---------------- Điều hướng ----------------
const stack = [];
let leaveGuard = null;
function go(fn, { replace = false } = {}) {
  if (replace && stack.length) stack[stack.length - 1] = fn;
  else { stack.push(fn); if (stack.length > 1) history.pushState({ d: stack.length }, ''); }
  draw();
}
function back() {
  if (leaveGuard && !leaveGuard()) return false;
  leaveGuard = null;
  if (stack.length > 1) { stack.pop(); draw(); }
  return true;
}
function home() { leaveGuard = null; stack.length = 1; draw(); }
window.addEventListener('popstate', () => {
  if (stack.length <= 1) return;
  if (!back()) history.pushState({ d: stack.length }, '');
});
$('#back').onclick = () => history.back();
function draw() {
  window.scrollTo(0, 0);
  $('#back').hidden = stack.length <= 1;
  stack[stack.length - 1]();
}
function setTitle(t) { $('#title').textContent = t; document.title = t + ' · Ôn tập'; }
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2400);
}

// ---------------- Số liệu ----------------
const qsOf = id => data.lessons[id]?.questions || [];
// Mọi số liệu trên trang chủ tính lại từ các lần làm còn lưu, nên xoá lần làm là số liệu cập nhật theo.
function lessonInfo(id) {
  const qs = qsOf(id);
  const atts = data.attempts.filter(a => a.lessonId === id && a.kind).sort((x, y) => x.at - y.at);
  const lastOk = {};
  for (const a of atts) for (const it of a.items || []) if (it.l === id && !it.skip) lastOk[it.q] = it.ok;
  let wrong = 0, fresh = 0;
  for (const q of qs) { if (!(q.id in lastOk)) fresh++; else if (!lastOk[q.id]) wrong++; }
  const lastOf = k => atts.filter(a => a.kind === k).pop();
  const mcq = qs.filter(q => q.type === 'mcq').length;
  return { n: qs.length, wrong, fresh, tries: atts.length, lastM: lastOf('mcq'), lastF: lastOf('fill'), mcq, fill: qs.length - mcq };
}
const PASS = 90; // mốc đạt
const cheer = v => v >= 100 ? ' <span class="pill ok">Quá dữ cục dàng ới chụt chụt</span>' : v >= 90 ? ' <span class="pill ok">Giỏi lắm bby</span>' : '';
const mins = ms => ms < 60000 ? 'dưới 1 phút' : Math.round(ms / 60000) + ' phút';
const scoreAtt = a => a.score ?? Math.round(100 * a.correct / a.total);
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
function allWrong() {
  const out = [];
  for (const [lid, l] of Object.entries(data.lessons)) {
    const st = data.stats[lid] || {};
    for (const q of l.questions) if (st[q.id] && !st[q.id].last) out.push({ lessonId: lid, q });
  }
  return out;
}
function fmtDate(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

// ---------------- Màn hình: đăng nhập ----------------
function screenLogin(err) {
  setTitle('Ôn tập');
  $('#menu').hidden = true;
  view.innerHTML = `
    <div class="card">
      <h2 style="margin-top:0">Đăng nhập</h2>
      <p class="muted small">Mỗi máy chỉ cần đăng nhập một lần, app sẽ nhớ.</p>
      <form id="f">
        <label class="field"><span>Email</span><input type="email" id="em" autocomplete="username" required></label>
        <label class="field"><span>Mật khẩu</span><input type="password" id="pw" autocomplete="current-password" required></label>
        ${err ? `<p class="notice">${esc(err)}</p>` : ''}
        <button class="btn primary block" type="submit">Đăng nhập</button>
      </form>
    </div>`;
  $('#f').onsubmit = async e => {
    e.preventDefault();
    e.submitter && (e.submitter.disabled = true);
    try { await store.login($('#em').value.trim(), $('#pw').value); }
    catch (x) { screenLogin('Sai email hoặc mật khẩu, hoặc chưa có mạng. (' + (x.code || x.message) + ')'); }
  };
}

// ---------------- Màn hình: trang chủ ----------------
function screenHome() {
  setTitle('Ôn tập');
  const subj = CATALOG.find(s => s.id === prefs.subject) || CATALOG[0];
  let total = 0, lessonsWith = 0;
  for (const l of Object.values(data.lessons)) { total += l.questions.length; lessonsWith++; }
  view.innerHTML = `
    ${MODE === 'local' ? `<p class="notice">Đang chạy <b>chế độ thử</b>: dữ liệu chỉ lưu trên trình duyệt của máy này. Khi gắn Firebase, dữ liệu sẽ đồng bộ giữa máy tính và điện thoại.</p>` : ''}
    <div class="tabs">${CATALOG.map(s => `<button data-s="${s.id}" class="${s.id === subj.id ? 'on' : ''}">${esc(s.name)}</button>`).join('')}</div>
    <p class="muted small center" style="margin:10px 0 0">${total} câu hỏi trong ${lessonsWith} bài</p>
    ${subj.topics.map(t => `
      <h3>${esc(t.name)}</h3>
      <div class="list">${t.lessons.map(l => {
        const i = lessonInfo(l.id);
        const sub = !i.n ? 'Chưa có câu hỏi'
          : [`${i.n} câu`, i.tries && i.wrong ? `<span class="pill bad">${i.wrong} sai</span>` : '',
             i.lastM ? `TN gần nhất ${scoreAtt(i.lastM)}%${cheer(scoreAtt(i.lastM))}` : '', i.lastF ? `ĐK gần nhất ${scoreAtt(i.lastF)}%${cheer(scoreAtt(i.lastF))}` : ''].filter(Boolean).join(' · ');
        return `<div class="row" data-l="${l.id}"><div class="main"><div>${esc(l.name)}</div><div class="sub">${sub}</div></div><span class="chev">›</span></div>`;
      }).join('')}</div>`).join('')}`;
  view.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { prefs.subject = b.dataset.s; savePrefs(); draw(); });
  view.querySelectorAll('[data-l]').forEach(r => r.onclick = () => go(() => screenLesson(r.dataset.l)));
}

// ---------------- Màn hình: một bài ----------------
function screenLesson(id) {
  const { lesson, topic, subject } = findLesson(id);
  setTitle(lesson.name);
  const all = qsOf(id);
  const atts = data.attempts.filter(a => a.lessonId === id);
  const KINDS = [{ k: 'mcq', name: 'Trắc nghiệm' }, { k: 'fill', name: 'Điền khuyết' }];
  const part = ({ k, name }) => {
    const qs = all.filter(q => q.type === k);
    const mine = atts.filter(a => a.kind === k);
    const last = mine[mine.length - 1];
    return `<div class="card">
      <div style="display:flex;align-items:center;gap:8px"><b style="flex:1;font-size:17px">${name}</b>
        ${last ? `<span class="pill ${scoreAtt(last) >= PASS ? 'ok' : scoreAtt(last) >= 50 ? 'warn' : 'bad'}">lần gần nhất ${scoreAtt(last)}%</span>` : ''}</div>
      <div class="muted small">${qs.length ? `${qs.length} câu · đã làm ${mine.length} lần` : 'Chưa có câu hỏi'}</div>
      ${qs.length && k === 'fill' ? `<div class="field"><span>Cách làm</span>
        <select id="fm"><option value="type">Tự gõ đáp án</option><option value="reveal">Bấm vào ô trống để xem đáp án</option></select></div>` : ''}
      ${mine.length > 1 ? `<div class="spark">${chartSvg(mine.slice(-100))}</div>` : ''}
      ${qs.length ? `<div class="btns"><button class="btn primary" data-start="${k}">Làm ${name.toLowerCase()}</button>${mine.length ? `<button class="btn" data-stats="${k}">Thống kê</button>` : ''}</div>` : ''}
    </div>`;
  };
  view.innerHTML = `
    <p class="muted small" style="margin:0 4px">${esc(subject.name)} › ${esc(topic.name)}</p>
    <h2 style="margin-top:4px">${esc(lesson.name)}</h2>
    ${KINDS.map(part).join('')}
    ${all.length ? `<label class="chk"><input type="checkbox" id="sq" ${prefs.shuffleQ ? 'checked' : ''}> Trộn thứ tự câu</label>
    <label class="chk"><input type="checkbox" id="so" ${prefs.shuffleO ? 'checked' : ''}> Trộn thứ tự đáp án A, B, C, D</label>` : ''}
    <div class="btns"><button class="btn" id="add">Thêm câu hỏi</button>${all.length ? `<button class="btn" id="edit">Sửa câu hỏi</button>` : ''}</div>
    `;
  $('#add').onclick = () => go(() => screenEditor(id, 'add'));
  if ($('#edit')) $('#edit').onclick = () => go(() => screenEditor(id, 'edit'));
  if ($('#fm')) $('#fm').value = prefs.fillMode || 'type';
  view.querySelectorAll('[data-stats]').forEach(b => b.onclick = () => go(() => screenStats(id, b.dataset.stats)));
  view.querySelectorAll('[data-start]').forEach(b => b.onclick = () => {
    const k = b.dataset.start;
    Object.assign(prefs, { shuffleQ: $('#sq').checked, shuffleO: $('#so').checked, fillMode: $('#fm') ? $('#fm').value : prefs.fillMode });
    savePrefs();
    let items = all.filter(q => q.type === k).map(q => ({ lessonId: id, q }));
    if (prefs.shuffleQ) items = shuffle(items);
    startQuiz(items, { lessonId: id, title: lesson.name + ' · ' + (k === 'fill' ? 'Điền khuyết' : 'Trắc nghiệm'), kind: k });
  });
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------- Làm bài ----------------
let S = null; // phiên làm bài
function startQuiz(items, { lessonId, title, kind, replace = false }) {
  if (!items.length) return toast('Không có câu nào để làm');
  items = items.map(it => {
    const q = it.q;
    if (q.type !== 'mcq' || !prefs.shuffleO) return { ...it, view: q };
    // không trộn khi có lựa chọn kiểu "Tất cả đều đúng/sai", "A và B"...
    if (q.options.some(o => /t[aấ]t c[aả]|c[aả] [a-f] v[aà]|\b[A-F] v[aà] [A-F]\b|đ[eề]u (đ[uú]ng|sai)|kh[oô]ng c[oó] c[aâ]u n[aà]o/i.test(o))) return { ...it, view: q };
    const order = shuffle(q.options.map((_, i) => i));
    return { ...it, view: { ...q, options: order.map(i => q.options[i]), answer: q.answer.map(a => order.indexOf(a)) } };
  });
  S = { items, idx: 0, answers: items.map(() => ({ given: null, ok: null, score: 0 })), fillMode: prefs.fillMode,
    lessonId, title, kind, startedAt: Date.now(), done: false, statsBase: JSON.parse(JSON.stringify(data.stats)) };
  leaveGuard = () => S.done || !S.answers.some(a => a.given != null || a.self != null) || confirm('Thoát bài đang làm? Kết quả lần này sẽ không được lưu.');
  go(screenQuiz, { replace });
}

// Điểm 1 câu (0..1). Điền khuyết tự gõ: chấm theo tỉ lệ ô đúng. Chế độ xem đáp án: theo tự đánh giá.
function scoreOf(it, a) {
  const q = it.view;
  if (a.override) return 1;
  if (q.type === 'mcq') {
    const g = (a.given || []).slice().sort(), k = q.answer.slice().sort();
    return g.length === k.length && g.every((v, i) => v === k[i]) ? 1 : 0;
  }
  if (a.self != null) return a.self ? 1 : 0;
  if (!q.blanks.length) return 0;
  return q.blanks.filter((acc, i) => checkBlank((a.given || [])[i], acc)).length / q.blanks.length;
}
const isAnswered = a => a.given != null || a.self != null;

function screenQuiz() {
  const it = S.items[S.idx], q = it.view, ans = S.answers[S.idx];
  const n = S.items.length;
  setTitle(S.title);
  const multi = q.type === 'mcq' && q.answer.length > 1;
  const reveal = q.type === 'fill' && S.fillMode === 'reveal';
  let body = '';
  if (q.type === 'mcq') {
    body = `<div class="stem">${esc(q.stem)}</div>${multi ? `<p class="muted small">Chọn ${q.answer.length} đáp án</p>` : ''}` +
      q.options.map((o, i) => `<button class="opt ${(ans.given || []).includes(i) ? 'sel' : ''} ${multi && ans.kb === i ? 'kb' : ''}" data-o="${i}"><span class="k">${LET[i]}</span><span>${esc(o)}</span></button>`).join('');
  } else {
    let k = 0;
    const parts = q.stem.split(/(\[[^\]]*\])/);
    ans.shown = ans.shown || [];
    body = `<div class="stem">${parts.map(p => {
      if (!/^\[.*\]$/.test(p)) return esc(p);
      const i = k++;
      if (reveal) return ans.shown[i]
        ? `<span class="chip shown">${esc(q.blanks[i].join(' / '))}</span>`
        : `<button class="chip" data-r="${i}">bấm để xem</button>`;
      const val = (ans.given || [])[i] || '';
      return `<input class="blank" data-b="${i}" value="${esc(val)}" size="${Math.max(6, Math.min(30, (q.blanks[i][0] || '').length + 2))}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
    }).join('')}</div>`;
    if (reveal) {
      const all = q.blanks.length && ans.shown.filter(Boolean).length === q.blanks.length;
      body += `<div class="btns">${all ? '' : `<button class="btn" id="showall">Xem hết đáp án</button>`}</div>
        <p class="muted small" style="margin:4px 0">Anh tự đánh giá câu này:</p>
        <div class="btns"><button class="btn ${ans.self === true ? 'primary' : ''}" id="selfok">Nhớ đúng</button>
        <button class="btn ${ans.self === false ? 'primary' : ''}" id="selfno">Chưa nhớ</button></div>`;
    }
  }
  const answered = S.answers.filter(isAnswered).length;
  const isLast = S.idx === n - 1;
  view.innerHTML = `
    <div class="muted small">Câu ${S.idx + 1}/${n} · đã làm ${answered}${S.lessonId === 'review' ? ' · ' + esc(findLesson(it.lessonId).lesson.name) : ''}</div>
    <div class="progress"><div style="width:${pct(answered, n)}%"></div></div>
    <div class="card">${body}</div>
    <div class="btns"><button class="btn" id="prev" ${S.idx ? '' : 'disabled'}>‹ Câu trước</button>
      ${isLast ? `<button class="btn primary" id="submit">Nộp bài</button>` : `<button class="btn primary" id="next">Câu tiếp ›</button>`}</div>
    <div class="navq">${S.items.map((_, i) => `<button data-j="${i}" class="${isAnswered(S.answers[i]) ? 'done' : ''} ${i === S.idx ? 'cur' : ''}">${i + 1}</button>`).join('')}</div>
    ${!isLast ? `<button class="btn block" id="submit">Nộp bài (${answered}/${n} câu đã làm)</button>` : ''}
    ${q.type === 'mcq' && matchMedia('(pointer:fine)').matches ? `<p class="muted small center">Phím tắt: ← → chuyển câu · ↑ ↓ chọn đáp án · A B C D</p>` : ''}`;

  const markNav = () => { const nb = view.querySelector(`[data-j="${S.idx}"]`); nb && nb.classList.toggle('done', isAnswered(ans)); };
  view.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const i = +b.dataset.o;
    if (multi) { const g = new Set(ans.given || []); g.has(i) ? g.delete(i) : g.add(i); ans.given = g.size ? [...g] : null; }
    else ans.given = [i];
    screenQuiz();
  });
  view.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { ans.shown[+b.dataset.r] = true; screenQuiz(); });
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#showall', () => { q.blanks.forEach((_, i) => { ans.shown[i] = true; }); screenQuiz(); });
  on('#selfok', () => { ans.self = true; screenQuiz(); });
  on('#selfno', () => { ans.self = false; screenQuiz(); });
  const blanks = [...view.querySelectorAll('[data-b]')];
  blanks.forEach((inp, i) => {
    inp.oninput = () => { const g = blanks.map(x => x.value); ans.given = g.some(v => v.trim()) ? g : null; markNav(); };
    inp.onkeydown = e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (i < blanks.length - 1) blanks[i + 1].focus(); else ($('#next') || $('#submit'))?.click();
    };
  });
  if (blanks.length && matchMedia('(pointer:fine)').matches) blanks[0].focus();
  on('#next', () => { S.idx++; screenQuiz(); window.scrollTo(0, 0); });
  on('#prev', () => { S.idx--; screenQuiz(); });
  view.querySelectorAll('#submit').forEach(b => b.onclick = () => {
    const left = n - S.answers.filter(isAnswered).length;
    if (left && !confirm(`Còn ${left} câu chưa làm (tính 0 điểm). Nộp bài luôn?`)) return;
    finish();
  });
  view.querySelectorAll('[data-j]').forEach(b => b.onclick = () => { S.idx = +b.dataset.j; screenQuiz(); });
}

// Bàn phím (phần trắc nghiệm): ← → chuyển câu, ↑ ↓ chọn đáp án, A-F hoặc 1-6 chọn nhanh, Enter sang câu tiếp
document.addEventListener('keydown', e => {
  if (!S || S.done || stack[stack.length - 1] !== screenQuiz) return;
  if (e.target.closest && e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
  const it = S.items[S.idx], q = it.view, ans = S.answers[S.idx], n = S.items.length;
  if (e.key === 'ArrowRight' || e.key === 'Enter') { if (S.idx < n - 1) { S.idx++; screenQuiz(); } e.preventDefault(); return; }
  if (e.key === 'ArrowLeft') { if (S.idx > 0) { S.idx--; screenQuiz(); } e.preventDefault(); return; }
  if (q.type !== 'mcq') return;
  const multi = q.answer.length > 1;
  let pick = null;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const cur = ans.kb ?? (ans.given && ans.given.length ? ans.given[ans.given.length - 1] : -1);
    pick = e.key === 'ArrowDown' ? Math.min(q.options.length - 1, cur + 1) : Math.max(0, cur < 0 ? 0 : cur - 1);
    ans.kb = pick;
    if (!multi) ans.given = [pick];
    e.preventDefault(); screenQuiz(); return;
  }
  const k = e.key.toUpperCase();
  const idx = /^[A-F]$/.test(k) ? LET.indexOf(k) : /^[1-6]$/.test(k) ? +k - 1 : (e.key === ' ' && multi ? ans.kb : -1);
  if (idx == null || idx < 0 || idx >= q.options.length) return;
  e.preventDefault();
  if (multi) { const g = new Set(ans.given || []); g.has(idx) ? g.delete(idx) : g.add(idx); ans.given = g.size ? [...g] : null; ans.kb = idx; }
  else ans.given = [idx];
  screenQuiz();
});

async function finish() {
  S.answers.forEach((a, i) => { a.score = scoreOf(S.items[i], a); a.ok = a.score === 1; });
  S.done = true;
  await saveResult();
}
async function saveResult() {
  const now = S.finishedAt || (S.finishedAt = Date.now());
  const n = S.items.length;
  const correct = S.answers.filter(a => a.ok).length;
  const score = Math.round(100 * S.answers.reduce((s, a) => s + a.score, 0) / n);
  const touched = {};
  S.items.forEach((it, i) => {
    const base = S.statsBase[it.lessonId] || {};
    const st = touched[it.lessonId] || (touched[it.lessonId] = { ...(data.stats[it.lessonId] || {}) });
    const prev = base[it.q.id] || { r: 0, w: 0 };
    const ok = S.answers[i].ok;
    st[it.q.id] = { r: prev.r + (ok ? 1 : 0), w: prev.w + (ok ? 0 : 1), last: ok, at: now };
  });
  const att = { lessonId: S.lessonId, kind: S.kind || null, at: now, durationSec: Math.round((now - S.startedAt) / 1000), total: n, correct, score,
    items: S.items.map((it, i) => ({ l: it.lessonId, q: it.q.id, ok: S.answers[i].ok, s: Math.round(S.answers[i].score * 100) / 100, skip: !isAnswered(S.answers[i]) })) };
  Object.assign(data.stats, touched);
  if (S.attIdx != null) data.attempts[S.attIdx] = att; else { S.attIdx = data.attempts.length; data.attempts.push(att); }
  leaveGuard = null;
  if (!S.saved) go(screenResult, { replace: true }); else screenResult();
  try { await store.saveAttempt(att, touched, S.saved); S.saved = S.saved || att.at; if (att.kind) await pruneAttempts(att.lessonId, att.kind); }
  catch (e) { toast('Chưa lưu được kết quả lên máy chủ: ' + (e.code || e.message)); }
}

function screenResult() {
  const n = S.items.length, correct = S.answers.filter(a => a.ok).length;
  const score = Math.round(100 * S.answers.reduce((s, a) => s + a.score, 0) / n);
  const wrongItems = S.items.filter((_, i) => !S.answers[i].ok);
  setTitle('Kết quả');
  view.innerHTML = `
    <div class="card center">
      <div class="muted">${esc(S.title)}</div>
      <div class="big">${score}%</div>
      <div class="pill ${score >= PASS ? 'ok' : score >= 50 ? 'warn' : 'bad'}">${correct}/${n} câu đúng hoàn toàn · ${mins(S.finishedAt - S.startedAt)}</div>
    </div>
    <div class="btns">
      ${wrongItems.length ? `<button class="btn primary" id="redo">Làm lại ${wrongItems.length} câu chưa đúng</button>` : ''}
      <button class="btn" id="out">Xong</button>
    </div>
    <h3>Xem lại</h3>
    <div class="card">${S.items.map((it, i) => {
      const q = it.view, a = S.answers[i];
      const tag = a.ok ? 'Đúng' : a.score > 0 ? `Đúng ${Math.round(a.score * 100)}%` : (isAnswered(a) ? 'Sai' : 'Chưa làm');
      let detail;
      if (q.type === 'mcq') {
        detail = `<div style="white-space:pre-wrap;margin-top:6px">${esc(q.stem)}</div><ol type="A">${q.options.map((o, j) => `<li class="${q.answer.includes(j) ? 'ans' : ''}">${esc(o)}${(a.given || []).includes(j) && !q.answer.includes(j) ? ' <span class="pill bad">anh chọn</span>' : ''}</li>`).join('')}</ol>`;
      } else {
        let k = 0;
        detail = `<div style="white-space:pre-wrap;margin-top:6px">${esc(q.stem).replace(/\[[^\]]*\]/g, () => {
          const j = k++, right = esc(q.blanks[j].join(' / '));
          if (a.self != null || !a.given) return `<b class="fix">${right}</b>`;
          const g = a.given[j] || '';
          return checkBlank(g, q.blanks[j]) ? `<b class="fix">${esc(g)}</b>` : `<s>${esc(g || '…')}</s> <b class="fix">${right}</b>`;
        })}</div>${a.self != null ? '<div class="muted small">Tự đánh giá</div>' : ''}
        ${q.type === 'fill' && a.self == null && !a.ok && a.given ? `<button class="btn small" data-ovr="${i}" style="min-height:34px;padding:4px 10px;margin-top:6px">Gõ khác nhưng đúng ý, tính là đúng</button>` : ''}`;
      }
      return `<div class="qprev"><span class="pill ${a.ok ? 'ok' : a.score > 0 ? 'warn' : 'bad'}">${i + 1}. ${tag}</span>${detail}
        ${q.explain ? `<details><summary>Giải thích</summary><div class="explain">${esc(q.explain)}</div></details>` : ''}</div>`;
    }).join('')}</div>`;
  $('#out').onclick = () => history.back();
  const r = $('#redo');
  if (r) r.onclick = () => startQuiz(wrongItems.map(it => ({ lessonId: it.lessonId, q: it.q })), { lessonId: S.lessonId, title: S.title, kind: S.kind, replace: true });
  view.querySelectorAll('[data-ovr]').forEach(b => b.onclick = () => {
    const a = S.answers[+b.dataset.ovr]; a.override = true; a.score = 1; a.ok = true;
    const y = window.scrollY; saveResult().then(() => window.scrollTo(0, y));
  });
}

// ---------------- Thống kê điểm ----------------
const MAX_ATTEMPTS = 100;
const attemptsOf = (id, kind) => data.attempts.filter(a => a.lessonId === id && a.kind === kind).sort((a, b) => a.at - b.at);
const KIND_NAME = { mcq: 'Trắc nghiệm', fill: 'Điền khuyết' };

function chartSvg(atts) {
  const W = 640, H = 220, L = 34, R = 10, T = 12, B = 26;
  const n = atts.length;
  const x = i => n === 1 ? L + (W - L - R) / 2 : L + i * (W - L - R) / (n - 1);
  const y = v => T + (100 - v) * (H - T - B) / 100;
  const grid = [0, 50, PASS, 100].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g${v === PASS ? ' g80' : ''}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const pts = atts.map((a, i) => `${x(i).toFixed(1)},${y(scoreAtt(a)).toFixed(1)}`).join(' ');
  const dots = n <= 40 ? atts.map((a, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(scoreAtt(a)).toFixed(1)}" r="3.5"><title>Lần ${i + 1}: ${scoreAtt(a)}% (${fmtDate(a.at)})</title></circle>`).join('') : '';
  const ticks = [0, n - 1].filter((v, i, s) => s.indexOf(v) === i).map(i => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 && n > 1 ? 'start' : 'end'}">Lần ${i + 1}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Điểm qua các lần làm">${grid}
    <polyline points="${pts}" class="ln"/>${dots}${ticks}</svg>`;
}

function screenStats(id, kind) {
  const { lesson } = findLesson(id);
  setTitle('Thống kê');
  const atts = attemptsOf(id, kind);
  const sc = atts.map(scoreAtt);
  const avg = sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : 0;
  const recent = sc.slice(-5);
  const avg5 = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : 0;
  view.innerHTML = `
    <h2 style="margin-top:0">${esc(lesson.name)} · ${KIND_NAME[kind]}</h2>
    ${!atts.length ? '<p class="muted">Chưa có lần làm nào.</p>' : `
    <div class="tiles">
      <div class="tile"><div class="v">${atts.length}</div><div class="k">lần làm</div></div>
      <div class="tile"><div class="v">${sc[sc.length - 1]}%</div><div class="k">gần nhất</div></div>
      <div class="tile"><div class="v">${avg5}%</div><div class="k">TB 5 lần gần</div></div>
      <div class="tile"><div class="v">${Math.max(...sc)}%</div><div class="k">cao nhất</div></div>
      <div class="tile"><div class="v">${avg}%</div><div class="k">TB tất cả</div></div>
    </div>
    <div class="card">${chartSvg(atts)}<div class="muted small center">Điểm (%) qua từng lần làm · đường nét đứt là mốc đạt ${PASS}%</div></div>
    <h3>Từng lần làm (lưu tối đa ${MAX_ATTEMPTS} lần gần nhất)</h3>
    <div class="list">${atts.slice().reverse().map((a, j) =>
      `<div class="row" style="cursor:default"><div class="main">Lần ${atts.length - j} · ${fmtFull(a.at)}<div class="sub">${a.total} câu · ${a.correct} câu đúng hoàn toàn · ${mins((a.durationSec || 0) * 1000)}</div></div><span class="pill ${scoreAtt(a) >= PASS ? 'ok' : scoreAtt(a) >= 50 ? 'warn' : 'bad'}">${scoreAtt(a)}%</span><button class="icon del" data-del="${a.at}" aria-label="Xoá lần làm này" title="Xoá lần làm này">🗑</button></div>`).join('')}</div>`}`;
  view.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
    const at = +btn.dataset.del;
    if (!confirm(`Xoá lần làm lúc ${fmtFull(at)}? Không khôi phục được.`)) return;
    try {
      await store.deleteAttempts([at]);
      data.attempts = data.attempts.filter(x => x.at !== at);
      toast('Đã xoá'); screenStats(id, kind);
    } catch (e) { toast('Chưa xoá được: ' + (e.code || e.message)); }
  });
}

function fmtFull(ms) {
  const d = new Date(ms), p2 = v => String(v).padStart(2, '0');
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

// Giữ tối đa 100 lần làm cho mỗi phần của mỗi bài
async function pruneAttempts(id, kind) {
  const atts = attemptsOf(id, kind);
  if (atts.length <= MAX_ATTEMPTS) return;
  const old = atts.slice(0, atts.length - MAX_ATTEMPTS);
  const ids = new Set(old.map(a => a.at));
  data.attempts = data.attempts.filter(a => !(a.lessonId === id && a.kind === kind && ids.has(a.at)));
  try { await store.deleteAttempts(old.map(a => a.at)); } catch (e) { /* thử lại lần sau */ }
}

// ---------------- Thêm / sửa câu hỏi ----------------
const GEMINI_PROMPT = `Chép lại các câu hỏi trong ảnh/tài liệu này theo đúng định dạng dưới đây, không thêm lời dẫn, không dùng markdown (không in đậm, không gạch đầu dòng).

Bỏ hết chữ thừa của màn hình (giờ, email, điểm, tỉ lệ đúng, "Đáp án của học viên", "Đạt điểm"…). Nếu câu hỏi và các lựa chọn bị xen lẫn, hãy ghép lại cho đúng câu. Sửa lỗi chính tả do nhận dạng chữ nhưng không đổi nội dung chuyên môn. Câu nào không rõ đáp án đúng thì ghi "Đáp án: ?".

Trắc nghiệm:
Câu 1. Nội dung câu hỏi?
A. Lựa chọn
B. Lựa chọn
C. Lựa chọn
D. Lựa chọn
Đáp án: C
Giải thích: Nội dung giải thích (nếu có)

Điền khuyết (chữ cần điền đặt trong ngoặc vuông, nhiều cách viết đúng ngăn bằng dấu |):
Câu 2. Liều adrenaline trong ngưng tim người lớn là [1 mg] tiêm tĩnh mạch mỗi [3-5 phút|3 - 5 phút].
Giải thích: Nội dung giải thích (nếu có)

Mỗi câu cách nhau một dòng trống.`;

function screenEditor(id, mode) {
  const { lesson } = findLesson(id);
  const existing = qsOf(id);
  setTitle(mode === 'add' ? 'Thêm câu hỏi' : 'Sửa câu hỏi');
  const draftKey = 'ontap:draft:' + id + ':' + mode;
  const initial = mode === 'edit' ? questionsToText(existing) : (localStorage.getItem(draftKey) || '');
  view.innerHTML = `
    <h2 style="margin-top:0">${esc(lesson.name)}</h2>
    ${mode === 'add' ? `
    <p class="muted small">Dán chữ theo định dạng chuẩn vào ô dưới, hoặc tải file Word (.docx). Câu trùng với câu đã có sẽ tự bỏ qua.</p>
    <details class="card"><summary>Câu lệnh cho Gemini (chép ra Word theo định dạng chuẩn)</summary>
      <pre class="prompt">${esc(GEMINI_PROMPT)}</pre>
      <button class="btn" id="cp">Chép câu lệnh</button>
    </details>
    <div class="btns"><label class="btn"><input type="file" id="file" accept=".docx,.txt,.md" hidden>Tải file Word / .txt</label></div>`
    : `<p class="muted small">Sửa trực tiếp trong ô. Xoá cả một câu (từ "Câu N." đến trước câu sau) để bỏ câu đó. Câu giữ nguyên nội dung đề thì vẫn giữ lịch sử đúng sai.</p>`}
    <textarea id="txt" spellcheck="false" placeholder="Câu 1. …&#10;A. …&#10;B. …&#10;Đáp án: B&#10;Giải thích: …">${esc(initial)}</textarea>
    <div id="prev"></div>
    <div class="btns"><button class="btn primary" id="save" disabled>Lưu</button></div>`;
  const txt = $('#txt');
  let parsed = [];
  const refresh = () => {
    if (mode === 'add') localStorage.setItem(draftKey, txt.value);
    parsed = parseQuestions(txt.value);
    const have = new Set(existing.map(q => q.id));
    const dup = mode === 'add' ? parsed.filter(q => have.has(q.id)) : [];
    const fresh = mode === 'add' ? parsed.filter(q => !have.has(q.id)) : parsed;
    const warn = fresh.filter(q => q.warnings);
    const mcq = fresh.filter(q => q.type === 'mcq').length;
    $('#save').disabled = mode === 'add' ? !fresh.length : false;
    $('#save').textContent = mode === 'add' ? `Lưu ${fresh.length} câu mới` : `Lưu (${parsed.length} câu)`;
    $('#prev').innerHTML = !txt.value.trim() ? '' : `
      <div class="card">
        <b>Đọc được ${parsed.length} câu</b>: ${mcq} trắc nghiệm, ${fresh.length - mcq} điền khuyết${dup.length ? ` · <span class="pill">${dup.length} câu trùng, bỏ qua</span>` : ''}
        ${warn.length ? `<p class="notice">${warn.length} câu cần xem lại (đánh dấu ⚠ bên dưới). Vẫn lưu được, nhưng câu thiếu đáp án sẽ luôn bị chấm sai.</p>` : ''}
        <details ${warn.length ? 'open' : ''}><summary>Xem từng câu</summary>
        ${fresh.map(q => `<div class="qprev">${q.warnings ? `<div class="warn">⚠ Câu ${q.num}: ${esc(q.warnings.join('; '))}</div>` : ''}
          <div style="white-space:pre-wrap"><b>Câu ${q.num}.</b> ${q.type === 'fill' ? esc(q.stem).replace(/\[([^\]]*)\]/g, '<b class="fix">[$1]</b>') : esc(q.stem)}</div>
          ${q.type === 'mcq' ? `<ol type="A">${q.options.map((o, j) => `<li class="${q.answer.includes(j) ? 'ans' : ''}">${esc(o)}</li>`).join('')}</ol>` : ''}
          ${q.explain ? `<div class="muted">Giải thích: ${esc(q.explain)}</div>` : ''}</div>`).join('')}
        </details>
      </div>`;
  };
  let tmr; txt.oninput = () => { clearTimeout(tmr); tmr = setTimeout(refresh, 250); };
  refresh();
  leaveGuard = () => mode === 'add' || txt.value === initial || confirm('Bỏ các thay đổi chưa lưu?');

  if (mode === 'add') {
    $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(GEMINI_PROMPT); toast('Đã chép câu lệnh'); } catch { toast('Không chép được, anh chọn chữ rồi chép tay'); } };
    $('#file').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        let text;
        if (/\.docx$/i.test(f.name)) {
          if (!window.mammoth) throw new Error('chưa tải xong bộ đọc Word, thử lại sau vài giây');
          text = (await window.mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value;
        } else text = await f.text();
        txt.value = (txt.value.trim() ? txt.value.trim() + '\n\n' : '') + text.replace(/\n{3,}/g, '\n\n').trim();
        refresh(); toast('Đã đọc ' + f.name);
      } catch (x) { toast('Không đọc được file: ' + x.message); }
      e.target.value = '';
    };
  }
  $('#save').onclick = async () => {
    const have = new Set(existing.map(q => q.id));
    let next;
    if (mode === 'add') next = existing.concat(parsed.filter(q => !have.has(q.id)));
    else {
      if (!parsed.length && !confirm('Ô trống: xoá toàn bộ câu hỏi của bài này?')) return;
      next = parsed;
    }
    next = next.map(({ num, ...q }) => q); // số thứ tự không cần lưu
    $('#save').disabled = true;
    try {
      await store.saveLesson(id, next);
      if (next.length) data.lessons[id] = { questions: next, updatedAt: Date.now() }; else delete data.lessons[id];
      localStorage.removeItem(draftKey);
      leaveGuard = null;
      toast('Đã lưu');
      history.back();
    } catch (x) { $('#save').disabled = false; toast('Chưa lưu được: ' + (x.code || x.message)); }
  };
}

// ---------------- Menu ----------------
function screenMenu() {
  setTitle('Tài khoản');
  view.innerHTML = `
    <div class="card">
      <div class="muted small">${MODE === 'local' ? 'Chế độ thử (chỉ lưu trên máy này)' : 'Đăng nhập với'}</div>
      <div><b>${esc(user?.email || '')}</b></div>
    </div>
    <div class="btns"><button class="btn" id="exp">Tải file sao lưu (.json)</button>
      ${MODE === 'firebase' ? `<button class="btn danger" id="lo">Đăng xuất</button>` : ''}</div>
    <p class="muted small">File sao lưu chứa toàn bộ câu hỏi và kết quả, anh có thể cất lên Drive.</p>`;
  $('#exp').onclick = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'on-tap-sao-luu-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const lo = $('#lo'); if (lo) lo.onclick = async () => { await store.logout(); };
}
$('#menu').onclick = () => { if (stack[stack.length - 1] !== screenMenu) go(screenMenu); };

// ---------------- Khởi động ----------------
async function boot() {
  try {
    await store.start(async u => {
      user = u;
      if (!u) { stack.length = 0; return screenLogin(); }
      view.innerHTML = '<p class="muted center">Đang tải dữ liệu…</p>';
      try { data = await store.loadAll(); }
      catch (x) { view.innerHTML = `<p class="notice">Không tải được dữ liệu: ${esc(x.code || x.message)}</p>`; return; }
      $('#menu').hidden = false;
      stack.length = 0; go(screenHome);
    });
  } catch (x) {
    view.innerHTML = `<p class="notice">Không khởi động được: ${esc(x.message)}</p>`;
  }
}
boot();
