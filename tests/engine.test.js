import { test } from 'node:test';
import assert from 'node:assert/strict';
import { masteryOf, selectExercises, reworkStatus, randomSeries, chapterStatsMap, masteryLevel } from '../js/exercise-engine.js';
import { streakInfo, treeGrowth, dailySeries, weeklySeries, calendarGrid, goalForDay } from '../js/statistics.js';
import { mulberry32, addDays } from '../js/util.js';

const TODAY = '2026-12-03';
let n = 0;
const att = (exerciseId, chapter, score, daysAgo, extra = {}) => {
  const day = addDays(TODAY, -daysAgo);
  return { id: 'a' + n++, exerciseId, chapter, score, day, ts: Date.parse(day + 'T12:00:00Z'), seconds: 600, mode: 'daily', ...extra };
};
const mkEx = (chapter, k) => ({ id: `${chapter}-${k}`, chapter, reworkEvents: [] });

test('maîtrise : une seule bonne note ne suffit pas', () => {
  const m = masteryOf([att('e1', 'A', 5, 0)], TODAY);
  assert.ok(m.mastery < 0.4, `maîtrise=${m.mastery}`);
  assert.equal(masteryLevel(m.mastery, m.count).id, 'weak');
});

test('maîtrise : plusieurs réussites espacées → maîtrisé ; ancienneté la fait baisser', () => {
  const xs = [att('e1', 'A', 4, 20), att('e2', 'A', 5, 14), att('e3', 'A', 5, 9), att('e4', 'A', 4, 4), att('e5', 'A', 5, 1)];
  const m = masteryOf(xs, TODAY);
  assert.ok(m.mastery >= 0.75, `maîtrise=${m.mastery}`);
  const old = masteryOf(xs.map((a) => ({ ...a, day: addDays(a.day, -90), ts: a.ts - 90 * 864e5 })), TODAY);
  assert.ok(old.mastery < m.mastery - 0.1);
});

test('maîtrise : bonnes notes en un seul jour → pas maîtrisé', () => {
  const xs = [1, 2, 3, 4, 5].map((i) => att('e' + i, 'A', 5, 0, { ts: Date.parse(TODAY + 'T0' + i + ':00:00Z') }));
  assert.ok(masteryOf(xs, TODAY).mastery < 0.75);
});

test('tendance : progression et régression', () => {
  const up = masteryOf([2, 2, 2, 4, 5, 5].map((s, i) => att('e' + i, 'A', s, 10 - i)), TODAY);
  assert.equal(up.trend, 'up');
  const down = masteryOf([5, 5, 4, 2, 2, 1].map((s, i) => att('e' + i, 'A', s, 10 - i)), TODAY);
  assert.equal(down.trend, 'down');
});

test('sélection : 3 exercices distincts, au moins 2 chapitres (1000 tirages)', () => {
  const exercises = [];
  for (const c of ['A', 'B', 'C']) for (let k = 0; k < 4; k++) exercises.push(mkEx(c, k));
  // chapitre A très faible → il écrase les poids : la règle doit tenir quand même
  const attempts = [att('A-0', 'A', 1, 5), att('A-1', 'A', 1, 4), att('B-0', 'B', 5, 1), att('C-0', 'C', 5, 1)];
  for (let seed = 1; seed <= 1000; seed++) {
    const r = selectExercises({ exercises, attempts, count: 3, today: TODAY, rng: mulberry32(seed) });
    assert.equal(r.ids.length, 3);
    assert.equal(new Set(r.ids).size, 3, 'doublon');
    const chaps = new Set(r.ids.map((id) => id.split('-')[0]));
    assert.ok(chaps.size >= 2, `seed ${seed}: un seul chapitre`);
    assert.equal(r.warnings.length, 0);
  }
});

test('sélection : un seul chapitre → avertissement, règle jamais contournée silencieusement', () => {
  const exercises = [0, 1, 2, 3].map((k) => mkEx('A', k));
  const r = selectExercises({ exercises, attempts: [], count: 3, today: TODAY, rng: mulberry32(7) });
  assert.ok(r.warnings.some((w) => w.code === 'one-chapter'));
});

test('sélection : moins d’exercices que l’objectif → avertissement', () => {
  const r = selectExercises({ exercises: [mkEx('A', 0), mkEx('B', 0)], attempts: [], count: 3, today: TODAY, rng: mulberry32(1) });
  assert.equal(r.ids.length, 2);
  assert.ok(r.warnings.some((w) => w.code === 'not-enough'));
});

test('sélection : chapitres faibles favorisés, chapitres maîtrisés jamais abandonnés', () => {
  const exercises = [];
  for (const c of ['faible', 'moyen', 'fort']) for (let k = 0; k < 6; k++) exercises.push(mkEx(c, k));
  const attempts = [];
  // faible ≈ 2/5, moyen ≈ 3/5, fort ≈ 4,5/5 ; tous révisés récemment (la fraîcheur ne joue pas)
  ['faible-0', 'faible-1', 'faible-2'].forEach((id, i) => attempts.push(att(id, 'faible', 2, 3 + i)));
  ['moyen-0', 'moyen-1', 'moyen-2'].forEach((id, i) => attempts.push(att(id, 'moyen', 3, 3 + i)));
  ['fort-0', 'fort-1', 'fort-2', 'fort-3'].forEach((id, i) => attempts.push(att(id, 'fort', i % 2 ? 4 : 5, 3 + i)));
  const counts = { faible: 0, moyen: 0, fort: 0 };
  const rng = mulberry32(42);
  for (let i = 0; i < 3000; i++) {
    for (const id of selectExercises({ exercises, attempts, count: 3, today: TODAY, rng }).ids) counts[id.split('-')[0]]++;
  }
  assert.ok(counts.faible > counts.moyen && counts.moyen > counts.fort, JSON.stringify(counts));
  assert.ok(counts.fort > 300, 'le chapitre maîtrisé ne doit pas être abandonné : ' + JSON.stringify(counts));
});

test('sélection : chapitre oublié et exercices jamais faits favorisés', () => {
  const exercises = [];
  for (const c of ['recent', 'oublie']) for (let k = 0; k < 4; k++) exercises.push(mkEx(c, k));
  const attempts = [att('recent-0', 'recent', 4, 1), att('oublie-0', 'oublie', 4, 40)];
  let oublie = 0, unseen = 0, total = 0;
  const rng = mulberry32(5);
  for (let i = 0; i < 2000; i++) {
    for (const id of selectExercises({ exercises, attempts, count: 3, today: TODAY, rng }).ids) {
      total++;
      if (id.startsWith('oublie')) oublie++;
      if (!id.endsWith('-0')) unseen++;
    }
  }
  assert.ok(oublie > total * 0.55, 'chapitre oublié ' + oublie / total);
  assert.ok(unseen > total * 0.8, 'exercices jamais faits ' + unseen / total);
});

test('sélection : exclusion respectée et séries aléatoires sans doublon', () => {
  const exercises = [0, 1, 2, 3, 4].map((k) => mkEx('A', k));
  const r = selectExercises({ exercises, attempts: [], count: 1, today: TODAY, exclude: ['A-0', 'A-1', 'A-2', 'A-3'] });
  assert.deepEqual(r.ids, ['A-4']);
  const s = randomSeries({ exercises, attempts: [], chapter: 'A', count: 5, today: TODAY });
  assert.equal(new Set(s).size, 5);
});

test('à retravailler : notes 1-2, 3 répété, ajout manuel, sortie après réussites espacées', () => {
  const ex = { id: 'x', chapter: 'A', reworkEvents: [] };
  assert.equal(reworkStatus(ex, []).inRework, false);
  assert.equal(reworkStatus(ex, [att('x', 'A', 2, 3)]).inRework, true);
  assert.equal(reworkStatus(ex, [att('x', 'A', 3, 3)]).inRework, false);
  assert.equal(reworkStatus(ex, [att('x', 'A', 3, 5), att('x', 'A', 3, 2)]).inRework, true);
  // 1 puis une réussite : encore dedans ; 2 réussites le même jour : encore dedans ; espacées : sortie
  assert.equal(reworkStatus(ex, [att('x', 'A', 1, 9), att('x', 'A', 4, 6)]).inRework, true);
  assert.equal(reworkStatus(ex, [att('x', 'A', 1, 9), att('x', 'A', 4, 1), att('x', 'A', 5, 1, { ts: Date.parse(addDays(TODAY, -1) + 'T18:00:00Z') })]).inRework, true);
  assert.equal(reworkStatus(ex, [att('x', 'A', 1, 9), att('x', 'A', 4, 6), att('x', 'A', 5, 1)]).inRework, false);
  // ajout manuel
  const man = { id: 'x', chapter: 'A', reworkEvents: [{ ts: 1, type: 'add' }] };
  assert.equal(reworkStatus(man, []).inRework, true);
  assert.equal(reworkStatus(man, []).reason, 'manual');
  const removed = { ...man, reworkEvents: [{ ts: 1, type: 'add' }, { ts: 2, type: 'remove' }] };
  assert.equal(reworkStatus(removed, []).inRework, false);
});

test('série quotidienne : objectif atteint, aujourd’hui n’interrompt pas, historique conservé si l’objectif change', () => {
  const attempts = [];
  for (const d of [1, 2, 3]) for (let i = 0; i < 3; i++) attempts.push(att('e' + i, 'A', 4, d));
  attempts.push(att('e9', 'A', 4, 0)); // aujourd'hui : 1/3, pas fini
  assert.equal(streakInfo(attempts, {}, 3, TODAY).current, 3);
  // objectif relevé à 5 aujourd'hui : les jours passés gardent leur objectif enregistré (3)
  const sessions = {};
  for (const d of [1, 2, 3]) sessions[addDays(TODAY, -d)] = { goal: 3 };
  assert.equal(streakInfo(attempts, sessions, 5, TODAY).current, 3);
  assert.equal(goalForDay(addDays(TODAY, -2), sessions, 5), 3);
  // sans sessions enregistrées, relever l'objectif réécrirait le passé : c'est précisément ce que l'on évite en les stockant
  assert.equal(streakInfo(attempts, {}, 5, TODAY).current, 0);
});

test('séries temporelles et calendrier', () => {
  const attempts = [att('a', 'A', 2, 0), att('b', 'A', 4, 0), att('c', 'B', 5, 8)];
  const d = dailySeries(attempts, TODAY, 30);
  assert.equal(d.length, 30);
  assert.equal(d[29].avg, 3);
  assert.equal(d[29].count, 2);
  const w = weeklySeries(attempts, TODAY, 12);
  assert.equal(w.length, 12);
  assert.equal(w.reduce((s, x) => s + x.count, 0), 3);
  const cal = calendarGrid(attempts, {}, 3, TODAY, 16);
  assert.equal(cal.length, 16);
  assert.equal(cal[0].length, 7);
  const flat = cal.flat();
  assert.equal(flat.find((c) => c.day === TODAY).count, 2);
});

test('arbre : croissance liée aux exercices réalisés et aux objectifs', () => {
  const none = treeGrowth([], {}, 3, TODAY);
  assert.equal(none.stage, 0);
  const attempts = [];
  for (let d = 0; d < 6; d++) for (let i = 0; i < 3; i++) attempts.push(att('e' + i, 'A', 4, d));
  const t = treeGrowth(attempts, {}, 3, TODAY);
  assert.equal(t.points, 18 + 3 * 6);
  assert.ok(t.stage >= 3);
});

test('statistiques par chapitre', () => {
  const m = chapterStatsMap([att('a', 'A', 5, 1)], ['A', 'B'], TODAY);
  assert.equal(m.B.count, 0);
  assert.equal(m.A.count, 1);
});
