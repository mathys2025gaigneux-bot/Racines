// Statistiques de RACINES (module pur, testé sous Node).

import { mean, addDays, dayDiff, weekStart, weekdayIndex } from './util.js';
import { masteryOf } from './exercise-engine.js';

/** Objectif d'un jour donné : celui enregistré avec la session du jour (l'historique n'est jamais réécrit). */
export function goalForDay(day, sessions, currentGoal) {
  return sessions?.[day]?.goal ?? currentGoal;
}

export function groupByDay(attempts) {
  const m = new Map();
  for (const a of attempts) {
    if (!m.has(a.day)) m.set(a.day, []);
    m.get(a.day).push(a);
  }
  return m;
}

/** Série en cours = jours consécutifs où l'objectif quotidien a été atteint (aujourd'hui n'interrompt pas la série tant qu'il n'est pas fini). */
export function streakInfo(attempts, sessions, currentGoal, today) {
  const g = groupByDay(attempts);
  const reached = (day) => (g.get(day)?.length || 0) >= Math.max(1, goalForDay(day, sessions, currentGoal));
  let cur = 0;
  let d = reached(today) ? today : addDays(today, -1);
  while (reached(d)) { cur++; d = addDays(d, -1); }
  const days = [...g.keys()].filter(reached).sort();
  let longest = 0, run = 0, prev = null;
  for (const day of days) {
    run = prev && dayDiff(prev, day) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = day;
  }
  return { current: cur, longest, todayDone: reached(today), goalDays: days.length };
}

export function overall(attempts, today) {
  const g = groupByDay(attempts);
  return {
    todayCount: g.get(today)?.length || 0,
    total: attempts.length,
    avg: attempts.length ? mean(attempts.map((a) => a.score)) : null,
    avgSeconds: attempts.length ? mean(attempts.map((a) => a.seconds || 0)) : null,
  };
}

export function dailySeries(attempts, today, n = 30) {
  const g = groupByDay(attempts);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    const xs = g.get(day) || [];
    out.push({ day, count: xs.length, avg: xs.length ? mean(xs.map((a) => a.score)) : null });
  }
  return out;
}

export function weeklySeries(attempts, today, n = 12, chapter = null) {
  const start0 = addDays(weekStart(today), -7 * (n - 1));
  const buckets = Array.from({ length: n }, (_, i) => ({ start: addDays(start0, 7 * i), scores: [] }));
  for (const a of attempts) {
    if (chapter && a.chapter !== chapter) continue;
    const idx = Math.floor(dayDiff(start0, a.day) / 7);
    if (idx >= 0 && idx < n) buckets[idx].scores.push(a.score);
  }
  return buckets.map((b) => ({ start: b.start, count: b.scores.length, avg: b.scores.length ? mean(b.scores) : null }));
}

/** Une ligne par chapitre : volume, moyenne, maîtrise, tendance, mini-courbe hebdomadaire. */
export function perChapter(attempts, chapters, today, weeks = 8) {
  return chapters.map((c) => {
    const xs = attempts.filter((a) => a.chapter === c);
    const m = masteryOf(xs, today);
    return { chapter: c, ...m, weekly: weeklySeries(xs, today, weeks) };
  });
}

/** Grille calendrier : `weeks` colonnes (lundi→dimanche), dernière colonne = semaine en cours. */
export function calendarGrid(attempts, sessions, currentGoal, today, weeks = 16) {
  const g = groupByDay(attempts);
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const cols = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d);
      const xs = g.get(day) || [];
      const goal = Math.max(1, goalForDay(day, sessions, currentGoal));
      col.push({
        day,
        future: dayDiff(today, day) > 0,
        count: xs.length,
        avg: xs.length ? mean(xs.map((a) => a.score)) : null,
        level: xs.length === 0 ? 0 : xs.length >= goal ? (xs.length > goal ? 3 : 2) : 1,
      });
    }
    cols.push(col);
  }
  return cols;
}

/* ---------- Arbre de motivation ---------- */

export const TREE_STAGES = [
  { min: 0, name: 'Graine' },
  { min: 3, name: 'Pousse' },
  { min: 10, name: 'Jeune plant' },
  { min: 25, name: 'Arbrisseau' },
  { min: 50, name: 'Arbre' },
  { min: 90, name: 'Grand arbre' },
  { min: 150, name: 'Arbre ancien' },
];

/** Croissance : 1 point par exercice terminé + 3 points bonus par objectif quotidien atteint. */
export function treeGrowth(attempts, sessions, currentGoal, today) {
  const info = streakInfo(attempts, sessions, currentGoal, today);
  const points = attempts.length + 3 * info.goalDays;
  let stage = 0;
  TREE_STAGES.forEach((s, i) => { if (points >= s.min) stage = i; });
  const next = TREE_STAGES[stage + 1] || null;
  const cur = TREE_STAGES[stage];
  const pct = next ? (points - cur.min) / (next.min - cur.min) : 1;
  return { points, stage, name: cur.name, next, pct };
}

/** Régression / progression sur la durée : compare la moyenne des 14 derniers jours à celle des 14 précédents. */
export function chapterMomentum(attempts, chapter, today) {
  const xs = attempts.filter((a) => a.chapter === chapter);
  const recent = xs.filter((a) => dayDiff(a.day, today) < 14);
  const before = xs.filter((a) => dayDiff(a.day, today) >= 14 && dayDiff(a.day, today) < 28);
  if (!recent.length || !before.length) return null;
  return mean(recent.map((a) => a.score)) - mean(before.map((a) => a.score));
}

export { weekdayIndex };
