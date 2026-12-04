// Logique PURE d'un exercice en cours : chronomètre, temps conseillé, questions, bloc « résultats acquis ».
// Aucun accès DOM / IndexedDB : testé sous Node (tests/run-model.test.js).
// L'état (`run`) est un simple objet JSON : il est persisté dans IndexedDB, donc un exercice en cours survit à la fermeture de l'appli.
//
// phase : 'work'  → l'énoncé et les questions sont affichés, le chrono tourne (ou est en pause)
//         'rate'  → écran de fin : énoncé masqué, note de 1 à 5 demandée (temps écoulé OU bouton « Terminer »)
//         'recap' → note enregistrée, petit bilan

export const EXTEND_SECONDS = 300;

export function newRun({ exercise, mode = 'extra', now = Date.now() }) {
  const limit = exercise.advisedMinutes ? exercise.advisedMinutes * 60 : null;
  return {
    exerciseId: exercise.id,
    mode,
    phase: 'work',
    startedAt: now,
    elapsedBase: 0, // secondes accumulées hors période de marche en cours
    running: true,
    tickAt: now, // début de la période de marche en cours
    savedAt: now, // dernier battement de cœur persisté
    limitSeconds: limit, // temps conseillé (modifié par « prolonger »), null = pas de limite
    advisedSeconds: limit,
    extended: 0, // nombre de prolongations
    timeUp: false, // l'écran de fin a été déclenché par le temps conseillé
    qIndex: 0,
    done: [], // indices des questions terminées (ordre de réalisation)
    manual: [], // résultats ajoutés à la main : [{ id, text }]
    score: null,
    seconds: null,
  };
}

export function elapsed(run, now = Date.now()) {
  return run.elapsedBase + (run.running ? Math.max(0, (now - run.tickAt) / 1000) : 0);
}

export function pause(run, now = Date.now()) {
  if (!run.running) return run;
  return { ...run, elapsedBase: elapsed(run, now), running: false, tickAt: now, savedAt: now };
}

export function resume(run, now = Date.now()) {
  if (run.running || run.phase !== 'work') return run;
  return { ...run, running: true, tickAt: now, savedAt: now };
}

/** Le temps conseillé est-il écoulé (et l'écran de fin pas encore déclenché) ? */
export function isTimeUp(run, now = Date.now()) {
  return run.phase === 'work' && run.limitSeconds != null && elapsed(run, now) >= run.limitSeconds;
}

/**
 * Déclenche l'écran de fin à cause du temps conseillé : le chrono est figé à la limite exacte
 * (si l'appli était fermée, le temps passé « dans le noir » n'est pas compté).
 */
export function triggerTimeUp(run, now = Date.now()) {
  const secs = Math.min(elapsed(run, now), run.limitSeconds ?? Infinity);
  return { ...run, phase: 'rate', timeUp: true, running: false, elapsedBase: secs, tickAt: now, savedAt: now };
}

/** Fin volontaire (bouton « Terminer »). */
export function finish(run, now = Date.now()) {
  const p = pause(run, now);
  return { ...p, phase: 'rate', timeUp: false };
}

/** « Prolonger » : on reprend le travail avec 5 min de plus avant le prochain écran de fin. */
export function extend(run, now = Date.now(), seconds = EXTEND_SECONDS) {
  const base = Math.max(run.limitSeconds ?? 0, run.elapsedBase);
  return { ...run, phase: 'work', timeUp: false, extended: run.extended + 1, limitSeconds: base + seconds, running: true, tickAt: now, savedAt: now };
}

/** « Continuer sans limite » : le temps conseillé n'est plus une borne. */
export function continueUnlimited(run, now = Date.now()) {
  return { ...run, phase: 'work', timeUp: false, extended: run.extended + 1, limitSeconds: null, running: true, tickAt: now, savedAt: now };
}

/** Retour au travail depuis l'écran de notation lorsque le temps n'est pas écoulé (ou sans limite). */
export function backToWork(run, now = Date.now()) {
  if (run.phase !== 'rate') return run;
  if (run.limitSeconds != null && run.elapsedBase >= run.limitSeconds) return extend(run, now);
  return { ...run, phase: 'work', timeUp: false, running: true, tickAt: now, savedAt: now };
}

export function setQuestion(run, index, count) {
  return { ...run, qIndex: Math.max(0, Math.min(count - 1, index)) };
}

export function completeQuestion(run, index, count) {
  const done = run.done.includes(index) ? run.done : [...run.done, index];
  const next = [...Array(count).keys()].find((i) => i > index && !done.includes(i));
  return { ...run, done, qIndex: next ?? Math.min(count - 1, index) };
}

export function reopenQuestion(run, index) {
  return { ...run, done: run.done.filter((i) => i !== index), qIndex: index };
}

export const allDone = (run, count) => count > 0 && run.done.length >= count;
export const progress = (run, count) => (count ? run.done.length / count : 0);

export function addManualResult(run, text, id = `m_${run.manual.length + 1}_${Math.floor(run.elapsedBase)}`) {
  const t = String(text || '').trim();
  if (!t) return run;
  return { ...run, manual: [...run.manual, { id, text: t }] };
}

export function removeManualResult(run, id) {
  return { ...run, manual: run.manual.filter((m) => m.id !== id) };
}

/**
 * Bloc permanent « Résultats déjà démontrés » :
 *  1. les résultats fournis par l'énoncé (« On admet que… »), toujours visibles ;
 *  2. le résultat de chaque question TERMINÉE (dans l'ordre des questions) — jamais celui d'une question non terminée ;
 *  3. les résultats ajoutés à la main.
 * Aucun corrigé : seul l'énoncé du résultat établi (donné par le TD) est affiché.
 */
export function acquiredResults(exercise, run) {
  const out = [];
  (exercise.given || []).forEach((text, i) => out.push({ key: `g${i}`, kind: 'given', label: 'Admis', text }));
  [...run.done].sort((a, b) => a - b).forEach((qi) => {
    const q = exercise.questions[qi];
    if (q && q.result) out.push({ key: `q${qi}`, kind: 'question', label: `Question ${q.label || qi + 1}`, text: q.result, qIndex: qi });
  });
  run.manual.forEach((m) => out.push({ key: m.id, kind: 'manual', label: 'Ajouté', text: m.text, manualId: m.id }));
  return out;
}

/** Au-delà de cet écart depuis le dernier battement, on considère l'exercice abandonné (chrono mis en pause à ce dernier battement). */
export const MAX_AWAY_SECONDS = 2 * 3600;

/**
 * Réouverture de l'appli avec un chrono qui tournait.
 * Un téléphone verrouillé ou l'appli tuée par Android pendant que l'on travaille sur papier ne doit PAS arrêter le chrono :
 * il continue (comportement d'un vrai chronomètre). Si l'absence dépasse 2 h, le temps est arrêté au dernier battement
 * persisté (pas de temps « fantôme » sur un exercice oublié).
 */
export function restoreAfterReload(run, now = Date.now()) {
  if (!run) return null;
  if (!run.running) return run;
  const last = Math.max(run.tickAt, run.savedAt || run.tickAt);
  if ((now - last) / 1000 <= MAX_AWAY_SECONDS) return run;
  return { ...run, elapsedBase: run.elapsedBase + (last - run.tickAt) / 1000, running: false, tickAt: now, savedAt: now };
}

/** Battement de cœur : mémorise l'instant (sans changer le chrono). */
export const heartbeat = (run, now = Date.now()) => ({ ...run, savedAt: now });
