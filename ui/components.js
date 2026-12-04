// Composants partagés entre les écrans.
import { h, icon, btn, openSheet, clear } from './dom.js';
import { math } from '../js/math.js';
import { state, lastAttemptOf, chapterNames } from '../js/state.js';
import { fmtDay } from '../js/util.js';
import { masteryLevel } from '../js/exercise-engine.js';

export const chip = (text, cls = '') => h('span', { class: `chip ${cls}` }, text);

export function scoreBadge(score, { big = false } = {}) {
  return h('span', { class: `score-badge s${score} ${big ? 'big' : ''}`, 'aria-label': `Note ${score} sur 5` }, icon('star', big ? 18 : 13), String(score));
}

export function levelBadge(stat) {
  const l = masteryLevel(stat.mastery, stat.count);
  return h('span', { class: `level level-${l.id}` }, l.label);
}

export function ring(pct, { size = 84, label = '', sub = '' } = {}) {
  const r = (size - 10) / 2, c = 2 * Math.PI * r;
  const wrap = h('div', { class: 'ring', style: { width: `${size}px`, height: `${size}px` } });
  wrap.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(237,229,206,.12)" stroke-width="7"/><circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, Math.max(0, pct)))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
  wrap.append(h('div', { class: 'ring-label' }, h('b', null, label), sub ? h('small', null, sub) : null));
  return wrap;
}

export function sectionTitle(text, right) {
  return h('div', { class: 'section-title' }, h('h2', null, text), right || null);
}

export function emptyState({ title, text, actions = [], art }) {
  return h('div', { class: 'empty card' }, art || null, h('h2', null, title), text ? h('p', null, text) : null, actions.length ? h('div', { class: 'empty-actions' }, actions) : null);
}

export function trendIcon(trend) {
  if (trend === 'up') return h('span', { class: 'trend up', title: 'En progression' }, icon('up', 14), 'Progresse');
  if (trend === 'down') return h('span', { class: 'trend down', title: 'En baisse' }, icon('down', 14), 'Recule');
  if (trend === 'flat') return h('span', { class: 'trend flat', title: 'Stable' }, icon('flat', 14), 'Stable');
  return h('span', { class: 'trend none' }, '—');
}

/** Résumé d'un exercice sous forme de ligne (bibliothèque, listes, sélecteurs). */
export function exerciseRow(ex, { actions = [], showChapter = true, onClick, extra } = {}) {
  const last = lastAttemptOf(ex.id);
  const nq = ex.questions.length;
  const row = h('div', { class: `ex-row ${onClick ? 'clickable' : ''}`, onClick, role: onClick ? 'button' : null, tabindex: onClick ? '0' : null },
    h('div', { class: 'ex-num', 'aria-hidden': 'true' }, ex.number || '·'),
    h('div', { class: 'ex-main' },
      h('div', { class: 'ex-title' }, ex.title ? ex.title : `Exercice ${ex.number || ''}`.trim()),
      h('div', { class: 'ex-meta' },
        showChapter ? chip(ex.chapter, 'chip-chapter') : null,
        h('span', { class: 'meta' }, `${nq} question${nq > 1 ? 's' : ''}`),
        ex.advisedMinutes ? h('span', { class: 'meta' }, icon('clock', 13), `${ex.advisedMinutes} min`) : null,
        last ? h('span', { class: 'meta' }, scoreBadge(last.score), fmtDay(last.day)) : h('span', { class: 'meta new' }, 'Jamais fait'),
        (ex.warnings || []).some((w) => !w.resolved) ? h('span', { class: 'meta warn' }, icon('warn', 13), 'À vérifier') : null,
        extra || null,
      ),
    ),
    actions.length ? h('div', { class: 'ex-actions' }, actions) : null,
  );
  if (onClick) row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } });
  return row;
}

/** Sélecteur d'exercice (recherche + regroupement par chapitre). */
export function openExercisePicker({ title = 'Choisir un exercice', exercises = state.exercises, onPick, emptyText = 'Aucun exercice.', chapter = null }) {
  const input = h('input', { type: 'search', class: 'input', placeholder: 'Rechercher (chapitre, numéro, texte)…', 'aria-label': 'Rechercher' });
  const list = h('div', { class: 'picker-list' });
  let sheet;
  const draw = () => {
    clear(list);
    const q = input.value.trim().toLowerCase();
    const filtered = exercises.filter((e) => (!chapter || e.chapter === chapter) && (!q || `${e.chapter} ${e.number} ${e.title} ${e.instruction} ${e.source?.docName}`.toLowerCase().includes(q)));
    if (!filtered.length) { list.append(h('p', { class: 'muted center' }, emptyText)); return; }
    const byChapter = new Map();
    for (const e of filtered) { if (!byChapter.has(e.chapter)) byChapter.set(e.chapter, []); byChapter.get(e.chapter).push(e); }
    for (const [c, exs] of [...byChapter].sort((a, b) => a[0].localeCompare(b[0], 'fr'))) {
      list.append(h('h3', { class: 'group-title' }, c));
      for (const e of exs) list.append(exerciseRow(e, { showChapter: false, onClick: () => { sheet.close(); onPick(e); } }));
    }
  };
  input.addEventListener('input', draw);
  draw();
  sheet = openSheet({ title, full: true, body: h('div', null, input, list) });
  return sheet;
}

export function chapterSelect(value, { id, withNew = false } = {}) {
  const sel = h('select', { class: 'input', id }, ...chapterNames().map((c) => h('option', { value: c, selected: c === value || null }, c)));
  return sel;
}

export { btn, math };
