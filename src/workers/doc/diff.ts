// Line by line comparison of two texts, written as a standard unified diff.
// Patience diff: lines that appear exactly once in both texts anchor the comparison, which keeps the
// result readable and the work close to linear. Small unanchored stretches fall back to a classic
// longest-common-subsequence table.

type Op = { type: ' ' | '-' | '+'; a: number; b: number };

function lcsTable(a: Int32Array, b: Int32Array, aLo: number, aHi: number, bLo: number, bHi: number, out: Op[]) {
  const n = aHi - aLo; const m = bHi - bLo;
  const table = new Int32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) {
    table[i * (m + 1) + j] = a[aLo + i] === b[bLo + j] ? table[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(table[(i + 1) * (m + 1) + j], table[i * (m + 1) + j + 1]);
  }
  let i = 0; let j = 0;
  while (i < n && j < m) {
    if (a[aLo + i] === b[bLo + j]) { out.push({ type: ' ', a: aLo + i, b: bLo + j }); i += 1; j += 1; }
    else if (table[(i + 1) * (m + 1) + j] >= table[i * (m + 1) + j + 1]) { out.push({ type: '-', a: aLo + i, b: -1 }); i += 1; }
    else { out.push({ type: '+', a: -1, b: bLo + j }); j += 1; }
  }
  for (; i < n; i += 1) out.push({ type: '-', a: aLo + i, b: -1 });
  for (; j < m; j += 1) out.push({ type: '+', a: -1, b: bLo + j });
}

function diffRange(a: Int32Array, b: Int32Array, aLo: number, aHi: number, bLo: number, bHi: number, out: Op[]) {
  while (aLo < aHi && bLo < bHi && a[aLo] === b[bLo]) { out.push({ type: ' ', a: aLo, b: bLo }); aLo += 1; bLo += 1; }
  const tail: Op[] = [];
  while (aLo < aHi && bLo < bHi && a[aHi - 1] === b[bHi - 1]) { aHi -= 1; bHi -= 1; tail.push({ type: ' ', a: aHi, b: bHi }); }
  if (aLo === aHi) { for (let j = bLo; j < bHi; j += 1) out.push({ type: '+', a: -1, b: j }); }
  else if (bLo === bHi) { for (let i = aLo; i < aHi; i += 1) out.push({ type: '-', a: i, b: -1 }); }
  else {
    // Lines that occur exactly once on each side.
    const seen = new Map<number, { count: number; at: number; other: number; otherCount: number }>();
    for (let i = aLo; i < aHi; i += 1) { const e = seen.get(a[i]); if (e) e.count += 1; else seen.set(a[i], { count: 1, at: i, other: -1, otherCount: 0 }); }
    for (let j = bLo; j < bHi; j += 1) { const e = seen.get(b[j]); if (e) { e.otherCount += 1; e.other = j; } }
    const pairs: { a: number; b: number }[] = [];
    for (const e of seen.values()) if (e.count === 1 && e.otherCount === 1) pairs.push({ a: e.at, b: e.other });
    pairs.sort((x, y) => x.a - y.a);
    // Longest run of anchors that is increasing on both sides.
    const tails: number[] = []; const prev = new Int32Array(pairs.length).fill(-1);
    pairs.forEach((p, index) => {
      let lo = 0; let hi = tails.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]].b < p.b) lo = mid + 1; else hi = mid; }
      if (lo > 0) prev[index] = tails[lo - 1];
      tails[lo] = index;
    });
    const anchors: { a: number; b: number }[] = [];
    for (let at = tails.length ? tails[tails.length - 1] : -1; at >= 0; at = prev[at]) anchors.push(pairs[at]);
    anchors.reverse();
    if (!anchors.length) {
      if ((aHi - aLo + 1) * (bHi - bLo + 1) <= 4_000_000) lcsTable(a, b, aLo, aHi, bLo, bHi, out);
      else { for (let i = aLo; i < aHi; i += 1) out.push({ type: '-', a: i, b: -1 }); for (let j = bLo; j < bHi; j += 1) out.push({ type: '+', a: -1, b: j }); }
    } else {
      let ai = aLo; let bi = bLo;
      for (const anchor of anchors) {
        diffRange(a, b, ai, anchor.a, bi, anchor.b, out);
        out.push({ type: ' ', a: anchor.a, b: anchor.b });
        ai = anchor.a + 1; bi = anchor.b + 1;
      }
      diffRange(a, b, ai, aHi, bi, bHi, out);
    }
  }
  for (let k = tail.length - 1; k >= 0; k -= 1) out.push(tail[k]);
}

export interface TextSide { name: string; text: string; }
export interface DiffResult { report: string; added: number; removed: number; unchanged: number; identical: boolean; }

function splitLines(text: string) {
  const crlf = /\r\n/.test(text);
  const normal = crlf ? text.replace(/\r\n/g, '\n') : text;
  const endsWithNewline = normal.endsWith('\n');
  const lines = normal.split('\n');
  if (endsWithNewline) lines.pop();
  if (lines.length === 1 && lines[0] === '' && !endsWithNewline) lines.pop();
  return { lines, crlf, endsWithNewline };
}

export function diffTexts(left: TextSide, right: TextSide, maxLines: number): DiffResult {
  const A = splitLines(left.text); const B = splitLines(right.text);
  if (A.lines.length > maxLines || B.lines.length > maxLines) throw new Error(`These files are too long to compare here. The limit is ${maxLines.toLocaleString('en-US')} lines per file.`);
  const ids = new Map<string, number>();
  const idOf = (line: string) => { let id = ids.get(line); if (id === undefined) { id = ids.size; ids.set(line, id); } return id; };
  const a = Int32Array.from(A.lines, idOf); const b = Int32Array.from(B.lines, idOf);
  const ops: Op[] = [];
  diffRange(a, b, 0, a.length, 0, b.length, ops);
  const removed = ops.filter(o => o.type === '-').length; const added = ops.filter(o => o.type === '+').length;
  const unchanged = ops.length - removed - added;
  const repeats = (lines: string[]) => lines.length - new Set(lines).size;
  const newlineDiffers = A.endsWithNewline !== B.endsWithNewline && (A.lines.length > 0 || B.lines.length > 0);
  const identical = removed === 0 && added === 0 && !newlineDiffers;
  const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
  const head = [
    `Comparing ${left.name} (${plural(A.lines.length, 'line')}) with ${right.name} (${plural(B.lines.length, 'line')})`,
    identical ? 'The files have the same text.' : `${plural(removed, 'line')} only in ${left.name}, ${plural(added, 'line')} only in ${right.name}, ${plural(unchanged, 'line')} the same.`,
    `Repeated lines: ${repeats(A.lines)} in ${left.name}, ${repeats(B.lines)} in ${right.name}.`,
  ];
  if (A.crlf !== B.crlf) head.push(`Line endings differ: ${left.name} uses ${A.crlf ? 'Windows (CRLF)' : 'Unix (LF)'} and ${right.name} uses ${B.crlf ? 'Windows (CRLF)' : 'Unix (LF)'}. Line endings were ignored in this comparison.`);
  if (identical) return { report: head.join('\n') + '\n', added, removed, unchanged, identical };
  head.push(`Lines starting with "-" are only in ${left.name}. Lines starting with "+" are only in ${right.name}.`, '');
  const out: string[] = [...head, `--- ${left.name}`, `+++ ${right.name}`];
  const CONTEXT = 3;
  const changed = ops.map(o => o.type !== ' ');
  if (newlineDiffers && ops.length && ops[ops.length - 1].type === ' ') changed[ops.length - 1] = true;
  let index = 0;
  while (index < ops.length) {
    while (index < ops.length && !changed[index]) index += 1;
    if (index >= ops.length) break;
    const start = Math.max(0, index - CONTEXT);
    let end = index; let last = index;
    while (end < ops.length && end - last <= CONTEXT * 2) { if (changed[end]) last = end; end += 1; }
    end = Math.min(ops.length, last + CONTEXT + 1);
    let aStart = 0; let bStart = 0; let aCount = 0; let bCount = 0;
    for (let k = 0; k < start; k += 1) { if (ops[k].type !== '+') aStart += 1; if (ops[k].type !== '-') bStart += 1; }
    const body: string[] = [];
    for (let k = start; k < end; k += 1) {
      const op = ops[k];
      if (op.type !== '+') aCount += 1;
      if (op.type !== '-') bCount += 1;
      if (op.type === ' ' && newlineDiffers && op.a === A.lines.length - 1 && op.b === B.lines.length - 1) {
        // Same words, but only one file ends with a line break: show the line both ways.
        body.push('-' + A.lines[op.a]); if (!A.endsWithNewline) body.push('\\ No newline at end of file');
        body.push('+' + B.lines[op.b]); if (!B.endsWithNewline) body.push('\\ No newline at end of file');
        continue;
      }
      body.push(op.type + (op.type === '+' ? B.lines[op.b] : A.lines[op.a]));
      if (op.type !== '+' && op.a === A.lines.length - 1 && !A.endsWithNewline) body.push('\\ No newline at end of file');
      else if (op.type !== '-' && op.b === B.lines.length - 1 && !B.endsWithNewline) body.push('\\ No newline at end of file');
    }
    out.push(`@@ -${aCount ? aStart + 1 : aStart}${aCount === 1 ? '' : ',' + aCount} +${bCount ? bStart + 1 : bStart}${bCount === 1 ? '' : ',' + bCount} @@`, ...body);
    index = end;
  }
  return { report: out.join('\n') + '\n', added, removed, unchanged, identical };
}
