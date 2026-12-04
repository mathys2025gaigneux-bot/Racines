// État applicatif en mémoire, relu depuis IndexedDB. Les vues lisent `state`, les actions écrivent via db puis `reload()`.

import { db, loadSettings, saveSetting, openDB } from './database.js';
import { localDay, uid } from './util.js';
import { selectExercises, reworkStatus, chapterStatsMap } from './exercise-engine.js';
import { streakInfo, treeGrowth } from './statistics.js';
import { restoreAfterReload } from './run-model.js';
import { demoDocuments, demoExercises } from './demo-data.js';

export const state = {
  exercises: [],
  documents: [],
  attempts: [],
  chapters: [],
  knowhow: [],
  sessions: {},
  settings: {},
  run: null, // exercice en cours (persisté dans settings.activeRun)
  queue: null, // file d'exercices (série) en cours
};

export const today = () => localDay();

export async function reload() {
  await openDB();
  const [exercises, documents, attempts, chapters, knowhow, sessions, settings] = await Promise.all([
    db.getAll('exercises'), db.getAll('documents'), db.getAll('attempts'), db.getAll('chapters'), db.getAll('knowhow'), db.getAll('sessions'), loadSettings(),
  ]);
  state.exercises = exercises.sort((a, b) => (a.docId || '').localeCompare(b.docId || '') || String(a.number).localeCompare(String(b.number), 'fr', { numeric: true }));
  state.documents = documents.sort((a, b) => b.createdAt - a.createdAt);
  state.attempts = attempts.sort((a, b) => a.ts - b.ts);
  state.chapters = chapters;
  state.knowhow = knowhow.sort((a, b) => b.createdAt - a.createdAt);
  state.sessions = Object.fromEntries(sessions.map((s) => [s.day, s]));
  state.settings = settings;
  state.run = settings.activeRun || null;
  state.queue = settings.activeQueue || null;
}

/** Au démarrage : un chrono qui tournait à la fermeture est mis en pause (aucun temps fantôme). */
export async function restoreRunOnBoot() {
  if (!state.run) return;
  const r = restoreAfterReload(state.run);
  if (r !== state.run) { state.run = r; await saveSetting('activeRun', r); }
}

export const getExercise = (id) => state.exercises.find((e) => e.id === id);

/** Chapitres connus (explicites + ceux des exercices), triés par nom. */
export function chapterNames() {
  const set = new Set(state.chapters.map((c) => c.name));
  for (const e of state.exercises) if (e.chapter) set.add(e.chapter);
  return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
}

export const exercisesOfChapter = (c) => state.exercises.filter((e) => e.chapter === c);
export const chapterStats = () => chapterStatsMap(state.attempts, chapterNames(), today());
export const lastAttemptOf = (id) => [...state.attempts].reverse().find((a) => a.exerciseId === id);
export const attemptsOf = (id) => state.attempts.filter((a) => a.exerciseId === id);
export const reworkList = () => state.exercises.map((e) => ({ e, ...reworkStatus(e, state.attempts) })).filter((x) => x.inRework);
export const streak = () => streakInfo(state.attempts, state.sessions, state.settings.goal, today());
export const tree = () => treeGrowth(state.attempts, state.sessions, state.settings.goal, today());

/* ---------- Exercices ---------- */

export async function saveExercises(list) {
  const known = new Set(chapterNames());
  const ops = list.map((e) => ({ store: 'exercises', put: e }));
  for (const e of list) if (e.chapter && !known.has(e.chapter)) { known.add(e.chapter); ops.push({ store: 'chapters', put: { name: e.chapter, createdAt: Date.now() } }); }
  await db.batch(ops);
  await reload();
}

export async function deleteExercise(id) {
  await db.delete('exercises', id);
  await reload();
}

/* ---------- Session du jour ---------- */

/**
 * Retourne la session du jour. Créée une seule fois (les 3 exercices ne changent plus si l'on ferme/rouvre l'appli).
 * `force` : retire de nouveau (réservé au cas où aucune progression n'a eu lieu).
 */
export async function ensureDailySession({ force = false, rng } = {}) {
  const day = today();
  const goal = state.settings.goal;
  let s = state.sessions[day];
  if (s && !force) {
    // Une session « dégradée » (bibliothèque trop pauvre au moment du tirage) est retirée une seule fois quand la bibliothèque s'est
    // enrichie, mais uniquement si rien n'a encore été commencé aujourd'hui. Une session normale ne change JAMAIS.
    const started = state.attempts.some((a) => a.day === day) || state.run;
    if (s.warnings?.length && !started && state.exercises.length) {
      const r2 = selectExercises({ exercises: state.exercises, attempts: state.attempts, count: goal, today: day, rng });
      if (r2.warnings.length < s.warnings.length || r2.ids.length > s.ids.length) {
        s = { day, goal, ids: r2.ids, warnings: r2.warnings, createdAt: Date.now() };
        await db.put('sessions', s);
        await reload();
      }
    }
    return state.sessions[day] || s;
  }
  if (!state.exercises.length) return null;
  const r = selectExercises({ exercises: state.exercises, attempts: state.attempts, count: goal, today: day, rng });
  s = { day, goal, ids: r.ids, warnings: r.warnings, createdAt: Date.now() };
  await db.put('sessions', s);
  await reload();
  return s;
}

/** Ajuste la session du jour quand l'objectif change (le passé n'est jamais modifié). */
export async function setGoal(goal) {
  goal = Math.max(1, Math.min(20, Math.round(goal)));
  await saveSetting('goal', goal);
  state.settings.goal = goal;
  const s = state.sessions[today()];
  if (s) {
    const upd = { ...s, goal };
    if (goal > s.ids.length) {
      const more = selectExercises({ exercises: state.exercises, attempts: state.attempts, count: goal - s.ids.length, today: today(), exclude: s.ids, minChapters: 1 });
      upd.ids = [...s.ids, ...more.ids];
    }
    await db.put('sessions', upd);
  }
  await reload();
}

export const dailyAttemptIds = () => new Set(state.attempts.filter((a) => a.day === today() && a.mode === 'daily').map((a) => a.exerciseId));

/* ---------- Tentatives ---------- */

export async function recordAttempt({ exercise, score, seconds, mode }) {
  const a = { id: uid('at'), exerciseId: exercise.id, chapter: exercise.chapter, ts: Date.now(), day: today(), score, seconds: Math.round(seconds), mode, advisedSeconds: exercise.advisedMinutes ? exercise.advisedMinutes * 60 : null };
  await db.put('attempts', a);
  await reload();
  return a;
}

/* ---------- Chapitres ---------- */

export async function addChapter(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Nom de chapitre vide.');
  if (chapterNames().includes(name)) throw new Error('Ce chapitre existe déjà.');
  await db.put('chapters', { name, createdAt: Date.now() });
  await reload();
}

/** Renomme (ou fusionne dans un chapitre existant) : exercices, tentatives passées et savoir-faire suivent. L'historique est conservé. */
export async function renameChapter(oldName, newName) {
  newName = String(newName || '').trim();
  if (!newName) throw new Error('Nom de chapitre vide.');
  if (newName === oldName) return;
  const ops = [];
  for (const e of state.exercises) if (e.chapter === oldName) ops.push({ store: 'exercises', put: { ...e, chapter: newName } });
  for (const a of state.attempts) if (a.chapter === oldName) ops.push({ store: 'attempts', put: { ...a, chapter: newName } });
  for (const k of state.knowhow) if (k.chapter === oldName) ops.push({ store: 'knowhow', put: { ...k, chapter: newName } });
  ops.push({ store: 'chapters', delete: oldName });
  if (!chapterNames().includes(newName)) ops.push({ store: 'chapters', put: { name: newName, createdAt: Date.now() } });
  await db.batch(ops);
  await reload();
}

/** Supprime un chapitre vide (sans exercice). L'historique n'est jamais touché. */
export async function deleteChapterIfEmpty(name) {
  if (exercisesOfChapter(name).length) throw new Error('Ce chapitre contient encore des exercices.');
  await db.delete('chapters', name);
  await reload();
}

/* ---------- À retravailler ---------- */

export async function setRework(exercise, add) {
  const cur = reworkStatus(exercise, state.attempts).inRework;
  if (cur === add) return;
  const upd = { ...exercise, reworkEvents: [...(exercise.reworkEvents || []), { ts: Date.now(), type: add ? 'add' : 'remove' }] };
  await db.put('exercises', upd);
  await reload();
}

/* ---------- Exercice en cours / file d'exercices ---------- */

export async function persistRun(run) {
  state.run = run;
  await saveSetting('activeRun', run);
}
export async function clearRun() {
  state.run = null;
  await saveSetting('activeRun', null);
}
export async function persistQueue(queue) {
  state.queue = queue;
  await saveSetting('activeQueue', queue);
}

/* ---------- Démo ---------- */

export const demoExerciseIds = () => state.exercises.filter((e) => e.demo).map((e) => e.id);

export async function loadDemo() {
  const ops = [
    ...demoDocuments().map((d) => ({ store: 'documents', put: d })),
    ...demoExercises().map((e) => ({ store: 'exercises', put: e })),
  ];
  const known = new Set(chapterNames());
  for (const e of demoExercises()) if (!known.has(e.chapter)) { known.add(e.chapter); ops.push({ store: 'chapters', put: { name: e.chapter, createdAt: Date.now() } }); }
  ops.push({ store: 'settings', put: { key: 'demoLoaded', value: true } });
  await db.batch(ops);
  await reload();
}

/** Retire les exercices de démonstration ET leurs tentatives (la démo ne doit pas fausser les vraies statistiques). */
export async function removeDemo() {
  const ids = new Set(demoExerciseIds());
  const ops = [];
  for (const e of state.exercises) if (ids.has(e.id)) ops.push({ store: 'exercises', delete: e.id });
  for (const d of state.documents) if (d.demo) ops.push({ store: 'documents', delete: d.id });
  for (const a of state.attempts) if (ids.has(a.exerciseId)) ops.push({ store: 'attempts', delete: a.id });
  for (const s of Object.values(state.sessions)) if (s.ids.some((i) => ids.has(i))) ops.push({ store: 'sessions', delete: s.day });
  for (const k of state.knowhow) if (ids.has(k.exerciseId)) ops.push({ store: 'knowhow', put: { ...k, exerciseId: null } });
  if (state.run && ids.has(state.run.exerciseId)) ops.push({ store: 'settings', put: { key: 'activeRun', value: null } });
  ops.push({ store: 'settings', put: { key: 'demoLoaded', value: false } });
  await db.batch(ops);
  await reload();
}

export { saveSetting };
