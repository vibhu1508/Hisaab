// The PDF statement: pages are drawn on a canvas in the app's own look, then wrapped in a small PDF.
// shortcut: pages are pictures, so the text can't be selected; needs embedded fonts (and Hindi shaping) to change that.
import { inr, payersOf, settlements } from './split.js';
import { people, ymd } from './stats.js';
import { LOGO_PX } from './logo.js';

/** What a statement covers. `from` and `to` are local days (YYYY-MM-DD), both included. With `who`, only what they paid or had a part in. */
export function statement(members, expenses, from, to, who) {
  const inRange = expenses.filter((e) => { const d = ymd(new Date(e.created_at)); return d >= from && d <= to; });
  const mine = (id) => !who || id === who;
  const items = inRange.filter((e) => !who || payersOf(e)[who] || e.splits[who]).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const all = people(members, inRange);
  const spent = items.filter((e) => e.category !== 'settle');
  return {
    items,
    partial: inRange.length < expenses.length,
    count: spent.length,
    total: spent.reduce((a, e) => a + (who ? e.splits[who] || 0 : e.amount), 0),
    people: all.filter((p) => mine(p.id)),
    plan: settlements(Object.fromEntries(all.map((p) => [p.id, p.net]))).filter((s) => mine(s.from) || mine(s.to)),
  };
}

/** "Asha paid for Asha ₹50, Ben ₹50" */
export function whoPaid(e, nameOf) {
  const list = (o, sep) => { const xs = Object.entries(o).filter(([, v]) => v > 0); return xs.length === 1 ? nameOf(xs[0][0]) : xs.map(([id, v]) => `${nameOf(id)}\u00a0${inr(v)}`).join(sep); };
  return `${list(payersOf(e), ' + ')} paid ${e.category === 'settle' ? '' : 'for '}${list(e.splits, ', ')}`;
}

export const deflate = async (data) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

/** Wraps greyscale pages ({ w, h, z }: one byte per pixel, deflated) into an A4 PDF. */
export function pdf(pages) {
  const enc = new TextEncoder(), parts = [], at = [];
  let size = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, dict, stream) => { at[n] = size; put(`${n} 0 obj\n${dict}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  for (const [i, { w, h, z }] of pages.entries()) {
    const n = 3 + i * 3, draw = enc.encode('595 0 0 842 0 0 cm /P Do');
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${draw.length} >>`, draw);
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${z.length} >>`, z);
  }
  const start = size;
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${at.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

const W = 1240, H = 1754, M = 80, SCALE = 4 / 3; // A4 at 200 dpi
const NUM = 'Silkscreen, monospace', DISPLAY = "'Pixelify Sans', monospace", BODY = "'Space Mono', monospace";
const day = (d, o) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...o });

/** Draws the statement and hands the file to the browser's downloads. */
export async function downloadStatement({ trip, members, expenses, from, to, who }) {
  const s = statement(members, expenses, from, to, who);
  const nameOf = (id) => members.find((m) => m.id === id)?.name || 'Someone';
  const text = JSON.stringify([trip.name, members, s.items]) + '₹';
  // Offline without cached fonts: the phone's own font is used instead.
  await Promise.allSettled([`20px ${NUM}`, `700 20px ${DISPLAY}`, `400 20px ${DISPLAY}`, `400 20px ${BODY}`, `700 20px ${BODY}`].map((f) => document.fonts.load(f, text)));

  const cv = Object.assign(document.createElement('canvas'), { width: Math.round(W * SCALE), height: Math.round(H * SCALE) });
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.scale(SCALE, SCALE);
  const write = (t, x, y, font, color = '#fff', align = 'left') => { c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(t, x, y); };
  const wrap = (t, font, width) => {
    c.font = font;
    const lines = [];
    let line = '';
    for (const word of t.split(/[ \n]+/)) {
      if (c.measureText(`${line} ${word}`.trim()).width <= width) { line = `${line} ${word}`.trim(); continue; }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) { if (line && c.measureText(line + ch).width > width) { lines.push(line); line = ''; } line += ch; }
    }
    return [...lines, line];
  };
  const dashes = (y, color = '#555') => { c.fillStyle = color; for (let x = M; x < W - M; x += 12) c.fillRect(x, y, 6, 2); };
  const blocks = []; // { h, draw(y), keep }: never cut across two pages; `keep` stays with the next one
  const add = (h, draw, keep) => blocks.push({ h, draw, keep });
  const lines = (t, font, lh, color, gap = 0) => wrap(t, font, W - 2 * M).forEach((l, i, a) => add(lh + (i === a.length - 1 ? gap : 0), (y) => write(l, M, y + lh * 0.75, font, color)));
  const title = (t) => add(76, (y) => write(t, M, y + 52, `24px ${NUM}`, '#a6a6a6'), true);

  add(150, (y) => {
    c.fillStyle = '#fff';
    for (const [px, py] of LOGO_PX) c.fillRect(M + 1 + px * 4.5, y + 1 + py * 4.5, 4.5, 4.5); // whole device pixels, so no seams
    write('Hisaab', M + 128, y + 66, `40px ${NUM}`);
    write('Statement', W - M, y + 40, `26px ${NUM}`, '#fff', 'right');
    write(`Made on ${day(new Date(), { year: 'numeric' })}`, W - M, y + 78, `20px ${BODY}`, '#a6a6a6', 'right');
  });
  lines(trip.name, `700 72px ${DISPLAY}`, 78, '#fff', 8);
  const date = (v) => day(new Date(`${v}T00:00`), { year: 'numeric' });
  lines(from === to ? date(from) : `${date(from)} to ${date(to)}`, `24px ${BODY}`, 36, '#cfcfcf');
  lines(who ? `Only what ${nameOf(who)} paid or had a part in` : `Everyone: ${members.map((m) => m.name).join(', ')}`, `24px ${BODY}`, 36, '#cfcfcf', 28);

  add(230, (y) => { // the app's white card: notched corners, dithered right side
    c.fillStyle = '#fff';
    c.fillRect(M + 16, y, W - 2 * M - 32, 200); c.fillRect(M + 8, y + 8, W - 2 * M - 16, 184); c.fillRect(M, y + 16, W - 2 * M, 168);
    c.fillStyle = '#000';
    for (let x = 0; x < 240; x += 8) { c.globalAlpha = (x / 240) * 0.18; for (let dy = 16; dy < 184; dy += 4) c.fillRect(W - M - 240 + x + (dy % 8), y + dy, 4, 4); }
    c.globalAlpha = 1;
    write(who ? `${nameOf(who)} spent` : 'Total spent', M + 36, y + 56, `24px ${BODY}`, '#555');
    write(inr(s.total), M + 36, y + 136, `76px ${NUM}`, '#000');
    write(`${s.count} expense${s.count === 1 ? '' : 's'}`, M + 36, y + 176, `22px ${BODY}`, '#555');
  });

  const settled = s.people.some((p) => p.settled);
  const cols = [['Paid', (p) => inr(p.paid)], ['Own share', (p) => inr(p.share)],
    ...(settled ? [['Settled', (p) => `${p.settled > 0 ? '+' : p.settled < 0 ? '−' : ''}${inr(Math.abs(p.settled))}`]] : []),
    ['Balance', (p) => (p.net ? `${p.net > 0 ? 'gets' : 'owes'} ${inr(Math.abs(p.net))}` : 'even')]];
  const colX = (i) => W - M - (cols.length - 1 - i) * (settled ? 215 : 260) - (i < cols.length - 1 ? 50 : 0);
  title('Who paid what');
  add(40, (y) => cols.forEach(([l], i) => write(l, colX(i), y + 24, `20px ${BODY}`, '#a6a6a6', 'right')), true);
  for (const p of s.people) {
    const name = wrap(p.name, `26px ${DISPLAY}`, colX(0) - M - 190);
    add(28 + name.length * 32, (y) => {
      dashes(y);
      name.forEach((l, i) => write(l, M, y + 38 + i * 32, `26px ${DISPLAY}`));
      cols.forEach(([, v], i) => write(v(p), colX(i), y + 38, `700 21px ${BODY}`, '#fff', 'right'));
    });
  }
  add(20, (y) => dashes(y));
  if (!s.plan.length) lines(who ? `${nameOf(who)} is settled up.` : 'Everyone is even.', `24px ${BODY}`, 38, '#fff');
  for (const x of s.plan) lines(`To break even, ${nameOf(x.from)} pays ${nameOf(x.to)} ${inr(x.amount)}`, `700 24px ${BODY}`, 38, '#fff');
  if (s.partial) lines('These balances count only the dates above, not the whole group.', `20px ${BODY}`, 32, '#a6a6a6');

  title('Every expense');
  let last = '';
  for (const e of s.items) {
    const d = day(new Date(e.created_at)), label = d === last ? '' : d;
    last = d;
    const x = M + 150, width = W - M - x - 250, small = `20px ${BODY}`;
    const name = wrap(e.title, `28px ${DISPLAY}`, width), paid = wrap(whoPaid(e, nameOf), small, who ? width : W - M - x), note = e.note ? wrap(`Note: ${e.note}`, small, width) : [];
    add(42 + name.length * 34 + (paid.length + note.length) * 28, (y) => {
      if (label) dashes(y);
      write(label, M, y + 42, `21px ${NUM}`);
      let ty = y + 42;
      name.forEach((l) => { write(l, x, ty, `28px ${DISPLAY}`); ty += 34; });
      paid.forEach((l) => { write(l, x, ty, small, '#cfcfcf'); ty += 28; });
      note.forEach((l) => { write(l, x, ty, small, '#8d8d8d'); ty += 28; });
      write(inr(e.amount), W - M, y + 42, `28px ${NUM}`, '#fff', 'right');
      if (who && e.category !== 'settle' && e.splits[who] !== e.amount) write(`own part ${inr(e.splits[who] || 0)}`, W - M, y + 76, small, '#a6a6a6', 'right');
    });
  }

  const bottom = H - 110, sheets = [[]];
  let y = M;
  for (const [i, b] of blocks.entries()) {
    if (y + b.h + (b.keep ? blocks[i + 1].h : 0) > bottom && sheets.at(-1).length) { sheets.push([]); y = M; }
    sheets.at(-1).push([b, y]);
    y += b.h;
  }
  const pages = [];
  for (const [i, sheet] of sheets.entries()) {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    for (const [b, by] of sheet) b.draw(by);
    dashes(H - 84);
    write(location.host, M, H - 46, `18px ${BODY}`, '#a6a6a6');
    write(`Page ${i + 1} of ${sheets.length}`, W - M, H - 46, `18px ${BODY}`, '#a6a6a6', 'right');
    const { width: w, height: h } = cv, rgba = c.getImageData(0, 0, w, h).data, data = new Uint8Array(w * h);
    for (let p = 0; p < data.length; p++) data[p] = rgba[p * 4];
    pages.push({ w, h, z: await deflate(data) });
  }
  const url = URL.createObjectURL(pdf(pages));
  Object.assign(document.createElement('a'), { href: url, download: `Hisaab ${trip.name.replace(/[\\/:*?"<>|]/g, ' ').trim()} ${from} to ${to}.pdf` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}
