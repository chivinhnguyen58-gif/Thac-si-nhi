// Đọc chữ theo "định dạng chuẩn" thành danh sách câu hỏi, và ngược lại.
//
// Trắc nghiệm:
//   Câu 1. Nội dung câu hỏi?
//   A. ...
//   B. ...
//   Đáp án: C          (nhiều đáp án đúng: "Đáp án: A, C")
//   Giải thích: ...    (không bắt buộc, có thể nhiều dòng)
//
// Điền khuyết: chữ cần điền để trong ngoặc vuông, nhiều cách viết đúng ngăn bằng |
//   Câu 2. Liều adrenaline là [1 mg|1mg] mỗi [3-5] phút.
//   Giải thích: ...

const RE_Q_CAU = /^\s*(?:c[aâ]u|question)\s*(\d+)\s*[.:)\-–]?\s*(.*)$/i;
const RE_Q_NUM = /^\s*(\d{1,3})\s*[.)]\s*(.*)$/;
const RE_OPT = /^\s*[•*\-–)>●○]*\s*([A-Fa-f])\s*[.)]\s*(.+)$/;
const RE_ANS = /^\s*đ[aá]p [aá]n(?:\s+đ[uú]ng)?\s*[:：]\s*(.*)$/i;
const RE_EXP = /^\s*gi[aả]i th[iíì]ch\s*[:：]?\s*(.*)$/i;
const RE_IGNORE = /^\s*(đ[aá]p [aá]n (c[uủ]a )?h[oọ]c vi[eê]n|đ[aạ]t đi[eểề]m|ch[uư]a tr[aả] l[oờ]i)/i;

export function normalizeText(s) {
  return (s || '').normalize('NFC').replace(/ /g, ' ').replace(/\r\n?/g, '\n');
}

export function parseQuestions(raw) {
  const lines = normalizeText(raw).split('\n');
  const out = [];
  let cur = null;
  let state = 'none'; // stem | opt | explain

  const finish = () => { if (cur) out.push(build(cur)); cur = null; };

  for (const line0 of lines) {
    const line = line0.trimEnd();
    if (!line.trim()) { if (cur && state === 'explain') cur.explain.push(''); continue; }
    if (RE_IGNORE.test(line)) continue;

    let m = line.match(RE_Q_CAU) || (state !== 'explain' || !cur || cur.answer ? line.match(RE_Q_NUM) : null);
    if (m) {
      finish();
      cur = { num: +m[1], stem: [m[2]], options: [], answer: '', explain: [] };
      state = 'stem';
      continue;
    }
    if (!cur) continue; // chữ thừa trước câu đầu tiên

    if ((m = line.match(RE_ANS)) && !(state === 'explain' && cur.answer)) { cur.answer = m[1].trim(); state = 'answer'; continue; }
    if ((m = line.match(RE_EXP))) { cur.explain = [m[1]]; state = 'explain'; continue; }
    if (state !== 'explain' && (m = line.match(RE_OPT))) {
      cur.options.push({ letter: m[1].toUpperCase(), text: m[2].trim() });
      state = 'opt';
      continue;
    }
    if (state === 'stem') cur.stem.push(line.trim());
    else if (state === 'opt' && cur.options.length) cur.options[cur.options.length - 1].text += ' ' + line.trim();
    else if (state === 'explain') cur.explain.push(line.trim());
    else if (state === 'answer') { cur.explain.push(line.trim()); state = 'explain'; }
  }
  finish();
  dedupeIds(out);
  return out;
}

function build(c) {
  const stem = c.stem.join('\n').trim();
  const explain = c.explain.join('\n').trim();
  const warnings = [];
  let q;
  if (c.options.length) {
    const letters = c.options.map(o => o.letter);
    const ans = (c.answer.toUpperCase().match(/\b[A-F]\b/g) || []).filter((v, i, a) => a.indexOf(v) === i);
    const answer = ans.map(l => letters.indexOf(l)).filter(i => i >= 0);
    q = { type: 'mcq', stem, options: c.options.map(o => o.text), answer, explain };
    if (c.options.length < 2) warnings.push('Chỉ có 1 lựa chọn');
    if (!ans.length) warnings.push('Thiếu dòng "Đáp án:"');
    else if (answer.length !== ans.length) warnings.push('Đáp án không khớp với lựa chọn nào');
  } else {
    const blanks = [...stem.matchAll(/\[([^\]]+)\]/g)].map(m => m[1].split('|').map(s => s.trim()).filter(Boolean));
    if (blanks.length) {
      q = { type: 'fill', stem, blanks, explain };
    } else if (c.answer) {
      // Câu hỏi ngắn: không có lựa chọn, đáp án là chữ
      q = { type: 'fill', stem: stem + '\n[' + c.answer + ']', blanks: [c.answer.split('|').map(s => s.trim())], explain };
    } else {
      q = { type: 'fill', stem, blanks: [], explain };
      warnings.push('Không có lựa chọn A, B, C… cũng không có chỗ trống [ ]');
    }
  }
  if (!stem) warnings.push('Thiếu nội dung câu hỏi');
  q.num = c.num;
  q.id = hashId(q.type === 'fill' ? stem.replace(/\[[^\]]*\]/g, '[]') : stem);
  if (warnings.length) q.warnings = warnings;
  return q;
}

function dedupeIds(list) {
  const seen = {};
  for (const q of list) {
    let id = q.id, k = 1;
    while (seen[id]) id = q.id + '-' + (++k);
    q.id = id; seen[id] = 1;
  }
}

export function hashId(s) {
  s = normalizeText(s).toLowerCase().replace(/\s+/g, ' ').trim();
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = (Math.imul(h2, 31) + c) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

// Chuyển danh sách câu hỏi về lại chữ (để sửa)
export function questionsToText(qs) {
  return qs.map((q, i) => {
    const out = [];
    if (q.type === 'mcq') {
      out.push(`Câu ${i + 1}. ${q.stem}`);
      q.options.forEach((o, j) => out.push(`${'ABCDEF'[j]}. ${o}`));
      out.push('Đáp án: ' + q.answer.map(j => 'ABCDEF'[j]).join(', '));
    } else {
      out.push(`Câu ${i + 1}. ${q.stem}`);
    }
    if (q.explain) out.push('Giải thích: ' + q.explain);
    return out.join('\n');
  }).join('\n\n');
}

// Chấm điền khuyết: không phân biệt hoa thường, khoảng trắng; chấp nhận gõ không dấu
export function normAnswer(s) {
  return normalizeText(s).toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:!?]+$/, '').replace(/\s*([\-–\/,])\s*/g, '$1').trim();
}
export function stripMarks(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
}
export function checkBlank(given, accepted) {
  const g = normAnswer(given);
  if (!g) return false;
  return accepted.some(a => {
    const n = normAnswer(a);
    return n === g || stripMarks(n) === stripMarks(g);
  });
}
