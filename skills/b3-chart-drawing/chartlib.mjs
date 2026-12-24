/**
 * chartlib — survey-report charts ("exhibits") as SVG.
 *
 * A spin-off of b3-figure-drawing's figlib.mjs for the charts a survey report is
 * made of: shares of respondents, stacked to 100%, compared across groups. The
 * layout follows the exhibit convention of management-consulting reports (a small
 * "Exhibit N", a headline that states the finding, a subtitle with the unit, a
 * legend row, the chart, then notes and source), drawn in our own palette and
 * type. No logo, no publisher's name: the source line is whatever you pass.
 *
 * Nine builders, each takes data and owns every coordinate:
 *
 *   trackBars()     one bar per row on a grey track, plus an optional Total row
 *   stackBars()     part-to-whole bars that do not reach 100% (3 buckets, say)
 *   shareBars()     100% bars, a diverging scale, "Don't know" set apart, panels,
 *                   row groups and summed brackets under a bar
 *   shareColumns()  100% stacked columns in panels, labels at the side
 *   groupColumns()  two or three series side by side per category, brackets over
 *                   a run of categories, or a grid of small panels
 *   panelBars()     one list of rows read across several panels (roles, segments)
 *   heatmap()       rows × columns, shade by value, column heads on a slant
 *   dotRows()       two dots per row on one axis with long row text (a gap plot)
 *   lineWithStack() a trend line beside the latest split as stacked columns
 *
 * ## Colour is a blue scale, not a set of hues
 *
 * One family of blues, navy to pale, carries order: darker = more. A second,
 * cyan family carries the other side of a diverging scale (decrease in blue,
 * increase in cyan) and the "highlighted group" in two-series charts. Greys mean
 * "neither": no change, don't know, the track behind a bar.
 *
 *   b1 b2 b3 b4 b5   blue, darkest first
 *   c1 c2 c3         cyan, darkest first
 *   g1 g2            light grey (no change), dark grey (don't know)
 *
 * Every tone declares its fill and the text colour that reads on it, as CSS
 * custom properties with a `prefers-color-scheme: dark` block. In the dark
 * palette the ramp flips so "darkest" still means "most contrast with the page".
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SERIF = "Georgia, 'Times New Roman', 'DejaVu Serif', serif";
const SANS = "'Helvetica Neue', Helvetica, Arial, 'DejaVu Sans', sans-serif";

export const TONES = ['b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'g1', 'g2'];

// [fill, text on that fill]
const LIGHT = {
  bg: '#FFFFFF', tx: '#16181C', mu: '#5A5F66', fa: '#8A9099', rule: '#C9CDD2', grid: '#ECEEF1', track: '#EDEFF2',
  b1: ['#0B2A5B', '#FFFFFF'], b2: ['#1F4E9C', '#FFFFFF'], b3: ['#3F7FD6', '#FFFFFF'],
  b4: ['#86B2EC', '#0F1A2E'], b5: ['#C7DCF7', '#0F1A2E'],
  c1: ['#0A7FA6', '#FFFFFF'], c2: ['#2BB3DE', '#0F1A2E'], c3: ['#A4DEF1', '#0F1A2E'],
  g1: ['#E3E5E8', '#16181C'], g2: ['#6E7278', '#FFFFFF'],
};

const DARK = {
  bg: '#14161A', tx: '#E8EAED', mu: '#A8ACB1', fa: '#7F858C', rule: '#3E4248', grid: '#24272B', track: '#23262A',
  b1: ['#DCE8FB', '#0E1116'], b2: ['#9FC0F1', '#0E1116'], b3: ['#5D93E3', '#0E1116'],
  b4: ['#33609F', '#F0F3F8'], b5: ['#1F3A63', '#F0F3F8'],
  c1: ['#8EE0F7', '#0E1116'], c2: ['#33B5DE', '#0E1116'], c3: ['#1A5E77', '#F0F3F8'],
  g1: ['#34373C', '#E8EAED'], g2: ['#9AA0A8', '#0E1116'],
};

function vars(p) {
  const out = ['bg', 'tx', 'mu', 'fa', 'rule', 'grid', 'track'].map((k) => `--${k}:${p[k]}`);
  for (const k of TONES) out.push(`--${k}:${p[k][0]}`, `--${k}-t:${p[k][1]}`);
  return out.join(';');
}

const STYLE = `<style>svg{${vars(LIGHT)}}@media (prefers-color-scheme:dark){svg{${vars(DARK)}}}</style>`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const r = (n) => Math.round(n * 10) / 10;
const tone = (k, dflt = 'b3') => (TONES.includes(k) ? k : dflt);

/** Vietnamese number: decimal comma, no trailing `.0`. */
export function vnum(n, digits) {
  const d = digits ?? (Number.isInteger(n) ? 0 : String(n).split('.')[1]?.length ?? 1);
  return n.toFixed(Math.min(d, 4)).replace('.', ',');
}

/** Split a string into lines of at most `max` characters. */
export function wrap(s, max) {
  const lines = [];
  let cur = '';
  // A slash is a break point too ("Personal/individual"), and it stays on the line it ends.
  const words = String(s).split(/\s+/).flatMap((w) => w.split(/(?<=\/)/).map((p, i, a) => (i < a.length - 1 ? p + '\u0000' : p)));
  for (const w of words) {
    if (!w) continue;
    const glue = cur.endsWith('\u0000') ? '' : ' ';
    if (cur && (cur + glue + w).replace(/\u0000/g, '').length > max) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? cur + glue + w : w;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines.map((l) => l.replace(/\u0000/g, '')) : [''];
}

/* ─────────────────────────────── primitives ─────────────────────────────── */

// Width estimates. No font metrics in Node, so these err wide: a label that is
// estimated too wide gets moved outside its bar, one estimated too narrow spills.
const tw = (s, size, serif = false) => String(s).length * size * (serif ? 0.5 : 0.56);
const wrapPx = (s, px, size, serif = false) => wrap(s, Math.max(4, Math.floor(px / (size * (serif ? 0.5 : 0.56)))));

/**
 * One line of text. Colour always goes in `fill` as a CSS variable; no classes,
 * so nothing in <style> can override a fill set on the element.
 */
function T(x, y, s, o = {}) {
  const fill = o.fill ?? 'var(--tx)';
  const tr = o.rotate ? ` transform='rotate(${o.rotate} ${r(x)} ${r(y)})'` : '';
  const ff = o.serif ? ` font-family="${SERIF}"` : '';
  return (
    `<text x='${r(x)}' y='${r(y)}' text-anchor='${o.anchor ?? 'start'}' font-size='${o.size ?? 12}' ` +
    `font-weight='${o.weight ?? 400}' fill='${fill}'${ff}${tr}>${esc(s)}</text>`
  );
}

const rect = (x, y, w, h, fill, extra = '') =>
  w > 0 && h > 0 ? `<rect x='${r(x)}' y='${r(y)}' width='${r(w)}' height='${r(h)}' fill='${fill}'${extra}/>` : '';

const line = (x1, y1, x2, y2, stroke = 'var(--rule)', w = 1, dash) =>
  `<line x1='${r(x1)}' y1='${r(y1)}' x2='${r(x2)}' y2='${r(y2)}' stroke='${stroke}' stroke-width='${w}'${dash ? ` stroke-dasharray='${dash}'` : ''}/>`;

/** A label stack: lines centred on `y`, `lh` apart. */
function lines(x, y, ls, o = {}) {
  const lh = o.lh ?? (o.size ?? 12) + 3;
  let yy = y - ((ls.length - 1) * lh) / 2 + (o.size ?? 12) * 0.35;
  let out = '';
  for (const l of ls) {
    out += T(x, yy, l, o);
    yy += lh;
  }
  return out;
}

export function svg(w, h, body) {
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${r(w)} ${r(h)}' width='${r(w)}' height='${r(h)}' font-family="${SANS}">` +
    STYLE + rect(0, 0, w, h, 'var(--bg)') + body + `</svg>`
  );
}

function numFmt({ locale, digits, suffix = '' } = {}) {
  return (v) => (locale === 'vi' ? vnum(v, digits) : digits != null ? v.toFixed(digits) : String(v)) + suffix;
}

/** A value printed inside its segment when it fits, else left out (or put outside by the caller). */
function segLabel(x, y, w, h, s, k, size = 11) {
  if (w < tw(s, size) + 5 || h < size + 2) return '';
  return T(x + w / 2, y + h / 2 + size * 0.36, s, { size, anchor: 'middle', fill: `var(--${k}-t)` });
}

/* ─────────────────────────────── page frame ─────────────────────────────── */

const PAD = 24;

/** Swatch row, wrapping. `dots` draws circles (for dot plots). Returns { body, h }. */
function legendRow(items, x0, y0, maxW, dots = false) {
  if (!items?.length) return { body: '', h: 0 };
  let x = x0;
  let y = y0;
  let b = '';
  for (const it of items) {
    const w = 18 + tw(it.name, 11.5) + 16;
    if (x > x0 && x + w > x0 + maxW) {
      x = x0;
      y += 18;
    }
    const k = tone(it.tone);
    b += dots
      ? `<circle cx='${r(x + 6)}' cy='${r(y - 4)}' r='5.5' fill='var(--${k})'/>`
      : rect(x, y - 10, 12, 12, `var(--${k})`);
    b += T(x + 18, y, it.name, { size: 11.5, fill: 'var(--mu)' });
    x += w;
  }
  return { body: b, h: y - y0 + 18 };
}

/**
 * Header, body, footer. `draw(top)` returns { body, h }; the page is sized
 * around it.
 */
function page(o, W, draw, { legend, dots = false } = {}) {
  let b = '';
  let y = PAD;
  if (o.exhibit != null) {
    y += 10;
    b += T(PAD, y, `Exhibit ${o.exhibit}`, { size: 11.5, fill: 'var(--mu)' });
    y += 14;
  }
  if (o.title) {
    for (const l of wrapPx(o.title, W - 2 * PAD, 20, true)) {
      y += 24;
      b += T(PAD, y, l, { size: 20, weight: 700, serif: true });
    }
    y += 8;
  }
  if (o.subtitle || o.unit) {
    const sub = [o.subtitle, o.unit].filter(Boolean).join(', ');
    const ls = wrapPx(sub, W - 2 * PAD, 12.5);
    for (const l of ls) {
      y += 17;
      b += T(PAD, y, l, { size: 12.5, weight: 700 });
    }
    y += 4;
  }
  const lg = legendRow(legend, PAD, y + 18, W - 2 * PAD, dots);
  if (lg.h) {
    b += lg.body;
    y += lg.h + 8;
  }
  y += 12;
  const body = draw(y);
  b += body.body;
  y += body.h + 14;
  const foot = [...(o.notes ?? []), ...(o.source ? [`Source: ${o.source}`] : [])];
  for (const n of foot) {
    for (const l of wrapPx(n, W - 2 * PAD, 10)) {
      y += 13;
      b += T(PAD, y, l, { size: 10, fill: 'var(--mu)' });
    }
  }
  return svg(W, y + PAD, b);
}

const labelColumn = (labels, size, cap) =>
  Math.min(cap, Math.max(60, ...labels.map((l) => tw(l, size)))) + 20;

function rowLabel(x, yMid, label, maxW, o = {}) {
  const ls = wrapPx(label, maxW, o.size ?? 12);
  return { body: lines(x, yMid, ls, { size: o.size ?? 12, anchor: 'end', weight: o.weight }), n: ls.length };
}

/* ──────────────────────────── 1 — trackBars ──────────────────────────── */

/**
 * One bar per row on a grey track that runs to `max`. For "% who say yes" by
 * group, ranked.
 *
 *   trackBars({
 *     exhibit: 4, title: '…', subtitle: 'Organizations that …, by industry', unit: '% of respondents',
 *     rows: [{ label: 'Technology', value: 41 }, …],
 *     total: { label: 'Total', value: 32 },          // optional, under a rule
 *     tone: 'c2', max: 100, sort: false,
 *     notes: ['¹ Asked only of …'], source: 'Survey of 1,719 participants, 2026',
 *   })
 */
export function trackBars(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const rows = o.sort ? [...o.rows].sort((a, b) => b.value - a.value) : o.rows;
  const max = o.max ?? 100;
  const k = tone(o.tone, 'c2');
  const all = [...rows, ...(o.total ? [o.total] : [])];
  const LW = labelColumn(all.map((x) => x.label), 12, 230);
  const bx = PAD + LW;
  const bw = W - PAD - bx;
  const bh = 18;
  const step = 26;
  return page(o, W, (top) => {
    let b = '';
    let y = top;
    const one = (row, bold) => {
      const w = (row.value / max) * bw;
      const lab = rowLabel(bx - 10, y + bh / 2, row.label, LW - 12, { weight: bold ? 700 : 400 });
      b += lab.body;
      b += rect(bx, y, bw, bh, 'var(--track)');
      b += rect(bx, y, w, bh, `var(--${k})`);
      const s = f(row.value);
      b += w > tw(s, 11.5) + 10
        ? T(bx + w - 5, y + bh / 2 + 4, s, { size: 11.5, anchor: 'end', fill: `var(--${k}-t)`, weight: bold ? 700 : 400 })
        : T(bx + w + 5, y + bh / 2 + 4, s, { size: 11.5, weight: bold ? 700 : 400 });
      y += Math.max(step, lab.n * 15 + 10);
    };
    for (const row of rows) one(row, false);
    if (o.total) {
      y += 6;
      b += line(PAD, y - 4, W - PAD, y - 4);
      y += 6;
      one(o.total, true);
    }
    return { body: b, h: y - top };
  });
}

/* ─────────────────────── shared horizontal stack ─────────────────────── */

/**
 * Segments laid left to right from x. `apartAt` is the x where set-apart
 * segments start. Returns { body, ends: [x of each segment end] }.
 */
function hstack(x, y, h, values, series, unit, f, apartAt) {
  let b = '';
  let cx = x;
  let ax = apartAt;
  const spans = [];
  values.forEach((v, i) => {
    const s = series[i] ?? {};
    const k = tone(s.tone);
    const w = (v ?? 0) * unit;
    const sx = s.apart && apartAt != null ? ax : cx;
    b += rect(sx, y, w, h, `var(--${k})`);
    if (v) b += segLabel(sx, y, w, h, f(v), k);
    spans.push([sx, sx + w]);
    if (s.apart && apartAt != null) ax += w;
    else cx += w;
  });
  return { body: b, spans };
}

/* ──────────────────────────── 2 — stackBars ──────────────────────────── */

/**
 * Part-to-whole bars that do not reach 100%: the buckets shown are a subset of
 * the answers ("decrease by ≥20% / 11–19% / ≤10%"; the rest are not shown).
 * The longest bar spans the width unless `max` says otherwise.
 *
 *   stackBars({
 *     series: [{ name: 'Decrease by ≥20%', tone: 'b1' }, { name: '11–19%', tone: 'b2' }, { name: '≤10%', tone: 'b3' }],
 *     rows: [{ label: 'Supply chain management', values: [3, 10, 28] }, …],
 *     total: { label: 'Total', values: [8, 30, 23] },      // optional
 *     sort: false,          // 'sum' ranks by total length
 *     showSum: false,       // true prints the row total after the bar
 *   })
 */
export function stackBars(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const sum = (v) => v.reduce((a, b) => a + (b ?? 0), 0);
  const rows = o.sort === 'sum' ? [...o.rows].sort((a, b) => sum(b.values) - sum(a.values)) : o.rows;
  const all = [...rows, ...(o.total ? [o.total] : [])];
  const max = o.max ?? Math.max(...all.map((x) => sum(x.values)));
  const LW = labelColumn(all.map((x) => x.label), 12, 230);
  const bx = PAD + LW;
  const bw = W - PAD - bx - (o.showSum ? 34 : 0);
  const unit = bw / max;
  const bh = 20;
  const step = 28;
  return page(o, W, (top) => {
    let b = '';
    let y = top;
    const one = (row, bold) => {
      const lab = rowLabel(bx - 10, y + bh / 2, row.label, LW - 12, { weight: bold ? 700 : 400 });
      b += lab.body;
      const st = hstack(bx, y, bh, row.values, o.series, unit, f);
      b += st.body;
      if (o.showSum) b += T(st.spans.at(-1)[1] + 6, y + bh / 2 + 4, f(sum(row.values)), { size: 11.5, weight: 700 });
      y += Math.max(step, lab.n * 15 + 10);
    };
    for (const row of rows) one(row, false);
    if (o.total) {
      y += 6;
      b += line(PAD, y - 4, W - PAD, y - 4);
      y += 6;
      one(o.total, true);
    }
    return { body: b, h: y - top };
  }, { legend: o.legend ?? o.series });
}

/* ──────────────────────────── 3 — shareBars ──────────────────────────── */

/**
 * 100% bars. Covers the 5-phase "scaling / piloting / … / don't know" split and
 * the 7-point diverging scale ("decrease by >20%" … "increase by >20%") with
 * "Don't know" set apart at the right.
 *
 *   shareBars({
 *     series: [
 *       { name: 'Decrease by >20%', tone: 'b1' }, { name: 'Decrease by 11–20%', tone: 'b2' },
 *       { name: 'Decrease by 3–10%', tone: 'b4' }, { name: 'Little or no change', tone: 'g1' },
 *       { name: 'Increase by 3–10%', tone: 'c3' }, { name: 'Increase by 11–20%', tone: 'c2' },
 *       { name: 'Increase by >20%', tone: 'c1' }, { name: "Don't know", tone: 'g2', apart: true },
 *     ],
 *     rows: [{ label: 'Service operations', values: [6, 12, 21, 38, 7, 2, 2, 12] }, …],
 *     labelsAbove: false,   // true: the row label sits above its bar, full width (a few long bars)
 *     sums: [{ from: 0, to: 2 }, { from: 4, to: 6 }],   // brackets under every bar with the summed share
 *     panels: [{ title: '<$1 billion' }, { title: '≥$1 billion' }],  // then row.values is one array per panel
 *   })
 *
 * A row may carry `group: 'Agentic AI'`; consecutive rows with the same group get
 * a bracket and the group's name at the far left.
 */
export function shareBars(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const panels = o.panels ?? [{}];
  const nP = panels.length;
  const vals = (row, p) => (o.panels ? row.values[p] : row.values);
  const series = o.series;
  const isApart = (i) => !!series[i]?.apart;
  const hasGroups = o.rows.some((x) => x.group);
  const GW = hasGroups ? 76 : 0;
  const LW = o.labelsAbove ? 0 : labelColumn(o.rows.map((x) => x.label), 12, 170);
  const x0 = PAD + GW + LW;
  const pGap = nP > 1 ? 22 : 0;
  const pw = (W - PAD - x0 - pGap * (nP - 1)) / nP;
  // One scale for every bar: the widest main part, a gap, the widest set-apart part.
  let maxMain = 0;
  let maxApart = 0;
  for (const row of o.rows)
    for (let p = 0; p < nP; p++) {
      const v = vals(row, p);
      maxMain = Math.max(maxMain, v.reduce((a, x, i) => a + (isApart(i) ? 0 : x ?? 0), 0));
      maxApart = Math.max(maxApart, v.reduce((a, x, i) => a + (isApart(i) ? x ?? 0 : 0), 0));
    }
  const gapU = maxApart ? 4 : 0;
  const unit = pw / (maxMain + gapU + maxApart);
  const bh = o.barHeight ?? (o.labelsAbove ? 22 : 20);
  const sums = o.sums ?? [];
  return page(o, W, (top) => {
    let b = '';
    let y = top;
    if (nP > 1 || panels[0].title) {
      let th = 0;
      panels.forEach((p, i) => {
        if (!p.title) return;
        const ls = wrapPx(p.title, pw, 12);
        th = Math.max(th, ls.length);
        ls.forEach((l, j) => (b += T(x0 + i * (pw + pGap), y + 12 + j * 15, l, { size: 12, weight: 700 })));
      });
      y += th * 15 + 10;
    }
    let groupStart = null;
    let lastGroup;
    const closeGroup = (yEnd) => {
      if (groupStart == null) return;
      const gx = PAD + GW - 8;
      b += line(gx, groupStart, gx, yEnd, 'var(--mu)', 1);
      b += line(gx, groupStart, gx + 4, groupStart, 'var(--mu)', 1) + line(gx, yEnd, gx + 4, yEnd, 'var(--mu)', 1);
      b += lines(gx - 6, (groupStart + yEnd) / 2, wrapPx(lastGroup, GW - 14, 11.5), { size: 11.5, anchor: 'end', weight: 700 });
      groupStart = null;
    };
    for (const row of o.rows) {
      if (row.group !== lastGroup) {
        closeGroup(y - 4);
        if (row.group) groupStart = y;
        lastGroup = row.group;
      }
      let labelH = 0;
      if (o.labelsAbove) {
        b += T(x0, y + 12, row.label, { size: 12, weight: 700 });
        labelH = 18;
      }
      const by = y + labelH;
      let rowH = bh;
      for (let p = 0; p < nP; p++) {
        const px = x0 + p * (pw + pGap);
        const st = hstack(px, by, bh, vals(row, p), series, unit, f, maxApart ? px + (maxMain + gapU) * unit : undefined);
        b += st.body;
        // Tiny segments whose number did not fit: the number goes under the bar,
        // pushed right just far enough not to touch the one before it.
        let freeX = -Infinity;
        vals(row, p).forEach((v, i) => {
          const [a, z] = st.spans[i];
          const s = f(v);
          if (!v || z - a >= tw(s, 11) + 5) return;
          const half = tw(s, 9.5) / 2;
          const x = Math.max((a + z) / 2, freeX + half + 3);
          b += T(x, by + bh + 11, s, { size: 9.5, anchor: 'middle', fill: 'var(--mu)' });
          freeX = x + half;
          if (!sums.length) rowH = Math.max(rowH, bh + 12);
        });
        for (const s of sums) {
          const [a] = st.spans[s.from];
          const z = st.spans[s.to][1];
          const v = vals(row, p).slice(s.from, s.to + 1).reduce((m, x) => m + (x ?? 0), 0);
          const yb = by + bh + 16;
          b += line(a, by + bh + 4, a, yb, 'var(--tx)') + line(a, yb, z, yb, 'var(--tx)') + line(z, by + bh + 4, z, yb, 'var(--tx)');
          b += T((a + z) / 2, yb + 15, f(v), { size: 12.5, weight: 700, anchor: 'middle' });
          rowH = Math.max(rowH, bh + 36);
        }
      }
      if (!o.labelsAbove) {
        const lab = rowLabel(x0 - 10, by + bh / 2, row.label, LW - 12);
        b += lab.body;
        rowH = Math.max(rowH, lab.n * 15);
      }
      y += labelH + rowH + (o.labelsAbove ? 18 : 12);
    }
    closeGroup(y - 12);
    return { body: b, h: y - top };
  }, { legend: o.legend ?? series });
}

/* ─────────────────────── shared vertical stacks ─────────────────────── */

/** Stacked columns from a baseline. Returns { body, w, tops: per column [y of each segment's middle] }. */
function columnStacks(x0, base, plotH, columns, series, max, f, { colW = 58, gap = 26 } = {}) {
  let b = '';
  const mids = [];
  columns.forEach((c, ci) => {
    const x = x0 + ci * (colW + gap);
    let y = base;
    const m = [];
    c.values.forEach((v, i) => {
      const k = tone(series[i]?.tone);
      const h = ((v ?? 0) / max) * plotH;
      b += rect(x, y - h, colW, h, `var(--${k})`);
      b += segLabel(x, y - h, colW, h, f(v), k, 12);
      m.push(y - h / 2);
      y -= h;
    });
    mids.push(m);
    b += T(x + colW / 2, base + 16, c.label, { size: 11.5, anchor: 'middle', fill: 'var(--mu)' });
  });
  return { body: b, w: columns.length * colW + (columns.length - 1) * gap, mids };
}

/** Series names next to the last column, at the middle of each segment, nudged apart. */
function sideLabels(x, mids, series, maxW) {
  let b = '';
  let prev = Infinity;
  const ys = [...mids];
  for (let i = 0; i < ys.length; i++) {
    let y = ys[i];
    if (prev - y < 15) y = prev - 15;
    prev = y;
    const ls = wrapPx(series[i].name, maxW, 11.5);
    b += lines(x, y, ls, { size: 11.5, fill: 'var(--mu)' });
  }
  return b;
}

/* ──────────────────────────── 4 — shareColumns ──────────────────────────── */

/**
 * 100% stacked columns in one or more panels, series named beside the last
 * column instead of in a legend row.
 *
 *   shareColumns({
 *     series: [{ name: 'At least scaling', tone: 'b1' }, { name: 'Piloting', tone: 'b3' },
 *              { name: 'Experimenting', tone: 'b4' }, { name: 'No use of agents', tone: 'g1' }],
 *     panels: [{ title: '<$1 billion revenue', columns: [{ label: '2025', values: [21, 14, 23, 42] }, …] }, …],
 *     plotHeight: 280,
 *   })
 */
export function shareColumns(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const plotH = o.plotHeight ?? 280;
  const sideW = 120;
  return page(o, W, (top) => {
    let b = '';
    const nP = o.panels.length;
    const avail = W - 2 * PAD - sideW;
    const pw = avail / nP;
    let titleH = 0;
    for (const p of o.panels) titleH = Math.max(titleH, p.title ? wrapPx(p.title, pw - 10, 12).length : 0);
    const base = top + titleH * 15 + 10 + plotH;
    o.panels.forEach((p, i) => {
      const n = p.columns.length;
      const colW = Math.min(64, (pw - 30) / n - 20);
      const w = n * colW + (n - 1) * 26;
      const x = PAD + i * pw + (pw - w) / 2;
      if (p.title) b += lines(x + w / 2, top + (titleH * 15) / 2, wrapPx(p.title, pw - 10, 12), { size: 12, weight: 700, anchor: 'middle' });
      const max = Math.max(...p.columns.map((c) => c.values.reduce((a, v) => a + (v ?? 0), 0)));
      const cs = columnStacks(x, base, plotH, p.columns, o.series, max, f, { colW });
      b += cs.body;
      if (i === nP - 1) b += sideLabels(x + w + 10, cs.mids.at(-1), o.series, sideW - 14);
      if (i < nP - 1) b += line(PAD + (i + 1) * pw, top, PAD + (i + 1) * pw, base + 20, 'var(--rule)');
    });
    return { body: b, h: base - top + 26 };
  });
}

/* ──────────────────────────── 5 — groupColumns ──────────────────────────── */

/**
 * Two or three series side by side per category: "high performers vs everyone
 * else". Value on top of each column, category under the group.
 *
 *   groupColumns({
 *     series: [{ name: 'AI high performers', tone: 'c2' }, { name: 'All other respondents', tone: 'b1' }],
 *     groups: [{ label: 'Knowledge management', values: [32, 10] }, …],
 *     brackets: [{ from: 2, to: 3, label: 'Agentic AI' }],    // a line over groups 2..3
 *   })
 *
 * Small multiples: pass `panels: [{ title, values: [a, b] }, …]` instead of
 * `groups`, and `perRow` (default 7). Every panel shares one scale.
 */
export function groupColumns(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const nS = o.series.length;
  if (o.panels) return groupPanels(o, W, f, nS);
  const groups = o.groups;
  const max = o.max ?? Math.max(...groups.flatMap((g) => g.values)) * 1.08;
  const plotH = o.plotHeight ?? 210;
  const gw = (W - 2 * PAD) / groups.length;
  const colW = Math.min(30, (gw - 16) / nS);
  // One type size for every category: the longest word in any label has to fit a group's width.
  const longest = Math.max(...groups.flatMap((g) => String(g.label).split(/[\s/]+/).map((w) => w.length)));
  const size = Math.max(9, Math.min(11.5, (gw - 6) / (longest * 0.56)));
  return page(o, W, (top) => {
    let b = '';
    const brTop = o.brackets?.length ? 26 : 0;
    const base = top + brTop + 14 + plotH;
    let labelLines = 1;
    groups.forEach((g, gi) => {
      const cx = PAD + gi * gw + gw / 2;
      const x = cx - (nS * colW) / 2;
      g.values.forEach((v, i) => {
        const k = tone(o.series[i]?.tone);
        const h = (v / max) * plotH;
        b += rect(x + i * colW, base - h, colW - 2, h, `var(--${k})`);
        b += T(x + i * colW + (colW - 2) / 2, base - h - 4, f(v), { size: 11, anchor: 'middle' });
      });
      const ls = wrapPx(g.label, gw - 6, size);
      labelLines = Math.max(labelLines, ls.length);
      ls.forEach((l, j) => (b += T(cx, base + 16 + j * (size + 3), l, { size, anchor: 'middle' })));
    });
    b += line(PAD, base, W - PAD, base, 'var(--rule)');
    for (const br of o.brackets ?? []) {
      const a = PAD + br.from * gw + 8;
      const z = PAD + (br.to + 1) * gw - 8;
      const y = top + 14;
      b += line(a, y + 6, a, y, 'var(--tx)') + line(a, y, z, y, 'var(--tx)') + line(z, y, z, y + 6, 'var(--tx)');
      b += T((a + z) / 2, y - 5, br.label, { size: 12, weight: 700, anchor: 'middle' });
    }
    return { body: b, h: base - top + 8 + labelLines * 14 };
  }, { legend: o.legend ?? o.series });
}

function groupPanels(o, W, f, nS) {
  const per = o.perRow ?? 7;
  const pw = (W - 2 * PAD) / per;
  const max = o.max ?? Math.max(...o.panels.flatMap((p) => p.values)) * 1.08;
  const plotH = o.plotHeight ?? 130;
  const colW = Math.min(26, (pw - 20) / nS);
  return page(o, W, (top) => {
    let b = '';
    let y = top;
    for (let r0 = 0; r0 < o.panels.length; r0 += per) {
      const row = o.panels.slice(r0, r0 + per);
      const titleN = Math.max(...row.map((p) => wrapPx(p.title, pw - 12, 11).length));
      const base = y + titleN * 13 + 12 + plotH;
      row.forEach((p, i) => {
        const px = PAD + i * pw;
        b += line(px, y, px, base, 'var(--rule)');
        wrapPx(p.title, pw - 12, 11).forEach((l, j) => (b += T(px + 6, y + 11 + j * 13, l, { size: 11 })));
        const x = px + (pw - nS * colW) / 2;
        p.values.forEach((v, si) => {
          const k = tone(o.series[si]?.tone);
          const h = (v / max) * plotH;
          b += rect(x + si * colW, base - h, colW - 2, h, `var(--${k})`);
          b += T(x + si * colW + (colW - 2) / 2, base - h - 4, f(v), { size: 10.5, anchor: 'middle' });
        });
      });
      b += line(PAD, base, PAD + row.length * pw, base, 'var(--rule)');
      y = base + 22;
    }
    return { body: b, h: y - top };
  }, { legend: o.legend ?? o.series });
}

/* ──────────────────────────── 6 — panelBars ──────────────────────────── */

/**
 * One list of rows read across panels: each cell is a bar from the panel's left
 * edge. Roles across the top and effects down the side; or two respondent
 * groups down the side and three objectives across.
 *
 *   panelBars({
 *     panels: [{ title: 'C-level' }, { title: 'Midlevel manager', sub: '(eg, …)' }, …],
 *     rows: [{ label: 'Improves my productivity', values: [80, 81, 81, 76] },
 *            { label: 'Hurts my ability to think critically', values: [9, 8, 20, 16], tone: 'g2' }],
 *     tone: 'c2', max: 100,
 *     legend: [{ name: 'Positive', tone: 'c2' }, { name: 'Negative', tone: 'g2' }],
 *   })
 */
export function panelBars(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const nP = o.panels.length;
  const max = o.max ?? 100;
  const LW = labelColumn(o.rows.map((x) => x.label), 12, 220);
  const x0 = PAD + LW;
  const pw = (W - PAD - x0) / nP;
  const bh = o.barHeight ?? 18;
  return page(o, W, (top) => {
    let b = '';
    let th = 0;
    o.panels.forEach((p, i) => {
      const ls = wrapPx(p.title, pw - 10, 12);
      const ss = p.sub ? wrapPx(p.sub, pw - 10, 11) : [];
      ls.forEach((l, j) => (b += T(x0 + i * pw + 4, top + 12 + j * 15, l, { size: 12, weight: 700 })));
      ss.forEach((l, j) => (b += T(x0 + i * pw + 4, top + 12 + ls.length * 15 + j * 14, l, { size: 11, fill: 'var(--mu)' })));
      th = Math.max(th, ls.length * 15 + ss.length * 14);
    });
    let y = top + th + 10;
    for (const row of o.rows) {
      const k = tone(row.tone ?? o.tone, 'c2');
      const lab = rowLabel(x0 - 10, y + bh / 2, row.label, LW - 12);
      b += lab.body;
      row.values.forEach((v, i) => {
        const px = x0 + i * pw + 4;
        const w = (v / max) * (pw - 30);
        b += rect(px, y, w, bh, `var(--${k})`);
        const s = f(v);
        b += w > tw(s, 11) + 8
          ? T(px + w - 4, y + bh / 2 + 4, s, { size: 11, anchor: 'end', fill: `var(--${k}-t)` })
          : T(px + w + 4, y + bh / 2 + 4, s, { size: 11 });
      });
      y += Math.max(bh, lab.n * 15) + 9;
    }
    for (let i = 1; i < nP; i++) b += line(x0 + i * pw - 4, top, x0 + i * pw - 4, y - 4, 'var(--grid)');
    return { body: b, h: y - top };
  }, { legend: o.legend });
}

/* ──────────────────────────── 7 — heatmap ──────────────────────────── */

/**
 * Rows × columns, each cell shaded by its value on the blue ramp (five steps,
 * `max` = darkest). Column heads on a slant so long names fit narrow cells.
 *
 *   heatmap({
 *     cols: ['Total', 'Technology', 'Media and telecom', …],
 *     rows: [{ label: 'IT', values: [12, 23, 18, …] }, …],
 *     apartFirst: true,   // a gap after the first column (a Total)
 *   })
 */
export function heatmap(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const max = o.max ?? Math.max(...o.rows.flatMap((x) => x.values));
  const LW = labelColumn(o.rows.map((x) => x.label), 11.5, 130);
  const gapAfter = o.apartFirst ? 8 : 0;
  // A slanted head runs up and to the right of its column; the last few need room past the grid.
  const n = o.cols.length;
  const cw0 = (W - 2 * PAD - LW - gapAfter) / n;
  const over = Math.max(0, ...o.cols.map((c, i) => tw(c, 11) * 0.71 - (n - 1 - i) * cw0 - cw0 / 2));
  const cw = (W - 2 * PAD - LW - gapAfter - over) / n;
  const ch = o.cellHeight ?? 30;
  const ramp = ['b5', 'b4', 'b3', 'b2', 'b1'];
  const toneOf = (v) => ramp[Math.min(4, Math.floor((v / max) * 5))];
  const headH = Math.min(150, Math.max(...o.cols.map((c) => tw(c, 11))) * 0.72 + 14);
  return page(o, W, (top) => {
    let b = '';
    const x0 = PAD + LW;
    const colX = (i) => x0 + i * cw + (i > 0 ? gapAfter : 0);
    o.cols.forEach((c, i) => {
      const x = colX(i) + cw / 2;
      b += T(x, top + headH, c, { size: 11, rotate: -45, weight: i === 0 && o.apartFirst ? 700 : 400 });
    });
    let y = top + headH + 8;
    for (const row of o.rows) {
      const lab = rowLabel(x0 - 8, y + ch / 2, row.label, LW - 10, { size: 11.5 });
      b += lab.body;
      const h = Math.max(ch, lab.n * 15 + 8);
      row.values.forEach((v, i) => {
        const k = toneOf(v);
        b += rect(colX(i) + 1, y + 1, cw - 2, h - 2, `var(--${k})`);
        b += T(colX(i) + cw / 2, y + h / 2 + 4, f(v), { size: 11, anchor: 'middle', fill: `var(--${k}-t)` });
      });
      y += h;
    }
    return { body: b, h: y - top };
  });
}

/* ──────────────────────────── 8 — dotRows ──────────────────────────── */

/**
 * Two dots per row on one axis, joined by a bar: the gap between two groups,
 * row by row, when each row needs a sentence of text.
 *
 *   dotRows({
 *     series: [{ name: 'All other respondents', tone: 'b1' }, { name: 'AI high performers', tone: 'c2' }],
 *     axis: { min: 0, max: 80, step: 10 },
 *     rows: [{ group: 'Strategy', label: 'Transformative ambition:', text: 'Expects to use AI for …', values: [17, 62] }, …],
 *   })
 */
export function dotRows(o = {}) {
  const W = o.width ?? 760;
  const { min = 0, max = 100, step = 10 } = o.axis ?? {};
  const GW = o.rows.some((x) => x.group) ? 84 : 0;
  const plotW = o.plotWidth ?? 240;
  const TWd = W - 2 * PAD - GW - plotW - 16;
  const px0 = W - PAD - plotW;
  const X = (v) => px0 + ((v - min) / (max - min)) * plotW;
  return page(o, W, (top) => {
    let b = '';
    const ticks = [];
    for (let v = min; v <= max + 1e-9; v += step) ticks.push(v);
    const axis = (y) => ticks.map((v) => T(X(v), y, String(v), { size: 10.5, anchor: 'middle', fill: 'var(--fa)' })).join('');
    b += axis(top + 10);
    let y = top + 18;
    let last;
    for (const row of o.rows) {
      const text = [row.label, row.text].filter(Boolean).join(' ');
      const ls = wrapPx(text, TWd, 11.5);
      const h = Math.max(30, ls.length * 15 + 12);
      b += line(PAD, y, W - PAD, y, 'var(--grid)');
      if (row.group && row.group !== last)
        wrapPx(row.group, GW - 10, 11.5).forEach((l, j) => (b += T(PAD, y + 16 + j * 14, l, { size: 11.5, weight: 700 })));
      last = row.group;
      ls.forEach((l, j) => {
        const yy = y + 16 + j * 15;
        if (j === 0 && row.label && l.startsWith(row.label)) {
          b += `<text x='${r(PAD + GW)}' y='${r(yy)}' font-size='11.5' fill='var(--tx)'><tspan font-weight='700'>${esc(row.label)}</tspan>${esc(l.slice(row.label.length))}</text>`;
        } else b += T(PAD + GW, yy, l, { size: 11.5 });
      });
      const cy = y + h / 2;
      const xs = row.values.map(X);
      b += line(Math.min(...xs), cy, Math.max(...xs), cy, 'var(--g1)', 5);
      row.values.forEach((v, i) => {
        b += `<circle cx='${r(X(v))}' cy='${r(cy)}' r='6' fill='var(--${tone(o.series[i]?.tone)})' stroke='var(--bg)' stroke-width='1.5'/>`;
      });
      y += h;
    }
    b += line(PAD, y, W - PAD, y, 'var(--grid)');
    b += axis(y + 16);
    return { body: b, h: y - top + 22 };
  }, { legend: o.legend ?? o.series, dots: true });
}

/* ──────────────────────────── 9 — lineWithStack ──────────────────────────── */

/**
 * A trend line with every point labelled, beside the latest years split into
 * stacked columns. For "share using X, by year" next to "and what kind of use".
 *
 *   lineWithStack({
 *     line: { title: 'Organizations that use AI in at least 1 function', max: 100, step: 20,
 *             ticks: [2018, 2020, 2022, 2024, 2026],
 *             points: [{ x: 2017.5, v: 47 }, …], tone: 'b1' },
 *     stack: { title: 'Phase of AI use', series: [{ name: 'At least scaling', tone: 'b1' }, …],
 *              columns: [{ label: '2025', values: [38, 30, 32] }, { label: '2026', values: [44, 34, 22] }],
 *              callout: '+6 percentage points' },
 *   })
 */
export function lineWithStack(o = {}) {
  const W = o.width ?? 760;
  const f = numFmt(o);
  const L = o.line;
  const S = o.stack;
  const plotH = o.plotHeight ?? 220;
  const leftW = (W - 2 * PAD) * 0.56;
  return page(o, W, (top) => {
    let b = '';
    const tTop = top;
    b += T(PAD, tTop + 12, L.title, { size: 12, weight: 700 });
    b += T(PAD + leftW + 20, tTop + 12, S.title, { size: 12, weight: 700 });
    const base = tTop + 30 + plotH;
    // line panel
    const ax0 = PAD + 26;
    const ax1 = PAD + leftW - 6;
    const xs = L.points.map((p) => p.x);
    const xmin = Math.min(...xs, ...(L.ticks ?? []));
    const xmax = Math.max(...xs, ...(L.ticks ?? []));
    const X = (x) => ax0 + 8 + ((x - xmin) / (xmax - xmin)) * (ax1 - ax0 - 16);
    const ymax = L.max ?? 100;
    const Y = (v) => base - (v / ymax) * plotH;
    for (let v = 0; v <= ymax; v += L.step ?? 20) {
      b += line(ax0, Y(v), ax1, Y(v), 'var(--grid)');
      b += T(ax0 - 6, Y(v) + 4, f(v), { size: 10.5, anchor: 'end', fill: 'var(--fa)' });
    }
    for (const t of L.ticks ?? []) b += T(X(t), base + 16, String(t), { size: 11, anchor: 'middle', fill: 'var(--mu)' });
    const k = tone(L.tone, 'b1');
    b += `<polyline points='${L.points.map((p) => `${r(X(p.x))},${r(Y(p.v))}`).join(' ')}' fill='none' stroke='var(--${k})' stroke-width='2'/>`;
    for (const p of L.points) {
      b += `<circle cx='${r(X(p.x))}' cy='${r(Y(p.v))}' r='3.5' fill='var(--${k})'/>`;
      b += T(X(p.x), Y(p.v) - 8, f(p.v), { size: 11, anchor: 'middle' });
    }
    // stack panel
    const sx = PAD + leftW + 20;
    const colW = 54;
    const gap = S.callout ? 92 : 30;
    const max = Math.max(...S.columns.map((c) => c.values.reduce((a, v) => a + v, 0)));
    const cs = columnStacks(sx, base, plotH, S.columns, S.series, max, f, { colW, gap });
    b += cs.body;
    b += sideLabels(sx + cs.w + 10, cs.mids.at(-1), S.series, W - PAD - (sx + cs.w + 10));
    if (S.callout) {
      const cx = sx + colW + gap / 2;
      const ls = wrapPx(S.callout, gap - 12, 11.5);
      b += lines(cx, cs.mids[0][0], ls, { size: 11.5, anchor: 'middle', weight: 700 });
    }
    b += line(PAD + leftW + 8, tTop, PAD + leftW + 8, base + 20, 'var(--rule)');
    return { body: b, h: base - top + 24 };
  });
}

/** Write an SVG to `path`, making the folder. Returns the path. */
export function render(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return path;
}
