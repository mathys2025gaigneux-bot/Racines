// Accueil : objectif quotidien, trois exercices sélectionnés, progression, accès aux exercices supplémentaires.
import { h, icon, btn, openSheet, toast } from './dom.js';
import { state, today, ensureDailySession, getExercise, streak, tree, reworkList, loadDemo, lastAttemptOf } from '../js/state.js';
import { overall } from '../js/statistics.js';
import { treeSVG } from '../js/forest.js';
import { SCORE_LABELS } from '../js/exercise-engine.js';
import { fmtDay, fmtDuration, dayDiff, mean } from '../js/util.js';
import { chip, scoreBadge, ring, sectionTitle, emptyState } from './components.js';
import { hasActiveRun, openRunUI } from './runner.js';
import { startDaily, startEndless, startRecommended, startRework, openChapterPicker, startOne } from './actions.js';
import { openExercisePicker } from './components.js';
import { go, refresh } from './nav.js';
import { downloadBackup } from './settings.js';
import { canInstall, promptInstall, isStandalone, isIOS } from './pwa.js';
import { saveSetting } from '../js/database.js';

function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? 'Bonne nuit' : hr < 12 ? 'Bonjour' : hr < 18 ? 'Bon après-midi' : 'Bonsoir';
}

export function openDailyReport() {
  const day = today();
  const atts = state.attempts.filter((a) => a.day === day);
  const goal = state.sessions[day]?.goal ?? state.settings.goal;
  const avg = atts.length ? mean(atts.map((a) => a.score)) : null;
  const total = atts.reduce((s, a) => s + (a.seconds || 0), 0);
  const st = streak();
  const body = h('div', { class: 'report' },
    h('div', { class: 'recap-grid' },
      h('div', { class: 'stat-tile' }, h('small', null, 'Exercices'), h('b', null, `${atts.length}/${goal}`), h('small', { class: atts.length >= goal ? 'ok' : 'muted' }, atts.length >= goal ? 'objectif atteint' : 'objectif du jour')),
      h('div', { class: 'stat-tile' }, h('small', null, 'Note moyenne'), h('b', null, avg != null ? avg.toFixed(1) : '—'), h('small', { class: 'muted' }, 'sur 5')),
      h('div', { class: 'stat-tile' }, h('small', null, 'Temps total'), h('b', null, fmtDuration(total)), h('small', { class: 'muted' }, `série : ${st.current} j`))),
    atts.length
      ? h('div', { class: 'report-list' }, atts.map((a) => { const e = getExercise(a.exerciseId); return h('div', { class: 'report-row' }, scoreBadge(a.score), h('div', null, h('b', null, a.chapter), h('small', { class: 'muted' }, ` exercice ${e?.number ?? '?'} · ${fmtDuration(a.seconds)}`))); }))
      : h('p', { class: 'muted center' }, 'Aucun exercice terminé aujourd’hui pour l’instant.'));
  openSheet({ title: `Bilan du ${fmtDay(day, true)}`, body });
}

function sessionCard(id, idx) {
  const ex = getExercise(id);
  if (!ex) return null;
  const todayAtt = state.attempts.filter((a) => a.day === today() && a.exerciseId === id).at(-1);
  const running = state.run?.exerciseId === id;
  const status = todayAtt ? 'done' : running ? 'running' : 'todo';
  const label = status === 'done' ? 'Terminé' : status === 'running' ? 'Reprendre' : 'Commencer';
  const onClick = () => (status === 'done' ? toast('Déjà terminé aujourd’hui. Retrouvez-le dans la bibliothèque pour le refaire.') : running ? openRunUI() : startDaily(id));
  return h('article', { class: `day-card ${status}`, dataset: { exercise: id, status }, role: 'button', tabindex: '0', 'aria-label': `${ex.chapter}, exercice ${ex.number} : ${label}`, onClick, onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } },
    h('div', { class: 'day-idx' }, status === 'done' ? icon('check', 18) : String(idx + 1)),
    h('div', { class: 'day-main' },
      h('div', { class: 'day-chapter' }, ex.chapter),
      h('div', { class: 'day-title' }, `Exercice ${ex.number}`, ex.title ? ` · ${ex.title}` : ''),
      h('div', { class: 'day-meta' },
        ex.advisedMinutes ? h('span', { class: 'meta' }, icon('clock', 13), `${ex.advisedMinutes} min conseillées`) : h('span', { class: 'meta' }, 'Sans temps conseillé'),
        h('span', { class: 'meta' }, `${ex.questions.length} question${ex.questions.length > 1 ? 's' : ''}`),
        !lastAttemptOf(id) ? h('span', { class: 'meta new' }, 'Nouveau') : null)),
    h('div', { class: 'day-side' }, status === 'done' ? scoreBadge(todayAtt.score) : h('span', { class: `go ${status}` }, status === 'running' ? icon('play', 16) : icon('chevron', 18))));
}

function installCard() {
  if (isStandalone() || state.settings.installHintDismissed) return null;
  if (!canInstall() && !isIOS()) return null;
  return h('div', { class: 'notice card-stone' }, icon('download', 22),
    h('div', { class: 'notice-text' }, h('b', null, 'Installer RACINES'), h('p', { class: 'muted small' }, canInstall() ? 'Ajoutez l’application à votre écran d’accueil pour l’utiliser comme une vraie appli, même hors-ligne.' : 'Dans Safari : Partager → « Sur l’écran d’accueil ».')),
    canInstall() ? btn('Installer', { cls: 'btn-primary btn-sm', id: 'install-btn', onClick: async () => { await promptInstall(); refresh(); } }) : null,
    h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Masquer', onClick: async () => { await saveSetting('installHintDismissed', true); state.settings.installHintDismissed = true; refresh(); } }, icon('close', 16)));
}

function backupCard() {
  const real = state.exercises.some((e) => !e.demo) || state.attempts.length > 0;
  if (!real) return null;
  const last = state.settings.lastBackup;
  const days = last ? dayDiff(String(last).slice(0, 10), today()) : null;
  if (last && days < (state.settings.backupReminderDays || 7)) return null;
  return h('div', { class: 'notice card-stone warn-notice' }, icon('download', 22),
    h('div', { class: 'notice-text' }, h('b', null, 'Pensez à sauvegarder'), h('p', { class: 'muted small' }, last ? `Dernière sauvegarde il y a ${days} jours.` : 'Vos données ne sont stockées que sur cet appareil.')),
    btn('Sauvegarder', { cls: 'btn-ghost btn-sm', id: 'backup-now', onClick: async () => { await downloadBackup(); refresh(); } }));
}

export async function renderHome(root) {
  const day = today();
  if (!state.exercises.length) {
    root.append(
      h('div', { class: 'page-head' }, h('h1', null, `${greeting()}`)),
      emptyState({
        title: 'Bienvenue dans RACINES',
        text: 'Importez un TD (PDF, photo ou texte) pour créer vos cartes d’exercices, ou explorez d’abord l’application avec des exercices de démonstration.',
        art: h('img', { class: 'empty-art', src: 'assets/icons/icon-192.png', alt: '', width: '96', height: '96' }),
        actions: [
          btn('Importer un TD', { cls: 'btn-primary', icon: 'upload', id: 'welcome-import', onClick: () => go('#/library?import=1') }),
          btn('Charger la démo', { cls: 'btn-ghost', icon: 'sparkle', id: 'welcome-demo', onClick: async () => { await loadDemo(); toast('Exercices de démonstration chargés.'); refresh(); } }),
        ],
      }),
      installCard());
    return;
  }

  const session = await ensureDailySession();
  const ids = (session?.ids || []).filter((i) => getExercise(i));
  const goal = session?.goal ?? state.settings.goal;
  const doneToday = state.attempts.filter((a) => a.day === day);
  const sessionDone = ids.filter((i) => doneToday.some((a) => a.exerciseId === i)).length;
  const reached = doneToday.length >= goal;
  const st = streak();
  const tr = tree();
  const rw = reworkList().length;

  root.append(h('div', { class: 'page-head home-head' },
    h('div', null, h('p', { class: 'eyebrow' }, fmtDay(day, true)), h('h1', null, greeting())),
    h('div', { class: `streak ${st.current ? 'on' : ''}`, title: `Série en cours : ${st.current} jour(s) · record : ${st.longest}` }, icon('flame', 20), h('b', null, String(st.current)), h('small', null, st.current > 1 ? 'jours' : 'jour'))));

  if (hasActiveRun()) {
    const ex = getExercise(state.run.exerciseId);
    const phase = state.run.phase;
    root.append(h('button', { class: 'resume-card', id: 'resume-run', type: 'button', onClick: () => openRunUI() },
      icon('play', 22), h('div', null, h('b', null, phase === 'recap' ? 'Bilan à terminer' : phase === 'rate' ? 'Exercice à noter' : 'Exercice en cours'), h('small', null, `${ex.chapter} · exercice ${ex.number}`)), icon('chevron', 18)));
  }

  // Héros : anneau d'objectif + arbre
  root.append(h('section', { class: 'hero card-stone' },
    h('div', { class: 'hero-left' },
      ring(Math.min(1, doneToday.length / goal), { size: 100, label: `${doneToday.length}/${goal}`, sub: 'aujourd’hui' }),
      h('div', { class: 'hero-text' },
        h('h2', { id: 'goal-title' }, reached ? 'Objectif atteint' : `Plus que ${goal - doneToday.length} exercice${goal - doneToday.length > 1 ? 's' : ''}`),
        h('p', { class: 'muted small' }, `Série : ${st.current} jour${st.current > 1 ? 's' : ''} · record ${st.longest}`),
        h('button', { class: 'link-btn', type: 'button', id: 'daily-report', onClick: openDailyReport }, 'Bilan du jour'))),
    h('div', { class: 'hero-tree' }, (() => { const d = h('div', { class: 'tree-box' }); d.innerHTML = treeSVG(tr.stage, { label: `${tr.name}` }); return d; })(), h('div', { class: 'tree-cap' }, h('b', null, tr.name), h('small', { class: 'muted' }, tr.next ? `${tr.next.min - tr.points} pts avant « ${tr.next.name} »` : 'Arbre à son apogée')))));

  // Session du jour
  root.append(sectionTitle('Session du jour', h('span', { class: 'muted small', id: 'session-progress' }, `${sessionDone}/${ids.length} terminé${sessionDone > 1 ? 's' : ''}`)));
  if (session?.warnings?.length) for (const w of session.warnings) root.append(h('div', { class: 'warn-box inline' }, icon('warn', 18), h('span', null, w.message), w.code !== 'empty' ? btn('Importer', { cls: 'btn-ghost btn-sm', onClick: () => go('#/library?import=1') }) : null));
  const cards = h('div', { class: 'day-list', id: 'day-list' }, ids.map((id, i) => sessionCard(id, i)));
  root.append(cards);

  // Aller plus loin
  root.append(sectionTitle('Aller plus loin', reached ? h('span', { class: 'chip chip-gold' }, 'Objectif atteint') : null));
  root.append(h('div', { class: `more-grid ${reached ? 'highlight' : ''}`, id: 'more-grid' },
    moreTile('sparkle', 'Recommandé', 'Un exercice choisi pour vous', startRecommended, 'more-reco'),
    moreTile('tree', 'Un chapitre', 'Série aléatoire ou ouverture', openChapterPicker, 'more-chapter'),
    moreTile('search', 'Un exercice précis', 'Parmi toute la bibliothèque', () => openExercisePicker({ onPick: (e) => startOne(e) }), 'more-pick'),
    moreTile('flag', `À retravailler${rw ? ` (${rw})` : ''}`, rw ? 'Reprendre les exercices difficiles' : 'Aucun pour l’instant', rw ? startRework : () => go('#/rework'), 'more-rework'),
    moreTile('repeat', 'Sans limite', 'Enchaîner une longue série', startEndless, 'more-endless')));

  const bc = backupCard(); if (bc) root.append(bc);
  const ic = installCard(); if (ic) root.append(ic);
}

function moreTile(ic, title, sub, onClick, id) {
  return h('button', { class: 'more-tile', type: 'button', id, onClick }, h('span', { class: 'more-ic' }, icon(ic, 22)), h('b', null, title), h('small', null, sub));
}
