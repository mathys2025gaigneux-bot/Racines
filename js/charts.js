// Graphiques SVG légers (sans bibliothèque) : courbe de notes, barres, mini-courbes et calendrier.

import { escapeHTML, fmtDay, addDays } from './util.js';

const COLORS = { grid: 'rgba(237,229,206,.12)', axis: 'rgba(237,229,206,.55)', gold: '#D9B65E', sage: '#9DB48A', line: '#C9A24B', bar: '#7FA06E' };

/** points : [{ label, value|null, title }]  — échelle 1..5 */
export function lineChart(points, { w = 340, h = 160, min = 1, max = 5, labelEvery = 5 } = {}) {
  const padL = 24, padR = 8, padT = 10, padB = 22;
  const iw = w - padL - padR, ih = h - padT - padB;
  const x = (i) => padL + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v) => padT + ih - ((v - min) / (max - min)) * ih;
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" xmlns="http://www.w3.org/2000/svg">`;
  for (let v = min; v <= max; v++) {
    s += `<line x1="${padL}" x2="${w - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${COLORS.grid}"/><text x="${padL - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="9.5" fill="${COLORS.axis}">${v}</text>`;
  }
  const valid = points.map((p, i) => ({ ...p, i })).filter((p) => p.value != null);
  if (valid.length) {
    const path = valid.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
    s += `<path d="${path} L${x(valid[valid.length - 1].i).toFixed(1)} ${y(min)} L${x(valid[0].i).toFixed(1)} ${y(min)}Z" fill="${COLORS.gold}" opacity=".10"/>`;
    s += `<path d="${path}" fill="none" stroke="${COLORS.line}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (const p of valid) s += `<circle cx="${x(p.i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3.2" fill="#12251B" stroke="${COLORS.gold}" stroke-width="1.8"><title>${escapeHTML(p.title || `${p.label} : ${p.value.toFixed(1)}`)}</title></circle>`;
  } else {
    s += `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="12" fill="${COLORS.axis}">Pas encore de données</text>`;
  }
  points.forEach((p, i) => {
    if (i % labelEvery === 0 || i === points.length - 1 && points.length < labelEvery + 2) s += `<text x="${x(i)}" y="${h - 6}" text-anchor="middle" font-size="9.5" fill="${COLORS.axis}">${escapeHTML(p.label)}</text>`;
  });
  return s + '</svg>';
}

/** items : [{ label, value, title }] */
export function barChart(items, { w = 340, h = 130, labelEvery = 2 } = {}) {
  const padL = 24, padR = 8, padT = 10, padB = 22;
  const iw = w - padL - padR, ih = h - padT - padB;
  const maxV = Math.max(1, ...items.map((i) => i.value));
  const bw = iw / items.length;
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" xmlns="http://www.w3.org/2000/svg">`;
  s += `<line x1="${padL}" x2="${w - padR}" y1="${padT + ih}" y2="${padT + ih}" stroke="${COLORS.grid}"/><text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="9.5" fill="${COLORS.axis}">${maxV}</text><text x="${padL - 6}" y="${padT + ih}" text-anchor="end" font-size="9.5" fill="${COLORS.axis}">0</text>`;
  items.forEach((it, i) => {
    const bh = (it.value / maxV) * ih;
    s += `<rect x="${(padL + i * bw + bw * 0.18).toFixed(1)}" y="${(padT + ih - bh).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${COLORS.bar}" opacity="${it.value ? 0.95 : 0.2}"><title>${escapeHTML(it.title || `${it.label} : ${it.value}`)}</title></rect>`;
    if (i % labelEvery === 0) s += `<text x="${(padL + i * bw + bw / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" font-size="9.5" fill="${COLORS.axis}">${escapeHTML(it.label)}</text>`;
  });
  return s + '</svg>';
}

export function sparkline(values, { w = 64, h = 22 } = {}) {
  const pts = values.map((v, i) => ({ v, i })).filter((p) => p.v != null);
  if (pts.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="2" x2="${w - 2}" y1="${h / 2}" y2="${h / 2}" stroke="${COLORS.grid}" stroke-dasharray="2 3"/></svg>`;
  const x = (i) => 2 + (i / (values.length - 1)) * (w - 4);
  const y = (v) => 3 + (h - 6) - ((v - 1) / 4) * (h - 6);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="${COLORS.sage}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(last.i).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="2.2" fill="${COLORS.gold}"/></svg>`;
}

const MONTHS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];

/** cols : sortie de calendarGrid() */
export function heatmap(cols, { cell = 15, gap = 3 } = {}) {
  const left = 16, top = 16;
  const w = left + cols.length * (cell + gap), h = top + 7 * (cell + gap);
  let s = `<svg class="heatmap" viewBox="0 0 ${w} ${h}" role="group" aria-label="Calendrier de progression" xmlns="http://www.w3.org/2000/svg">`;
  ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach((d, r) => { s += `<text x="0" y="${top + r * (cell + gap) + cell - 3}" font-size="8.5" fill="${COLORS.axis}">${d}</text>`; });
  let lastMonth = -1;
  cols.forEach((col, ci) => {
    const first = col[0].day;
    const mo = Number(first.slice(5, 7)) - 1;
    if (mo !== lastMonth) { s += `<text x="${left + ci * (cell + gap)}" y="10" font-size="8.5" fill="${COLORS.axis}">${MONTHS[mo]}</text>`; lastMonth = mo; }
    col.forEach((c, r) => {
      if (c.future) return;
      const fill = ['rgba(237,229,206,.07)', '#3F6B4B', '#6FA86A', '#D9B65E'][c.level];
      s += `<rect class="hm-cell" data-day="${c.day}" x="${left + ci * (cell + gap)}" y="${top + r * (cell + gap)}" width="${cell}" height="${cell}" rx="3.5" fill="${fill}"><title>${fmtDay(c.day, true)} : ${c.count} exercice(s)</title></rect>`;
    });
  });
  return s + '</svg>';
}

export { addDays };
