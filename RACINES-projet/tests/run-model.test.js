import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/run-model.js';

const ex = { id: 'e1', advisedMinutes: 10, given: ['$f$ est continue'], questions: [
  { label: '1', text: 'a', result: '$A$' }, { label: '2', text: 'b', result: '' }, { label: '3', text: 'c', result: '$C$' } ] };
const T0 = 1_000_000;

test('chrono : marche, pause, reprise', () => {
  let r = R.newRun({ exercise: ex, now: T0 });
  assert.equal(Math.round(R.elapsed(r, T0 + 30_000)), 30);
  r = R.pause(r, T0 + 30_000);
  assert.equal(Math.round(R.elapsed(r, T0 + 90_000)), 30); // figé en pause
  r = R.resume(r, T0 + 90_000);
  assert.equal(Math.round(R.elapsed(r, T0 + 100_000)), 40);
});

test('temps conseillé écoulé : écran de fin, chrono figé à la limite, énoncé masqué (phase rate)', () => {
  let r = R.newRun({ exercise: ex, now: T0 });
  assert.equal(R.isTimeUp(r, T0 + 599_000), false);
  assert.equal(R.isTimeUp(r, T0 + 600_000), true);
  r = R.triggerTimeUp(r, T0 + 900_000); // l'appli dormait : on ne compte que 10 min
  assert.equal(r.phase, 'rate'); assert.equal(r.timeUp, true); assert.equal(r.running, false);
  assert.equal(R.elapsed(r, T0 + 5_000_000), 600);
  assert.equal(R.isTimeUp(r, T0 + 5_000_000), false); // déjà déclenché
});

test('prolonger : +5 min puis nouvel écran de fin ; sans limite : plus jamais', () => {
  let r = R.triggerTimeUp(R.newRun({ exercise: ex, now: T0 }), T0 + 600_000);
  r = R.extend(r, T0 + 600_000);
  assert.equal(r.phase, 'work'); assert.equal(r.limitSeconds, 900); assert.equal(r.running, true);
  assert.equal(R.isTimeUp(r, T0 + 600_000 + 299_000), false);
  assert.equal(R.isTimeUp(r, T0 + 600_000 + 300_000), true);
  r = R.triggerTimeUp(r, T0 + 900_000);
  r = R.continueUnlimited(r, T0 + 900_000);
  assert.equal(r.limitSeconds, null);
  assert.equal(R.isTimeUp(r, T0 + 99_999_999), false);
});

test('exercice sans temps conseillé : jamais de fin automatique', () => {
  const r = R.newRun({ exercise: { ...ex, advisedMinutes: null }, now: T0 });
  assert.equal(r.limitSeconds, null);
  assert.equal(R.isTimeUp(r, T0 + 99_999_999), false);
});

test('fin volontaire puis retour au travail', () => {
  let r = R.finish(R.newRun({ exercise: ex, now: T0 }), T0 + 60_000);
  assert.equal(r.phase, 'rate'); assert.equal(Math.round(R.elapsed(r, T0 + 999_999)), 60);
  r = R.backToWork(r, T0 + 120_000);
  assert.equal(r.phase, 'work'); assert.equal(r.running, true);
  assert.equal(Math.round(R.elapsed(r, T0 + 130_000)), 70);
});

test('bloc « résultats acquis » : s’enrichit, ne dévoile jamais une question non terminée', () => {
  let r = R.newRun({ exercise: ex, now: T0 });
  let res = R.acquiredResults(ex, r);
  assert.deepEqual(res.map((x) => x.text), ['$f$ est continue']); // l'admis est visible d'emblée
  r = R.completeQuestion(r, 0, 3);
  assert.equal(r.qIndex, 1);
  res = R.acquiredResults(ex, r);
  assert.deepEqual(res.map((x) => x.text), ['$f$ est continue', '$A$']);
  r = R.completeQuestion(r, 1, 3); // pas de résultat associé à la question 2
  assert.equal(R.acquiredResults(ex, r).length, 2);
  r = R.completeQuestion(r, 2, 3);
  assert.deepEqual(R.acquiredResults(ex, r).map((x) => x.text), ['$f$ est continue', '$A$', '$C$']);
  assert.equal(R.allDone(r, 3), true);
  r = R.reopenQuestion(r, 0);
  assert.equal(R.acquiredResults(ex, r).some((x) => x.text === '$A$'), false);
  assert.equal(r.qIndex, 0);
});

test('résultat ajouté à la main', () => {
  let r = R.newRun({ exercise: ex, now: T0 });
  r = R.addManualResult(r, '  $x^2\\ge0$  ');
  r = R.addManualResult(r, '   ');
  assert.equal(r.manual.length, 1);
  assert.equal(R.acquiredResults(ex, r).at(-1).text, '$x^2\\ge0$');
  r = R.removeManualResult(r, r.manual[0].id);
  assert.equal(r.manual.length, 0);
});

test('réouverture : le chrono continue après une courte interruption (écran verrouillé), pause après 2 h d’absence', () => {
  let r = R.heartbeat(R.newRun({ exercise: ex, now: T0 }), T0 + 20_000);
  const short = R.restoreAfterReload(r, T0 + 5 * 60_000); // 5 min plus tard
  assert.equal(short.running, true);
  assert.equal(Math.round(R.elapsed(short, T0 + 5 * 60_000)), 300);
  const long = R.restoreAfterReload(r, T0 + 3_600_000 * 5); // 5 h plus tard
  assert.equal(long.running, false);
  assert.equal(Math.round(R.elapsed(long, T0 + 3_600_000 * 9)), 20);
});

test('navigation entre questions bornée', () => {
  let r = R.newRun({ exercise: ex, now: T0 });
  assert.equal(R.setQuestion(r, 9, 3).qIndex, 2);
  assert.equal(R.setQuestion(r, -4, 3).qIndex, 0);
});
