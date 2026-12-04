// Actions partagées entre écrans : lancer une session, une série, un exercice supplémentaire.
import { h, btn, openSheet, toast } from './dom.js';
import { state, getExercise, chapterNames, chapterStats, exercisesOfChapter, reworkList, today, ensureDailySession } from '../js/state.js';
import { randomSeries, recommendNext, selectExercises } from '../js/exercise-engine.js';
import { startRun } from './runner.js';
import { go } from './nav.js';
import { chip, ring } from './components.js';

const ex = (id) => getExercise(id);

/** Lance un exercice de la session du jour ; enchaîne ensuite avec ceux qui restent à faire. */
export async function startDaily(id) {
  const s = state.sessions[today()] || (await ensureDailySession());
  if (!s) return;
  const doneToday = new Set(state.attempts.filter((a) => a.day === today()).map((a) => a.exerciseId));
  const rest = s.ids.filter((i) => i !== id && !doneToday.has(i) && ex(i));
  await startRun(ex(id), { mode: 'daily', queue: { ids: [id, ...rest], idx: 0, mode: 'daily' } });
}

export async function startSeries(chapter, count = 5) {
  const ids = randomSeries({ exercises: state.exercises, attempts: state.attempts, chapter, count, today: today() });
  if (!ids.length) { toast('Aucun exercice dans ce chapitre.'); return; }
  await startRun(ex(ids[0]), { mode: 'series', queue: { ids, idx: 0, mode: 'series' } });
}

export async function startRework() {
  const ids = reworkList().map((x) => x.e.id);
  if (!ids.length) { toast('Rien à retravailler pour le moment.'); return; }
  await startRun(ex(ids[0]), { mode: 'rework', queue: { ids, idx: 0, mode: 'rework' } });
}

export async function startOne(exercise, mode = 'extra') {
  await startRun(exercise, { mode, queue: null });
}

/** « Continuer sans limite » : une longue série pondérée sur tous les chapitres (règle des 2 chapitres incluse). */
export async function startEndless() {
  if (!state.exercises.length) return;
  const r = selectExercises({ exercises: state.exercises, attempts: state.attempts, count: Math.min(30, state.exercises.length), today: today() });
  if (!r.ids.length) return;
  await startRun(ex(r.ids[0]), { mode: 'extra', queue: { ids: r.ids, idx: 0, mode: 'extra' } });
}

export async function startRecommended() {
  const id = recommendNext({ exercises: state.exercises, attempts: state.attempts, today: today() });
  if (id) await startOne(ex(id));
}

/** Choix d'un chapitre : série aléatoire ou ouverture de la page du chapitre. */
export function openChapterPicker() {
  const stats = chapterStats();
  const names = chapterNames().filter((c) => exercisesOfChapter(c).length);
  if (!names.length) { toast('Aucun chapitre avec des exercices.'); return; }
  const list = h('div', { class: 'picker-list' });
  let sheet;
  for (const c of names) {
    const st = stats[c];
    const n = exercisesOfChapter(c).length;
    list.append(h('div', { class: 'chap-pick' },
      ring(st.mastery, { size: 46, label: st.count ? `${Math.round(st.mastery * 100)}` : '–' }),
      h('div', { class: 'chap-pick-main' }, h('b', null, c), h('small', { class: 'muted' }, `${n} exercice${n > 1 ? 's' : ''}${st.count ? ` · moyenne ${st.avg.toFixed(1)}/5` : ' · jamais travaillé'}`)),
      h('div', { class: 'chap-pick-actions' },
        btn('Série', { cls: 'btn-primary btn-sm', icon: 'shuffle', 'aria-label': `Série aléatoire de ${c}`, dataset: { chapter: c }, onClick: () => { sheet.close(); startSeries(c); } }),
        btn('Ouvrir', { cls: 'btn-ghost btn-sm', onClick: () => { sheet.close(); go(`#/chapter/${encodeURIComponent(c)}`); } }))));
  }
  sheet = openSheet({ title: 'Choisir un chapitre', full: true, body: list });
}
