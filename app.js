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
function lessonInfo(id) {
  const qs = qsOf(id), st = data.stats[id] || {};
  let wrong = 0, fresh = 0;
  for (const q of qs) { const s = st[q.id]; if (!s) fresh++; else if (!s.last) wrong++; }
  const atts = data.attempts.filter(a => a.lessonId === id);
  const last = atts[atts.length - 1];
  const mcq = qs.filter(q => q.type === 'mcq').length;
  return { n: qs.length, wrong, fresh, tries: atts.length, last, mcq, fill: qs.length - mcq };
}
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
  const wrong = allWrong();
  let total = 0, lessonsWith = 0;
  for (const l of Object.values(data.lessons)) { total += l.questions.length; lessonsWith++; }
  view.innerHTML = `
    ${MODE === 'local' ? `<p class="notice">Đang chạy <b>chế độ thử</b>: dữ liệu chỉ lưu trên trình duyệt của máy này. Khi gắn Firebase, dữ liệu sẽ đồng bộ giữa máy tính và điện thoại.</p>` : ''}
    <div class="tabs">${CATALOG.map(s => `<button data-s="${s.id}" class="${s.id === subj.id ? 'on' : ''}">${esc(s.name)}</button>`).join('')}</div>
    <p class="muted small center" style="margin:10px 0 0">${total} câu hỏi trong ${lessonsWith} bài</p>
    ${wrong.length ? `<div class="btns"><button class="btn primary" id="rv">Ôn ${wrong.length} câu đang sai (mọi bài)</button></div>` : ''}
    ${subj.topics.map(t => `
      <h3>${esc(t.name)}</h3>
      <div class="list">${t.lessons.map(l => {
        const i = lessonInfo(l.id);
        const sub = !i.n ? 'Chưa có câu hỏi'
          : [`${i.n} câu`, i.wrong ? `<span class="pill bad">${i.wrong} sai</span>` : '', i.fresh && i.fresh < i.n ? `${i.fresh} chưa làm` : '',
             i.last ? `gần nhất ${scoreAtt(i.last)}%` : 'chưa làm'].filter(Boolean).join(' · ');
        return `<div class="row" data-l="${l.id}"><div class="main"><div>${esc(l.name)}</div><div class="sub">${sub}</div></div><span class="chev">›</span></div>`;
      }).join('')}</div>`).join('')}`;
  view.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { prefs.subject = b.dataset.s; savePrefs(); draw(); });
  view.querySelectorAll('[data-l]').forEach(r => r.onclick = () => go(() => screenLesson(r.dataset.l)));
  const rv = $('#rv');
  if (rv) rv.onclick = () => startQuiz(shuffle(wrong.slice()), { lessonId: 'review', title: 'Ôn câu sai' });
}

// ---------------- Màn hình: một bài ----------------
function screenLesson(id) {
  const { lesson, topic, subject } = findLesson(id);
  setTitle(lesson.name);
  const i = lessonInfo(id);
  const atts = data.attempts.filter(a => a.lessonId === id).slice(-10).reverse();
  view.innerHTML = `
    <p class="muted small" style="margin:0 4px">${esc(subject.name)} › ${esc(topic.name)}</p>
    <h2 style="margin-top:4px">${esc(lesson.name)}</h2>
    ${!i.n ? `<div class="card"><p>Bài này chưa có câu hỏi.</p><button class="btn primary block" id="add">Thêm câu hỏi</button></div>` : `
    <div class="card">
      <div><b>${i.n}</b> câu · <span class="pill bad">${i.wrong} sai</span> · ${i.fresh} chưa làm · đã làm ${i.tries} lần</div>
      <div class="field" style="margin-top:12px"><span>Làm câu nào</span>
        <select id="pick">
          <option value="all">Tất cả ${i.n} câu</option>
          <option value="wrong" ${i.wrong ? '' : 'disabled'}>Chỉ câu đang sai (${i.wrong})</option>
          <option value="fresh" ${i.fresh ? '' : 'disabled'}>Chỉ câu chưa làm (${i.fresh})</option>
          <option value="rand">Ngẫu nhiên một số câu</option>
        </select></div>
      ${i.mcq && i.fill ? `<div class="field"><span>Loại câu</span>
        <select id="kind">
          <option value="all">Cả hai loại</option>
          <option value="mcq">Chỉ trắc nghiệm (${i.mcq})</option>
          <option value="fill">Chỉ điền khuyết (${i.fill})</option>
        </select></div>` : ''}
      <div class="field" id="nbox" hidden><span>Số câu</span><input type="number" id="n" min="1" max="${i.n}" value="${Math.min(prefs.n, i.n)}"></div>
      <label class="chk"><input type="checkbox" id="sq" ${prefs.shuffleQ ? 'checked' : ''}> Trộn thứ tự câu</label>
      <label class="chk"><input type="checkbox" id="so" ${prefs.shuffleO ? 'checked' : ''}> Trộn thứ tự đáp án</label>
      ${i.fill ? `<div class="field"><span>Câu điền khuyết</span>
        <select id="fm"><option value="type">Tự gõ đáp án</option><option value="reveal">Bấm vào ô trống để xem đáp án</option></select></div>` : ''}
      <button class="btn primary block" id="start">Bắt đầu</button>
    </div>
    <div class="btns"><button class="btn" id="add">Thêm câu hỏi</button><button class="btn" id="edit">Sửa câu hỏi</button></div>`}
    ${atts.length ? `<h3>Các lần làm gần đây</h3><div class="list">${atts.map(a =>
      `<div class="row" style="cursor:default"><div class="main">${fmtDate(a.at)}<div class="sub">${a.total} câu · ${mins((a.durationSec || 0) * 1000)}</div></div><span class="pill ${scoreAtt(a) >= 80 ? 'ok' : scoreAtt(a) >= 50 ? 'warn' : 'bad'}">${scoreAtt(a)}%</span></div>`).join('')}</div>` : ''}`;
  $('#add').onclick = () => go(() => screenEditor(id, 'add'));
  if (!i.n) return;
  $('#edit').onclick = () => go(() => screenEditor(id, 'edit'));
  const pick = $('#pick');
  pick.value = (prefs.pick === 'wrong' && !i.wrong) || (prefs.pick === 'fresh' && !i.fresh) ? 'all' : prefs.pick;
  if ($('#fm')) $('#fm').value = prefs.fillMode || 'type';
  const kind = $('#kind');
  if (kind) kind.value = prefs.kind || 'all';
  const syncN = () => { $('#nbox').hidden = pick.value !== 'rand'; };
  pick.onchange = syncN; syncN();
  $('#start').onclick = () => {
    Object.assign(prefs, { kind: kind ? kind.value : prefs.kind, pick: pick.value, shuffleQ: $('#sq').checked, shuffleO: $('#so').checked, fillMode: $('#fm') ? $('#fm').value : prefs.fillMode, n: +$('#n').value || 10 });
    savePrefs();
    const st = data.stats[id] || {};
    let qs = qsOf(id);
    if (kind && prefs.kind !== 'all') qs = qs.filter(q => q.type === prefs.kind);
    if (prefs.pick === 'wrong') qs = qs.filter(q => st[q.id] && !st[q.id].last);
    if (prefs.pick === 'fresh') qs = qs.filter(q => !st[q.id]);
    if (!qs.length) return toast('Không có câu nào khớp lựa chọn');
    let items = qs.map(q => ({ lessonId: id, q }));
    if (prefs.shuffleQ || prefs.pick === 'rand') items = shuffle(items);
    if (prefs.pick === 'rand') {
      items = items.slice(0, Math.max(1, Math.min(prefs.n, items.length)));
      if (!prefs.shuffleQ) items.sort((a, b) => qs.indexOf(a.q) - qs.indexOf(b.q));
    }
    startQuiz(items, { lessonId: id, title: lesson.name });
  };
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------- Làm bài ----------------
let S = null; // phiên làm bài
function startQuiz(items, { lessonId, title, replace = false }) {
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
    lessonId, title, startedAt: Date.now(), done: false, statsBase: JSON.parse(JSON.stringify(data.stats)) };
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
      q.options.map((o, i) => `<button class="opt ${(ans.given || []).includes(i) ? 'sel' : ''}" data-o="${i}"><span class="k">${LET[i]}</span><span>${esc(o)}</span></button>`).join('');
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
    ${!isLast ? `<button class="btn block" id="submit">Nộp bài (${answered}/${n} câu đã làm)</button>` : ''}`;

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
  const att = { lessonId: S.lessonId, at: now, durationSec: Math.round((now - S.startedAt) / 1000), total: n, correct, score,
    items: S.items.map((it, i) => ({ l: it.lessonId, q: it.q.id, ok: S.answers[i].ok, s: Math.round(S.answers[i].score * 100) / 100 })) };
  Object.assign(data.stats, touched);
  if (S.attIdx != null) data.attempts[S.attIdx] = att; else { S.attIdx = data.attempts.length; data.attempts.push(att); }
  leaveGuard = null;
  if (!S.saved) go(screenResult, { replace: true }); else screenResult();
  try { await store.saveAttempt(att, touched, S.saved); S.saved = S.saved || att.at; }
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
      <div class="pill ${score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad'}">${correct}/${n} câu đúng hoàn toàn · ${mins(S.finishedAt - S.startedAt)}</div>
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
  if (r) r.onclick = () => startQuiz(wrongItems.map(it => ({ lessonId: it.lessonId, q: it.q })), { lessonId: S.lessonId, title: S.title, replace: true });
  view.querySelectorAll('[data-ovr]').forEach(b => b.onclick = () => {
    const a = S.answers[+b.dataset.ovr]; a.override = true; a.score = 1; a.ok = true;
    const y = window.scrollY; saveResult().then(() => window.scrollTo(0, y));
  });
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
