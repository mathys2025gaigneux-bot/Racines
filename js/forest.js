// Illustrations SVG générées par le code : forêt fantastique des chapitres et arbre de motivation.
// Tout est déterministe (graine = nom du chapitre) pour que chaque zone garde son visage d'une visite à l'autre.

import { mulberry32, hashStr, escapeHTML, clamp } from './util.js';

const lerp = (a, b, t) => a + (b - a) * t;
function hex(c) { return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); }
function mix(c1, c2, t) { const a = hex(c1), b = hex(c2); return '#' + a.map((v, i) => Math.round(lerp(v, b[i], t)).toString(16).padStart(2, '0')).join(''); }
function ramp(stops, t) {
  t = clamp(t, 0, 1);
  const seg = (stops.length - 1) * t;
  const i = Math.min(stops.length - 2, Math.floor(seg));
  return mix(stops[i], stops[i + 1], seg - i);
}

const GLYPHS = ['∑', '∫', '√', '∞', 'π', '∂', '≡', '∈', 'Δ', 'λ', '⊕', '∀'];
const GROUND = ['#1B2420', '#22372B', '#2C5A3A', '#3E7F4A'];
const CANOPY = ['#5B7F4D', '#6F9F5C', '#8CC26E'];

/* ----------------------------- Zone de chapitre ----------------------------- */

function blobPath(cx, cy, rx, ry, rng) {
  const n = 11;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.88 + rng() * 0.22;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    d += i === 0 ? `M${((pts[n - 1][0] + p[0]) / 2).toFixed(1)} ${((pts[n - 1][1] + p[1]) / 2).toFixed(1)}` : '';
    d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  return d + 'Z';
}

function treeSvg(x, y, s, tier, rng) {
  const th = s * (0.9 + rng() * 0.3);
  const trunk = tier === 0 ? '#3A362F' : tier === 1 ? '#4A3B2C' : '#5A3F2A';
  let g = `<g class="tr t${tier}">`;
  g += `<ellipse cx="${x}" cy="${y + 1}" rx="${s * 0.5}" ry="${s * 0.16}" fill="#000" opacity=".28"/>`;
  g += `<path d="M${x} ${y} L${x} ${y - th}" stroke="${trunk}" stroke-width="${Math.max(2, s * 0.14)}" stroke-linecap="round"/>`;
  if (tier <= 1) {
    const b = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < b; i++) {
      const side = i % 2 ? 1 : -1, yy = y - th * (0.45 + i * 0.22), l = s * (0.35 + rng() * 0.25);
      g += `<path d="M${x} ${yy} l${side * l} ${-l * 0.7}" stroke="${trunk}" stroke-width="1.6" stroke-linecap="round" fill="none"/>`;
      if (tier === 1) g += `<circle cx="${x + side * l}" cy="${yy - l * 0.7}" r="${2 + rng() * 1.2}" fill="${CANOPY[1]}"/>`;
    }
  } else {
    const blobs = tier === 2 ? 2 : 4;
    for (let i = 0; i < blobs; i++) {
      const ox = (rng() - 0.5) * s * 0.9, oy = (rng() - 0.5) * s * 0.5, r = s * (tier === 2 ? 0.42 : 0.5) * (0.8 + rng() * 0.35);
      g += `<circle cx="${(x + ox).toFixed(1)}" cy="${(y - th - s * 0.15 + oy).toFixed(1)}" r="${r.toFixed(1)}" fill="${CANOPY[tier === 2 ? 0 : (i % 3)]}"/>`;
    }
    if (tier === 3) g += `<circle cx="${x - s * 0.15}" cy="${y - th - s * 0.45}" r="${s * 0.16}" fill="#D5EDB5" opacity=".55"/>`;
  }
  return g + '</g>';
}

/**
 * zones : [{ name, mastery (0-1), count (tentatives), exercises }]
 * Retourne un fragment SVG (chaîne). Chaque zone porte data-chapter pour l'interactivité (délégation d'événements).
 */
export function forestSVG(zones, { width = 360 } = {}) {
  const cols = 2, rowH = 150, top = 20;
  const rows = Math.ceil(zones.length / cols);
  const H = Math.max(260, top + rows * rowH + 60);
  const centers = zones.map((z, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const snake = row % 2 ? 1 - col : col; // serpentin : le sentier relie les zones dans l'ordre
    return { x: snake ? 262 : 98, y: top + 70 + row * rowH + (snake ? 28 : 0), i };
  });
  let svg = `<svg class="forest" viewBox="0 0 ${width} ${H}" role="group" aria-label="Carte de progression" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMin meet">`;
  svg += `<defs>
    <linearGradient id="fbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0C1913"/><stop offset="1" stop-color="#0A130E"/></linearGradient>
    <radialGradient id="fog" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#9AA79B" stop-opacity=".5"/><stop offset="1" stop-color="#9AA79B" stop-opacity="0"/></radialGradient>
    <radialGradient id="glowz" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#E6D28A" stop-opacity=".35"/><stop offset="1" stop-color="#E6D28A" stop-opacity="0"/></radialGradient>
  </defs><rect width="${width}" height="${H}" fill="url(#fbg)" rx="18"/>`;
  // sentier
  if (centers.length > 1) {
    let d = `M${centers[0].x} ${centers[0].y + 40}`;
    for (let i = 1; i < centers.length; i++) {
      const a = centers[i - 1], b = centers[i];
      d += ` C${a.x} ${(a.y + b.y) / 2 + 30} ${b.x} ${(a.y + b.y) / 2 - 10} ${b.x} ${b.y + 40}`;
    }
    svg += `<path d="${d}" fill="none" stroke="#C9A24B" stroke-opacity=".35" stroke-width="2" stroke-dasharray="2 7" stroke-linecap="round"/>`;
  }
  zones.forEach((z, i) => {
    const c = centers[i];
    const rng = mulberry32(hashStr(z.name));
    const m = z.count ? z.mastery : 0;
    const tier = !z.count ? 0 : m < 0.2 ? 0 : m < 0.45 ? 1 : m < 0.75 ? 2 : 3;
    const ground = ramp(GROUND, !z.count ? 0 : 0.12 + m * 0.88);
    const rx = 74, ry = 54;
    const glyph = GLYPHS[hashStr(z.name) % GLYPHS.length];
    const pct = z.count ? Math.round(m * 100) + ' %' : 'à explorer';
    const label = escapeHTML(z.name.length > 20 ? z.name.slice(0, 19) + '…' : z.name);
    const aria = escapeHTML(`${z.name} — ${z.count ? 'maîtrise ' + Math.round(m * 100) + ' %' : 'pas encore travaillé'}`);
    svg += `<g class="zone tier${tier}" data-chapter="${escapeHTML(z.name)}" tabindex="0" role="button" aria-label="${aria}">`;
    if (tier === 3) svg += `<ellipse cx="${c.x}" cy="${c.y}" rx="${rx + 18}" ry="${ry + 16}" fill="url(#glowz)"/>`;
    svg += `<path d="${blobPath(c.x, c.y, rx, ry, rng)}" fill="${ground}" stroke="${tier === 0 ? '#3A423C' : '#5E7A5A'}" stroke-opacity=".7" stroke-width="1.5"/>`;
    // mousse / herbe
    for (let k = 0; k < 6 + tier * 3; k++) {
      const px = c.x + (rng() - 0.5) * rx * 1.5, py = c.y + (rng() - 0.3) * ry * 1.1;
      svg += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${3 + rng() * 5}" ry="${1.5 + rng() * 2.2}" fill="${tier === 0 ? '#2A332E' : '#5E9A5B'}" opacity="${tier === 0 ? 0.6 : 0.25 + tier * 0.12}"/>`;
    }
    // ruine de pierre au fond de la clairière
    const sx = c.x - 6, sy = c.y - ry * 0.55;
    svg += `<g class="ruin"><rect x="${sx - 17}" y="${sy - 6}" width="8" height="24" rx="2" fill="#7C7F77"/><rect x="${sx + 9}" y="${sy - 6}" width="8" height="24" rx="2" fill="#6D7069"/>` +
      `<rect x="${sx - 20}" y="${sy - 13}" width="40" height="9" rx="2.5" fill="#8C8F86"/><text x="${sx}" y="${sy - 5.5}" font-size="9" text-anchor="middle" fill="#3B3F39" font-family="serif">${glyph}</text>` +
      `<path d="M${sx - 17} ${sy + 4} q4 -3 8 0" stroke="#6FA86A" stroke-width="2.2" fill="none" opacity="${tier ? 0.9 : 0.25}"/></g>`;
    // arbres
    const nTrees = tier === 0 ? 2 : 2 + Math.round(m * 5);
    const trees = [];
    for (let k = 0; k < nTrees; k++) trees.push({ x: c.x + (rng() - 0.5) * rx * 1.35, y: c.y + 4 + rng() * ry * 0.62, s: 13 + rng() * 9 });
    trees.sort((a, b) => a.y - b.y).forEach((t) => { svg += treeSvg(+t.x.toFixed(1), +t.y.toFixed(1), t.s, tier, rng); });
    if (tier === 0 || !z.count) svg += `<ellipse cx="${c.x}" cy="${c.y + 6}" rx="${rx + 6}" ry="${ry - 4}" fill="url(#fog)" opacity="${z.count ? 0.9 : 1}"/>`;
    if (tier === 3) for (let k = 0; k < 5; k++) svg += `<circle class="firefly" style="animation-delay:${(k * 0.7).toFixed(1)}s" cx="${(c.x + (rng() - 0.5) * rx * 1.5).toFixed(1)}" cy="${(c.y - 10 + (rng() - 0.5) * ry * 1.2).toFixed(1)}" r="2" fill="#F0DC8C"/>`;
    // plaque (nom + maîtrise)
    const ly = c.y + ry + 2;
    svg += `<g class="plate"><rect x="${c.x - 66}" y="${ly - 2}" width="132" height="30" rx="9" fill="#14231A" stroke="#C9A24B" stroke-opacity=".45"/>` +
      `<text x="${c.x}" y="${ly + 11}" text-anchor="middle" font-size="10.5" fill="#EDE5CE" font-family="serif" font-weight="600">${label}</text>` +
      `<text x="${c.x}" y="${ly + 23}" text-anchor="middle" font-size="9" fill="${tier === 3 ? '#B5DA95' : '#A8B3A4'}">${pct}</text></g>`;
    svg += '</g>';
  });
  return svg + '</svg>';
}

/* ----------------------------- Arbre de motivation ----------------------------- */

function limb(rng, x, y, len, ang, depth, max, out, golden) {
  const x2 = x + Math.sin(ang) * len, y2 = y - Math.cos(ang) * len;
  const w = Math.max(1.2, (max - depth + 1) * 1.7);
  out.push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="#6B4B32" stroke-width="${w.toFixed(1)}" stroke-linecap="round"/>`);
  if (depth >= max) {
    for (let k = 0; k < 2; k++) {
      const col = golden && rng() < 0.28 ? '#E2C77A' : CANOPY[Math.floor(rng() * 3)];
      out.push(`<circle cx="${(x2 + (rng() - 0.5) * 9).toFixed(1)}" cy="${(y2 + (rng() - 0.5) * 9).toFixed(1)}" r="${(4.5 + rng() * 4).toFixed(1)}" fill="${col}" opacity=".92"/>`);
    }
    return;
  }
  const kids = depth >= 2 && rng() < 0.35 ? 3 : 2;
  for (let k = 0; k < kids; k++) {
    const spread = kids === 2 ? (k ? 1 : -1) * (0.35 + rng() * 0.25) : (k - 1) * (0.5 + rng() * 0.2);
    limb(rng, x2, y2, len * (0.7 + rng() * 0.06), ang + spread, depth + 1, max, out, golden);
  }
}

/** stage : 0 graine … 6 arbre ancien. */
export function treeSVG(stage, { label = '' } = {}) {
  const rng = mulberry32(2024);
  let s = `<svg class="tree-svg" viewBox="0 0 200 190" role="img" aria-label="${escapeHTML(label || 'Arbre de motivation')}" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="tglow" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#E6D28A" stop-opacity="${stage >= 6 ? 0.28 : stage >= 4 ? 0.12 : 0}"/><stop offset="1" stop-color="#E6D28A" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="100" cy="80" rx="96" ry="84" fill="url(#tglow)"/>
    <ellipse cx="100" cy="172" rx="70" ry="13" fill="#8C8F86"/><ellipse cx="100" cy="169" rx="64" ry="10" fill="#A9AB9F"/>
    <path d="M52 168q10-9 22-3 8-8 20-2 12-7 24-1 10-7 28 3" fill="none" stroke="#5E9A5B" stroke-width="5" stroke-linecap="round"/>`;
  if (stage === 0) {
    s += `<path d="M82 168q18-20 36 0z" fill="#5A3F2A"/><ellipse cx="100" cy="160" rx="4.5" ry="3" fill="#C9A24B"/>`;
  } else if (stage === 1) {
    s += `<path d="M100 168 V140" stroke="#7FB06A" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M100 146 C84 148 74 138 72 126 C88 124 98 132 100 146Z" fill="#6FA86A"/><path d="M100 142 C116 144 128 134 130 120 C114 118 102 128 100 142Z" fill="#9CC98A"/>`;
  } else {
    const max = Math.min(5, stage);
    const out = [];
    limb(rng, 100, 168, 22 + stage * 5, 0, 0, max, out, stage >= 6);
    s += out.join('');
    if (stage >= 6) for (let i = 0; i < 6; i++) s += `<circle class="firefly" style="animation-delay:${i * 0.6}s" cx="${40 + rng() * 120}" cy="${20 + rng() * 120}" r="1.8" fill="#F0DC8C"/>`;
  }
  return s + '</svg>';
}
