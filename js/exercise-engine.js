// Moteur de RACINES : maîtrise des chapitres, sélection intelligente, section « À retravailler ».
// Module PUR (aucun accès DOM / IndexedDB) : testé sous Node.

import { mean, stdev, clamp, dayDiff, weightedIndex, shuffle } from './util.js';

export const SCORE_LABELS = {
  1: 'Je n’ai pratiquement rien réussi',
  2: 'J’ai réussi une petite partie, avec beaucoup de difficultés',
  3: 'J’ai réussi une bonne partie, mais avec des difficultés',
  4: 'J’ai globalement réussi l’exercice',
  5: 'J’ai parfaitement maîtrisé l’exercice',
};

export const MASTERY_LEVELS = [
  { id: 'none', min: -1, label: 'Non commencé' },
  { id: 'weak', min: 0, label: 'À consolider' },
  { id: 'growing', min: 0.4, label: 'En progression' },
  { id: 'mastered', min: 0.75, label: 'Maîtrisé' },
];

export function masteryLevel(m, count) {
  if (!count) return MASTERY_LEVELS[0];
  let lvl = MASTERY_LEVELS[1];
  for (const l of MASTERY_LEVELS) if (l.id !== 'none' && m >= l.min) lvl = l;
  return lvl;
}

/* ------------------------------------------------------------------ */
/* Maîtrise d'un chapitre                                              */
/* ------------------------------------------------------------------ */

const byTs = (a, b) => a.ts - b.ts;

/**
 * Statistiques et indicateur de maîtrise d'un ensemble de tentatives (déjà filtrées sur le chapitre).
 * maîtrise = base × confiance × régularité × fraîcheur   (valeur dans [0,1])
 *  - base       : note moyenne pondérée par la récence (les dernières notes pèsent plus), ramenée à [0,1]
 *  - confiance  : il faut du volume (≥5 exercices) ET des réussites (≥4/5) sur au moins 3 jours distincts
 *  - régularité : pénalise les résultats en dents de scie
 *  - fraîcheur  : décroît doucement avec le temps depuis la dernière révision
 */
export function masteryOf(attempts, today) {
  const xs = [...attempts].sort(byTs);
  const n = xs.length;
  if (!n) {
    return { count: 0, avg: null, wavg: null, mastery: 0, lastDay: null, daysSince: null, trend: null, delta: 0, successDays: 0 };
  }
  const scores = xs.map((a) => a.score);
  const avg = mean(scores);
  let wsum = 0, wtot = 0;
  xs.forEach((a, i) => {
    const w = Math.pow(0.85, n - 1 - i);
    wsum += w * a.score;
    wtot += w;
  });
  const wavg = wsum / wtot;
  const base = (wavg - 1) / 4;
  const successDays = new Set(xs.filter((a) => a.score >= 4).map((a) => a.day)).size;
  const confidence = 0.35 * Math.min(1, n / 5) + 0.65 * Math.min(1, successDays / 3);
  const consistency = 1 - 0.15 * stdev(scores);
  const lastDay = xs[n - 1].day;
  const daysSince = Math.max(0, dayDiff(lastDay, today));
  const freshness = 0.65 + 0.35 * Math.exp(-daysSince / 30);
  const mastery = clamp(base * confidence * consistency * freshness, 0, 1);

  // Tendance : 3 dernières notes vs 3 précédentes (ou toutes les précédentes s'il y en a moins)
  let trend = null, delta = 0;
  if (n >= 2) {
    const last = scores.slice(-3);
    const prev = scores.slice(Math.max(0, n - 6), n - last.length);
    if (prev.length) {
      delta = mean(last) - mean(prev);
      trend = delta > 0.3 ? 'up' : delta < -0.3 ? 'down' : 'flat';
    }
  }
  return { count: n, avg, wavg, mastery, lastDay, daysSince, trend, delta, successDays };
}

export function chapterStatsMap(attempts, chapters, today) {
  const map = {};
  for (const c of chapters) map[c] = [];
  for (const a of attempts) (map[a.chapter] ||= []).push(a);
  const out = {};
  for (const c of Object.keys(map)) out[c] = masteryOf(map[c], today);
  return out;
}

/* ------------------------------------------------------------------ */
/* Section « À retravailler »                                          */
/* ------------------------------------------------------------------ */

/** Deux réussites (≥4) séparées d'au moins 2 jours parmi la liste de jours fournie. */
function hasSpacedSuccess(days) {
  for (let i = 0; i < days.length; i++)
    for (let j = i + 1; j < days.length; j++) if (Math.abs(dayDiff(days[i], days[j])) >= 2) return true;
  return false;
}

/**
 * Statut « à retravailler » d'un exercice, calculé à partir de son historique.
 * - note 1 ou 2 → entre dans la liste
 * - note 3 obtenue au moins deux fois → entre dans la liste
 * - ajout manuel (exercise.reworkEvents: [{ts,type:'add'|'remove'}]) → entre dans la liste
 * - sortie automatique après ≥2 réussites (4 ou 5) espacées d'au moins 2 jours
 */
export function reworkStatus(exercise, attempts) {
  const events = [];
  for (const a of attempts) if (a.exerciseId === exercise.id) events.push({ ts: a.ts, kind: 'attempt', a });
  for (const e of exercise.reworkEvents || []) events.push({ ts: e.ts, kind: e.type });
  events.sort((x, y) => x.ts - y.ts);
  let inR = false, reason = null, n3 = 0, succ = [];
  for (const ev of events) {
    if (ev.kind === 'add') { inR = true; reason = 'manual'; succ = []; }
    else if (ev.kind === 'remove') { inR = false; reason = null; succ = []; n3 = 0; }
    else {
      const s = ev.a.score;
      if (s <= 2) { inR = true; reason = 'low'; succ = []; }
      else if (s === 3) { n3++; succ = []; if (n3 >= 2) { inR = true; reason = 'repeated3'; } }
      else {
        succ.push(ev.a.day);
        if (inR && hasSpacedSuccess(succ)) { inR = false; reason = null; n3 = 0; succ = []; }
      }
    }
  }
  return { inRework: inR, reason };
}

export const REWORK_REASONS = {
  manual: 'Ajouté par vous',
  low: 'Note de 1 ou 2',
  repeated3: 'Noté 3 plusieurs fois',
};

/* ------------------------------------------------------------------ */
/* Sélection intelligente                                              */
/* ------------------------------------------------------------------ */

function lastAttemptMap(attempts) {
  const m = new Map();
  for (const a of attempts) {
    const cur = m.get(a.exerciseId);
    if (!cur || a.ts > cur.ts) m.set(a.exerciseId, a);
  }
  return m;
}

/** Poids d'un chapitre : lacunes + oubli + exercices jamais faits, avec un plancher (jamais abandonné). */
export function chapterWeight(stat, unseenShare) {
  const weakness = stat.count ? (5 - stat.wavg) / 4 : 0.5;
  const staleness = stat.count ? Math.min(1, stat.daysSince / 21) : 1;
  return 0.25 + 1.0 * weakness + 0.6 * staleness + 0.5 * unseenShare;
}

/** Poids d'un exercice dans son chapitre. */
export function exerciseWeight(ex, last, today, recentDays = 2) {
  if (!last) return 3.0; // jamais réalisé : priorité
  const since = Math.max(0, dayDiff(last.day, today));
  let w = 0.4 + ((5 - last.score) / 4) * 1.2 + Math.min(1, since / 30) * 0.8;
  if (since < recentDays) w *= 0.15; // évite de reproposer ce qu'on vient de faire
  return w;
}

/**
 * Choisit `count` exercices distincts.
 * Règle absolue : si count ≥ 2, au moins 2 chapitres différents (sinon avertissement, jamais de contournement).
 * Retourne { ids, warnings: [{code, message}] }.
 */
export function selectExercises({ exercises, attempts, count = 3, today, rng = Math.random, exclude = [], minChapters = null }) {
  const warnings = [];
  const excl = new Set(exclude);
  const pool = exercises.filter((e) => !excl.has(e.id));
  const need = minChapters ?? (count >= 2 ? 2 : 1);
  if (!pool.length) {
    return { ids: [], warnings: [{ code: 'empty', message: 'Aucun exercice disponible. Importez un TD ou chargez la démo.' }] };
  }
  const chapters = [...new Set(pool.map((e) => e.chapter))];
  const stats = chapterStatsMap(attempts, chapters, today);
  const last = lastAttemptMap(attempts);
  const byChapter = {};
  for (const e of pool) (byChapter[e.chapter] ||= []).push(e);
  const chapW = {};
  for (const c of chapters) {
    const unseen = byChapter[c].filter((e) => !last.has(e.id)).length / byChapter[c].length;
    chapW[c] = chapterWeight(stats[c], unseen);
  }
  const target = Math.min(count, pool.length);
  if (pool.length < count) {
    warnings.push({ code: 'not-enough', message: `Seulement ${pool.length} exercice(s) disponible(s) pour un objectif de ${count}.` });
  }
  const picked = [];
  const pickedChapters = new Set();
  const remaining = { ...byChapter };
  const remainingCopy = (c) => remaining[c].filter((e) => !picked.includes(e));

  for (let i = 0; i < target; i++) {
    let cands = chapters.filter((c) => remainingCopy(c).length);
    // dernière pioche : si tous les choisis sont du même chapitre, on impose un autre chapitre
    if (i === target - 1 && target >= need && need > 1 && pickedChapters.size < need) {
      const other = cands.filter((c) => !pickedChapters.has(c));
      if (other.length) cands = other;
    }
    if (!cands.length) break;
    const weights = cands.map((c) => chapW[c] * (pickedChapters.has(c) ? 0.5 : 1));
    const c = cands[weightedIndex(weights, rng)];
    const exs = remainingCopy(c);
    const ew = exs.map((e) => exerciseWeight(e, last.get(e.id), today));
    const e = exs[weightedIndex(ew, rng)];
    picked.push(e);
    pickedChapters.add(c);
  }
  if (target >= 2 && need > 1 && pickedChapters.size < need) {
    warnings.push({
      code: 'one-chapter',
      message: 'La bibliothèque ne contient pas assez de chapitres différents : la règle « 2 chapitres minimum » ne peut pas être respectée. Importez des exercices d’un autre chapitre.',
    });
  }
  // Ordre d'affichage : mélangé pour ne pas révéler la priorité
  return { ids: shuffle(picked, rng).map((e) => e.id), warnings };
}

/** Série aléatoire dans un chapitre (pondérée par exerciseWeight). */
export function randomSeries({ exercises, attempts, chapter, count = 5, today, rng = Math.random }) {
  const pool = exercises.filter((e) => e.chapter === chapter);
  const last = lastAttemptMap(attempts);
  const picked = [];
  while (picked.length < Math.min(count, pool.length)) {
    const rest = pool.filter((e) => !picked.includes(e));
    const w = rest.map((e) => exerciseWeight(e, last.get(e.id), today, 1));
    picked.push(rest[weightedIndex(w, rng)]);
  }
  return picked.map((e) => e.id);
}

/** Prochain exercice recommandé hors objectif quotidien (une pioche, sans règle de 2 chapitres). */
export function recommendNext({ exercises, attempts, today, rng = Math.random, exclude = [] }) {
  const r = selectExercises({ exercises, attempts, count: 1, today, rng, exclude });
  return r.ids[0] || null;
}
