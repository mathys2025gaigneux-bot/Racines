// Écran d'exercice : chrono, questions une par une, bloc permanent « Résultats déjà démontrés », fin de temps, notation, bilan.
import { h, icon, btn, openSheet, confirmDialog, toast, clear, debounce } from './dom.js';
import { math, renderMath } from '../js/math.js';
import * as RM from '../js/run-model.js';
import { state, getExercise, persistRun, clearRun, persistQueue, recordAttempt, setRework, reload, dailyAttemptIds, today } from '../js/state.js';
import { db } from '../js/database.js';
import { SCORE_LABELS, masteryOf, reworkStatus, masteryLevel } from '../js/exercise-engine.js';
import { fmtDuration } from '../js/util.js';
import { openKnowhowEditor } from './knowhow.js';
import { refresh } from './nav.js';
import { chip, scoreBadge, ring, trendIcon } from './components.js';

let root = null; // élément plein écran
let tickT = null, hbT = null;
let saveChain = Promise.resolve();
let shownKeys = new Set(); // résultats déjà affichés (pour animer les nouveaux)
let ui = { consigneOpen: true, resultsOpen: true };
let navPushed = false;
let ignorePop = false;
let timerEls = null;

/* ------------------------------------------------------------------ */
/* Démarrage / reprise / fermeture                                     */
/* ------------------------------------------------------------------ */

/** Lance un exercice. `queue` : { ids, idx, mode } pour enchaîner (série, session du jour, à retravailler). */
export async function startRun(exercise, { mode = 'extra', queue = null } = {}) {
  if (state.run && state.run.exerciseId !== exercise.id) {
    const cur = getExercise(state.run.exerciseId);
    const ok = await confirmDialog({
      title: 'Un exercice est déjà en cours',
      message: cur ? `« ${cur.chapter} — exercice ${cur.number} » n’est pas terminé. Le remplacer par le nouveau ? (Son temps ne sera pas enregistré.)` : 'Remplacer l’exercice en cours ?',
      confirmLabel: 'Remplacer', cancelLabel: 'Reprendre l’ancien',
    });
    if (!ok) { openRunUI(); return; }
  } else if (state.run && state.run.exerciseId === exercise.id) {
    openRunUI();
    return;
  }
  shownKeys = new Set();
  ui = { consigneOpen: true, resultsOpen: true };
  await persistQueue(queue);
  await persistRun(RM.newRun({ exercise, mode }));
  openRunUI();
}

export function hasActiveRun() { return !!state.run && !!getExercise(state.run.exerciseId); }

export function openRunUI() {
  if (root) return;
  const run = state.run;
  if (!run) return;
  if (!getExercise(run.exerciseId)) { clearRun().then(() => refresh()); return; }
  shownKeys = new Set(RM.acquiredResults(getExercise(run.exerciseId), run).map((k) => k.key)); // pas d'animation pour l'existant
  root = h('div', { class: 'run', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Exercice en cours' });
  document.getElementById('run-root').append(root);
  document.body.classList.add('in-run');
  try { history.pushState({ racinesRun: true }, ''); navPushed = true; } catch { navPushed = false; }
  tickT = setInterval(tick, 250);
  hbT = setInterval(() => { if (state.run?.running) save(RM.heartbeat(state.run)); }, 5000);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  render();
  tick();
}

function closeUI() {
  if (!root) return;
  clearInterval(tickT); clearInterval(hbT);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', onPageHide);
  root.remove(); root = null; timerEls = null;
  document.body.classList.remove('in-run');
  if (navPushed) { navPushed = false; ignorePop = true; try { history.back(); } catch { /* */ } }
  refresh();
}

/** Bouton « retour » d'Android : réduit l'exercice (le chrono continue, comme un vrai chronomètre). */
export function onPopState() {
  if (ignorePop) { ignorePop = false; return true; }
  if (root) { navPushed = false; minimize(); return true; }
  return false;
}

function onVisibility() {
  if (document.visibilityState === 'hidden') { if (state.run) save(RM.heartbeat(state.run)); }
  else tick();
}
const onPageHide = () => { if (state.run) save(RM.heartbeat(state.run)); };

function save(run) {
  state.run = run;
  saveChain = saveChain.then(() => persistRun(run)).catch(() => {});
  return saveChain;
}
function update(fn) {
  save(fn(state.run));
  render();
}

function minimize() {
  // quitter l'écran sans interrompre le chrono (sauf pause explicite)
  if (state.run) save(RM.heartbeat(state.run));
  closeUI();
}

async function abandon() {
  const ok = await confirmDialog({ title: 'Abandonner cet exercice ?', message: 'Le temps et les résultats de cet essai ne seront pas enregistrés.', confirmLabel: 'Abandonner', danger: true });
  if (!ok) return;
  await persistQueue(null);
  await clearRun();
  closeUI();
}

/* ------------------------------------------------------------------ */
/* Chrono                                                              */
/* ------------------------------------------------------------------ */

function tick() {
  const r = state.run;
  if (!r || !root) return;
  const now = Date.now();
  if (RM.isTimeUp(r, now)) { update((x) => RM.triggerTimeUp(x, now)); return; }
  if (timerEls) paintTimer(r, now);
}

function paintTimer(r, now = Date.now()) {
  const el = RM.elapsed(r, now);
  timerEls.text.textContent = fmtDuration(el);
  if (r.limitSeconds != null) {
    const pct = Math.min(1, el / r.limitSeconds);
    timerEls.bar.style.width = `${(pct * 100).toFixed(1)}%`;
    timerEls.wrap.classList.toggle('late', pct >= 0.85);
    const left = Math.max(0, r.limitSeconds - el);
    timerEls.sub.textContent = `reste ${fmtDuration(left)}`;
  }
}

/* ------------------------------------------------------------------ */
/* Rendu                                                               */
/* ------------------------------------------------------------------ */

function render() {
  if (!root) return;
  const r = state.run;
  const ex = r && getExercise(r.exerciseId);
  if (!ex) { closeUI(); return; }
  const keepScroll = root.querySelector('.run-scroll')?.scrollTop || 0;
  const phase = r.phase;
  clear(root);
  timerEls = null;
  if (phase === 'work') root.append(...viewWork(r, ex));
  else if (phase === 'rate') root.append(...viewRate(r, ex));
  else root.append(...viewRecap(r, ex));
  const sc = root.querySelector('.run-scroll');
  if (sc && phase === 'work') sc.scrollTop = keepScroll;
  if (timerEls) paintTimer(r);
}

function header(r, ex, { right } = {}) {
  return h('header', { class: 'run-head' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitter l’exercice', id: 'run-quit', onClick: () => onQuit() }, icon('back')),
    h('div', { class: 'run-title' },
      h('div', { class: 'run-chapter' }, ex.chapter),
      h('div', { class: 'run-sub' }, `Exercice ${ex.number || ''}`.trim(), ex.title ? ` · ${ex.title}` : '')),
    right || null);
}

function onQuit() {
  const r = state.run;
  if (r.phase === 'recap') { finishRecap(); return; }
  if (r.phase === 'rate') { minimize(); return; }
  const s = openSheet({
    title: 'Quitter l’exercice',
    body: h('p', { class: 'confirm-msg' }, 'Le chrono continue tant que vous ne le mettez pas en pause. Vous pourrez reprendre depuis l’accueil.'),
    actions: [
      btn('Abandonner', { cls: 'btn-danger-ghost', onClick: () => { s.close(); abandon(); } }),
      btn('Pause et quitter', { cls: 'btn-ghost', id: 'run-pause-quit', onClick: () => { s.close(); save(RM.pause(state.run)); closeUI(); } }),
      btn('Quitter (chrono actif)', { cls: 'btn-primary', onClick: () => { s.close(); minimize(); } }),
    ],
  });
}

/* ---------- Phase de travail ---------- */

function timerBlock(r) {
  const text = h('span', { class: 'timer-text', id: 'timer-text', 'aria-label': 'Temps écoulé' }, '00:00');
  const sub = h('span', { class: 'timer-sub' }, '');
  const bar = h('i', { class: 'timer-bar-fill' });
  const wrap = h('div', { class: `timer ${r.running ? '' : 'paused'}` },
    h('button', { class: 'timer-btn', id: 'timer-toggle', type: 'button', 'aria-label': r.running ? 'Mettre en pause' : 'Reprendre', onClick: () => update((x) => (x.running ? RM.pause(x) : RM.resume(x))) }, icon(r.running ? 'pause' : 'play', 20)),
    h('div', { class: 'timer-main' },
      h('div', { class: 'timer-row' }, icon('clock', 16), text, r.limitSeconds != null ? h('span', { class: 'timer-adv' }, `/ ${Math.round(r.limitSeconds / 60)} min`) : h('span', { class: 'timer-adv' }, 'sans limite')),
      r.limitSeconds != null ? h('div', { class: 'timer-bar' }, bar) : null),
    r.limitSeconds != null ? sub : null);
  timerEls = { text, sub, bar, wrap };
  return wrap;
}

function progressDots(r, ex) {
  const n = ex.questions.length;
  return h('div', { class: 'qdots', role: 'tablist', 'aria-label': 'Questions' },
    ex.questions.map((q, i) => h('button', {
      class: `qdot ${r.done.includes(i) ? 'done' : ''} ${i === r.qIndex ? 'cur' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(i === r.qIndex),
      'aria-label': `Question ${q.label || i + 1}${r.done.includes(i) ? ' terminée' : ''}`, dataset: { qi: String(i) },
      onClick: () => update((x) => RM.setQuestion(x, i, n)),
    }, r.done.includes(i) ? icon('check', 13) : (q.label || i + 1))));
}

function resultsBlock(r, ex) {
  const items = RM.acquiredResults(ex, r);
  const keys = new Set(items.map((i) => i.key));
  const list = h('div', { class: 'acq-list' });
  if (!items.length) list.append(h('p', { class: 'acq-empty' }, 'Les résultats que vous démontrez s’afficheront ici et resteront visibles pour les questions suivantes.'));
  for (const it of items) {
    const fresh = !shownKeys.has(it.key) && it.kind !== 'given';
    const cls = `acq-item k-${it.kind} ${fresh ? 'fresh' : ''}`;
    const body = h('div', { class: 'acq-body' }, h('span', { class: 'acq-label' }, it.label), math(it.text, 'div', 'acq-text'));
    const el = it.qIndex != null
      ? h('button', { class: cls, type: 'button', 'aria-label': `Revenir à la question ${ex.questions[it.qIndex].label || it.qIndex + 1}`, onClick: () => update((x) => RM.setQuestion(x, it.qIndex, ex.questions.length)) }, body)
      : h('div', { class: cls }, body,
        it.kind === 'manual' ? h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Retirer ce résultat', onClick: () => update((x) => RM.removeManualResult(x, it.manualId)) }, icon('close', 16)) : null);
    list.append(el);
  }
  shownKeys = keys;
  return h('section', { class: `acq card-stone ${ui.resultsOpen ? 'open' : ''}`, id: 'acq-block', 'aria-label': 'Résultats déjà démontrés' },
    h('button', { class: 'acq-head', type: 'button', 'aria-expanded': String(ui.resultsOpen), onClick: () => { ui.resultsOpen = !ui.resultsOpen; render(); } },
      icon('scroll', 18), h('b', null, 'Résultats déjà démontrés'), h('span', { class: 'acq-count' }, String(items.length)), h('span', { class: 'acq-chev' }, icon('chevdown', 18))),
    ui.resultsOpen ? list : null,
    ui.resultsOpen ? h('button', { class: 'link-btn acq-add', id: 'acq-add', type: 'button', onClick: addManualResult }, '+ Ajouter un résultat à la main') : null);
}

function addManualResult() {
  const ta = h('textarea', { class: 'input', id: 'manual-text', rows: '3', placeholder: 'Ex. $\\forall x\\in\\mathbb R,\\ e^x\\ge 1+x$', spellcheck: 'false' });
  const prev = h('div', { class: 'mf-preview parchment' });
  const draw = debounce(() => { prev.hidden = !ta.value.trim(); prev.textContent = ta.value; renderMath(prev); }, 150);
  ta.addEventListener('input', draw);
  prev.hidden = true;
  const s = openSheet({
    title: 'Ajouter un résultat démontré',
    body: h('div', { class: 'form' }, h('p', { class: 'muted small' }, 'Il sera visible en haut de l’exercice pour la suite des questions.'), ta, prev),
    actions: [btn('Ajouter', { cls: 'btn-primary', icon: 'plus', id: 'manual-ok', onClick: () => { const t = ta.value.trim(); if (!t) return; update((x) => RM.addManualResult(x, t)); s.close(); } })],
  });
  setTimeout(() => ta.focus(), 120);
}

/** Correction masquée par défaut : on ne la voit que sur demande, après avoir cherché. */
function correctionBox(q, title) {
  const box = h('details', { class: 'correction card-stone', dataset: { correction: q.id } },
    h('summary', null, icon('eye', 16), ` ${title} — toucher pour afficher`));
  box.addEventListener('toggle', () => { if (box.open && !box.querySelector('.corr-body')) { box.append(math(q.correction, 'div', 'corr-body st-body')); renderMath(box); } });
  return box;
}

function viewWork(r, ex) {
  const n = ex.questions.length;
  const q = ex.questions[Math.min(r.qIndex, n - 1)];
  const isDone = r.done.includes(r.qIndex);
  const isLast = r.qIndex >= n - 1;
  const doneAll = RM.allDone(r, n);
  const paused = !r.running;

  const head = header(r, ex, {
    right: btn('Terminer', { cls: 'btn-ghost btn-sm', icon: 'flag', id: 'run-finish', onClick: () => update((x) => RM.finish(x)) }),
  });
  const top = h('div', { class: 'run-top' }, timerBlock(r), h('div', { class: 'run-progress' }, h('span', null, `Question ${Math.min(r.qIndex + 1, n)}/${n}`), h('span', { class: 'muted' }, ` · ${r.done.length} terminée${r.done.length > 1 ? 's' : ''}`)), progressDots(r, ex));

  const scroll = h('div', { class: 'run-scroll' });
  scroll.append(resultsBlock(r, ex));

  if (paused) {
    scroll.append(h('div', { class: 'pause-card card' }, icon('pause', 28), h('h2', null, 'En pause'), h('p', null, 'L’énoncé est masqué pendant la pause.'),
      btn('Reprendre', { cls: 'btn-primary', icon: 'play', id: 'run-resume', onClick: () => update((x) => RM.resume(x)) })));
  } else {
    if (ex.instruction) {
      scroll.append(h('section', { class: `parchment statement consigne ${ui.consigneOpen ? 'open' : ''}`, id: 'consigne' },
        h('button', { class: 'st-head', type: 'button', 'aria-expanded': String(ui.consigneOpen), onClick: () => { ui.consigneOpen = !ui.consigneOpen; render(); } }, h('b', null, 'Consigne générale'), icon('chevdown', 18)),
        ui.consigneOpen ? math(ex.instruction, 'div', 'st-body') : null));
    }
    scroll.append(h('section', { class: 'parchment statement question', id: 'question-card', key: r.qIndex },
      h('div', { class: 'st-head static' }, h('b', null, `Question ${q.label || r.qIndex + 1}`), q.kind ? chip(q.kind, 'chip-kind') : null, isDone ? h('span', { class: 'done-flag' }, icon('check', 14), 'Terminée') : null),
      q.context && q.context.trim() ? math(q.context, 'div', 'st-context') : null,
      math(q.text, 'div', 'st-body q-text')));
    const corrs = ex.questions.filter((x, i) => r.done.includes(i) && x.correction && x.correction.trim());
    if (corrs.length) scroll.append(h('div', { class: 'corr-list' }, corrs.map((x) => correctionBox(x, `Correction de la question ${x.label || ''}`))));
    // actions
    scroll.append(h('div', { class: 'q-actions' },
      btn('Précédente', { cls: 'btn-ghost', icon: 'back', id: 'q-prev', disabled: r.qIndex === 0 || null, onClick: () => update((x) => RM.setQuestion(x, x.qIndex - 1, n)) }),
      isDone
        ? btn('Rouvrir', { cls: 'btn-ghost', icon: 'refresh', id: 'q-reopen', onClick: () => update((x) => RM.reopenQuestion(x, x.qIndex)) })
        : btn('Question terminée', { cls: 'btn-primary', icon: 'check', id: 'q-done', onClick: () => update((x) => RM.completeQuestion(x, x.qIndex, n)) }),
      btn('Suivante', { cls: 'btn-ghost', id: 'q-next', disabled: isLast || null, onClick: () => update((x) => RM.setQuestion(x, x.qIndex + 1, n)) }, ),
    ));
    if (doneAll) scroll.append(h('div', { class: 'all-done card-stone' }, icon('leaf', 22), h('div', null, h('b', null, 'Toutes les questions sont terminées.'), h('p', { class: 'muted small' }, 'Évaluez votre réussite pour clore l’exercice.')),
      btn('Terminer l’exercice', { cls: 'btn-primary', id: 'run-finish-all', onClick: () => update((x) => RM.finish(x)) })));
    scroll.append(h('p', { class: 'muted small center nudge' }, 'Travaillez sur votre brouillon : l’application n’affiche jamais de corrigé.'));
  }
  const frag = [head, top, scroll];
  queueMicrotask(() => renderMath(scroll));
  return frag;
}

/* ---------- Écran de fin / notation ---------- */

function viewRate(r, ex) {
  const n = ex.questions.length;
  const secs = Math.round(r.elapsedBase);
  const head = header(r, ex);
  const timeUp = r.timeUp;
  const body = h('div', { class: 'run-scroll rate' },
    h('div', { class: 'rate-hero' },
      h('div', { class: 'rate-icon' }, icon(timeUp ? 'clock' : 'flag', 30)),
      h('h1', { id: 'rate-title' }, timeUp ? 'Temps conseillé écoulé' : 'Exercice terminé'),
      h('p', { class: 'muted' }, `Temps passé : ${fmtDuration(secs)}`, r.advisedSeconds ? ` · conseillé : ${Math.round(r.advisedSeconds / 60)} min` : '', ` · ${r.done.length}/${n} questions terminées`)),
    h('h2', { class: 'rate-q' }, 'Comment s’est passé l’exercice ?'),
    h('div', { class: 'rate-grid', role: 'group', 'aria-label': 'Note de 1 à 5' },
      [1, 2, 3, 4, 5].map((s) => h('button', { class: `rate-btn s${s}`, type: 'button', dataset: { score: String(s) }, 'aria-label': `${s} sur 5 : ${SCORE_LABELS[s]}`, onClick: () => rate(s) },
        h('span', { class: 'rate-n' }, String(s)), h('span', { class: 'rate-lbl' }, SCORE_LABELS[s])))),
    h('div', { class: 'rate-extra' },
      timeUp
        ? [btn('Prolonger de 5 min', { cls: 'btn-ghost', icon: 'plus', id: 'run-extend', onClick: () => update((x) => RM.extend(x)) }),
           btn('Continuer sans limite', { cls: 'btn-ghost', icon: 'repeat', id: 'run-unlimited', onClick: () => update((x) => RM.continueUnlimited(x)) })]
        : btn('Reprendre l’exercice', { cls: 'btn-ghost', icon: 'back', id: 'run-back', onClick: () => update((x) => RM.backToWork(x)) })),
    h('p', { class: 'muted small center' }, 'L’énoncé est masqué : évaluez-vous honnêtement, la sélection du jour en dépend.'));
  return [head, body];
}

async function rate(score) {
  const r = state.run;
  const ex = getExercise(r.exerciseId);
  const seconds = Math.max(1, Math.round(RM.elapsed(r)));
  const prior = state.attempts.filter((a) => a.chapter === ex.chapter);
  const before = masteryOf(prior, today());
  const a = await recordAttempt({ exercise: ex, score, seconds, mode: r.mode });
  const next = { ...r, phase: 'recap', running: false, score, seconds, attemptId: a.id, beforeMastery: before.count ? before.mastery : null };
  await persistRun(next);
  render();
}

/* ---------- Bilan ---------- */

function viewRecap(r, ex) {
  const n = ex.questions.length;
  const stat = masteryOf(state.attempts.filter((a) => a.chapter === ex.chapter), today());
  const lvl = masteryLevel(stat.mastery, stat.count);
  const inRework = reworkStatus(ex, state.attempts).inRework;
  const q = state.queue;
  const nextId = q && q.ids[q.idx + 1];
  const nextEx = nextId ? getExercise(nextId) : null;
  const diff = r.advisedSeconds ? r.seconds - r.advisedSeconds : null;
  const head = header(r, ex);
  const dailyDone = r.mode === 'daily' && sessionComplete();
  const results = RM.acquiredResults(ex, r).filter((x) => x.kind !== 'given');

  const changeScore = h('div', { class: 'recap-change' }, h('span', { class: 'muted small' }, 'Corriger la note :'),
    [1, 2, 3, 4, 5].map((s) => h('button', { class: `chip-btn ${s === r.score ? 'on' : ''}`, type: 'button', 'aria-label': `Note ${s}`, dataset: { score: String(s) }, onClick: () => changeRating(s) }, String(s))));

  const body = h('div', { class: 'run-scroll recap' },
    h('div', { class: 'recap-hero' },
      scoreBadge(r.score, { big: true }),
      h('h1', { id: 'recap-title' }, ['Très bien !', 'Courage, ça viendra.', 'Courage, ça viendra.', 'Bon travail.', 'Bon travail.', 'Excellent !'][r.score] || 'Enregistré'),
      h('p', { class: 'muted' }, SCORE_LABELS[r.score]),
      changeScore),
    h('div', { class: 'recap-grid' },
      h('div', { class: 'stat-tile' }, h('small', null, 'Temps passé'), h('b', null, fmtDuration(r.seconds)), diff != null ? h('small', { class: diff > 0 ? 'warn' : 'ok' }, diff > 0 ? `+${Math.round(diff / 60)} min vs conseillé` : 'dans le temps conseillé') : h('small', { class: 'muted' }, 'pas de temps conseillé')),
      h('div', { class: 'stat-tile' }, h('small', null, 'Questions'), h('b', null, `${r.done.length}/${n}`), h('small', { class: 'muted' }, 'terminées')),
      h('div', { class: 'stat-tile chap' }, ring(stat.mastery, { size: 64, label: `${Math.round(stat.mastery * 100)}%` }), h('div', null, h('small', null, ex.chapter), h('b', { class: `lvl-${lvl.id}` }, lvl.label), trendIcon(stat.trend)))),
    dailyDone ? h('div', { class: 'goal-banner' }, icon('leaf', 22), h('div', null, h('b', null, 'Objectif du jour atteint !'), h('p', { class: 'muted small' }, 'Votre arbre grandit. Vous pouvez continuer avec des exercices supplémentaires depuis l’accueil.'))) : null,
    ex.questions.some((x) => x.correction && x.correction.trim())
      ? h('section', { class: 'corr-section' }, h('h2', null, 'Corrections'), ex.questions.filter((x) => x.correction && x.correction.trim()).map((x) => correctionBox(x, `Question ${x.label || ''}`)))
      : null,
    h('section', { class: 'remember card-stone' },
      h('h2', null, 'À retenir ?'),
      h('p', { class: 'muted small' }, 'Gardez un résultat, une formule ou une méthode importante dans votre carnet « Savoir-faire ».'),
      h('div', { class: 'remember-actions' },
        btn('Enregistrer un savoir-faire', { cls: 'btn-ghost', icon: 'scroll', id: 'recap-knowhow', onClick: () => openKnowhowEditor({ chapter: ex.chapter, exerciseId: ex.id, type: 'resultat', content: results.map((x) => x.text).join('\n\n') }) }),
        btn(inRework ? 'Retirer de « À retravailler »' : 'À retravailler', { cls: 'btn-ghost', icon: 'flag', id: 'recap-rework', onClick: async () => { await setRework(ex, !inRework); render(); toast(inRework ? 'Retiré de « À retravailler ».' : 'Ajouté à « À retravailler ».'); } }))),
    h('div', { class: 'recap-next' },
      nextEx ? btn(`Exercice suivant (${q.idx + 2}/${q.ids.length})`, { cls: 'btn-primary btn-lg', icon: 'play', id: 'recap-next', onClick: goNext }) : null,
      btn(nextEx ? 'Terminer pour aujourd’hui' : 'Retour à l’accueil', { cls: nextEx ? 'btn-ghost' : 'btn-primary btn-lg', id: 'recap-done', onClick: finishRecap })));
  return [head, body];
}

function sessionComplete() {
  const s = state.sessions[today()];
  if (!s) return false;
  const done = new Set(state.attempts.filter((a) => a.day === today()).map((a) => a.exerciseId));
  return s.ids.filter((id) => getExercise(id)).every((id) => done.has(id));
}

async function changeRating(score) {
  const r = state.run;
  const a = state.attempts.find((x) => x.id === r.attemptId);
  if (!a || a.score === score) return;
  await db.put('attempts', { ...a, score });
  await reload();
  await persistRun({ ...state.run, score });
  render();
}

async function goNext() {
  const q = state.queue;
  const nextEx = q && getExercise(q.ids[q.idx + 1]);
  if (!nextEx) { finishRecap(); return; }
  const mode = q.mode;
  const queue = { ...q, idx: q.idx + 1 };
  await clearRun();
  shownKeys = new Set();
  ui = { consigneOpen: true, resultsOpen: true };
  await persistQueue(queue);
  await persistRun(RM.newRun({ exercise: nextEx, mode }));
  render();
}

async function finishRecap() {
  await persistQueue(null);
  await clearRun();
  closeUI();
}
