// Chapitres : maîtrise de chacun, carte de progression « forêt fantastique », fiche de chapitre.
import { h, icon, btn, openSheet, confirmDialog, toast, clear } from './dom.js';
import { state, chapterNames, chapterStats, exercisesOfChapter, today, saveExercises, renameChapter, addChapter, deleteChapterIfEmpty, reworkList } from '../js/state.js';
import { masteryLevel } from '../js/exercise-engine.js';
import { forestSVG } from '../js/forest.js';
import { weeklySeries } from '../js/statistics.js';
import { lineChart } from '../js/charts.js';
import { fmtDay, dayDiff } from '../js/util.js';
import { blankExercise } from '../js/exercise-model.js';
import { chip, levelBadge, ring, trendIcon, sectionTitle, emptyState, exerciseRow } from './components.js';
import { startSeries, startOne } from './actions.js';
import { openExerciseEditor } from './editor.js';
import { go, refresh, back } from './nav.js';

const getView = () => { try { return localStorage.getItem('racines.chapView') || 'forest'; } catch { return 'forest'; } };
const setView = (v) => { try { localStorage.setItem('racines.chapView', v); } catch { /* */ } };

const sinceText = (d) => (d == null ? 'jamais' : d === 0 ? 'aujourd’hui' : d === 1 ? 'hier' : `il y a ${d} j`);

function addChapterSheet() {
  const input = h('input', { class: 'input', id: 'new-chapter', placeholder: 'Ex. Séries numériques', autocomplete: 'off' });
  const s = openSheet({
    title: 'Nouveau chapitre', body: h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', null, 'Nom du chapitre'), input)),
    actions: [btn('Créer', { cls: 'btn-primary', icon: 'plus', id: 'new-chapter-ok', onClick: async () => { try { await addChapter(input.value); s.close(); refresh(); toast('Chapitre créé.'); } catch (e) { toast(e.message); } } })],
  });
  setTimeout(() => input.focus(), 120);
}

export function renderChapters(root) {
  const names = chapterNames();
  const stats = chapterStats();
  const view = getView();
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Chapitres'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Affichage' },
      h('button', { class: view === 'forest' ? 'on' : '', type: 'button', id: 'view-forest', onClick: () => { setView('forest'); refresh(); } }, icon('tree', 16), 'Forêt'),
      h('button', { class: view === 'list' ? 'on' : '', type: 'button', id: 'view-list', onClick: () => { setView('list'); refresh(); } }, icon('list', 16), 'Liste'))));
  if (!names.length) {
    root.append(emptyState({ title: 'Aucun chapitre', text: 'Les chapitres apparaissent à l’import de vos TD. Vous pouvez aussi en créer un à la main.', actions: [btn('Importer un TD', { cls: 'btn-primary', icon: 'upload', onClick: () => go('#/library?import=1') }), btn('Nouveau chapitre', { cls: 'btn-ghost', icon: 'plus', onClick: addChapterSheet })] }));
    return;
  }

  if (view === 'forest') {
    const zones = names.map((n) => ({ name: n, mastery: stats[n].mastery, count: stats[n].count, exercises: exercisesOfChapter(n).length }));
    const box = h('div', { class: 'forest-box', id: 'forest-box' });
    box.innerHTML = forestSVG(zones);
    const open = (e) => { const z = e.target.closest?.('[data-chapter]'); if (z) go(`#/chapter/${encodeURIComponent(z.dataset.chapter)}`); };
    box.addEventListener('click', open);
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
    root.append(h('p', { class: 'muted small forest-hint' }, 'Touchez une zone pour ouvrir le chapitre. Plus vous réussissez, plus la forêt s’éclaircit.'), box,
      h('div', { class: 'legend' },
        h('span', null, h('i', { class: 'lg l0' }), 'À consolider'), h('span', null, h('i', { class: 'lg l1' }), 'En progression'), h('span', null, h('i', { class: 'lg l3' }), 'Maîtrisé')));
  }

  const sorted = [...names].sort((a, b) => (stats[a].count ? stats[a].mastery : -1) - (stats[b].count ? stats[b].mastery : -1) || a.localeCompare(b, 'fr'));
  root.append(sectionTitle(view === 'forest' ? 'Détail par chapitre' : 'Du plus fragile au plus solide', btn('Chapitre', { cls: 'btn-ghost btn-sm', icon: 'plus', id: 'add-chapter', onClick: addChapterSheet })));
  const list = h('div', { class: 'chap-list', id: 'chap-list' });
  for (const n of sorted) {
    const st = stats[n];
    const cnt = exercisesOfChapter(n).length;
    list.append(h('article', { class: 'chap-card', role: 'button', tabindex: '0', dataset: { chapter: n }, onClick: () => go(`#/chapter/${encodeURIComponent(n)}`), onKeydown: (e) => { if (e.key === 'Enter') go(`#/chapter/${encodeURIComponent(n)}`); } },
      ring(st.mastery, { size: 58, label: st.count ? `${Math.round(st.mastery * 100)}%` : '–' }),
      h('div', { class: 'chap-main' },
        h('div', { class: 'chap-name' }, n),
        h('div', { class: 'chap-meta' }, levelBadge(st), trendIcon(st.trend)),
        h('div', { class: 'chap-sub' }, `${cnt} exercice${cnt > 1 ? 's' : ''} · ${st.count} réalisé${st.count > 1 ? 's' : ''}`, st.count ? ` · moy. ${st.avg.toFixed(1)}/5` : '', ` · ${sinceText(st.daysSince)}`)),
      icon('chevron', 18)));
  }
  root.append(list);
}

/* ---------------------------- Fiche d'un chapitre ---------------------------- */

export function renderChapterDetail(root, name) {
  const names = chapterNames();
  if (!names.includes(name)) { root.append(emptyState({ title: 'Chapitre introuvable', actions: [btn('Retour', { cls: 'btn-primary', onClick: () => go('#/chapters') })] })); return; }
  const st = chapterStats()[name];
  const exs = exercisesOfChapter(name);
  const level = masteryLevel(st.mastery, st.count);
  const rework = new Set(reworkList().map((x) => x.e.id));
  const weekly = weeklySeries(state.attempts, today(), 10, name);

  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retour', id: 'chapter-back', onClick: () => go('#/chapters') }, icon('back')),
    h('h1', { class: 'ellipsis', id: 'chapter-title' }, name),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Renommer le chapitre', id: 'chapter-rename', onClick: () => renameSheet(name) }, icon('edit'))));

  root.append(h('section', { class: 'card-stone chapter-hero' },
    ring(st.mastery, { size: 96, label: st.count ? `${Math.round(st.mastery * 100)}%` : '–', sub: 'maîtrise' }),
    h('div', { class: 'chapter-hero-main' }, levelBadge(st), trendIcon(st.trend),
      h('p', { class: 'muted small' }, st.count
        ? (level.id === 'mastered' ? 'Plusieurs réussites espacées : chapitre solide. Il reste dans la rotation pour l’entretien.' : st.successDays < 3 ? `Il faut plusieurs réussites (≥ 4/5) sur des jours différents : ${st.successDays} pour l’instant.` : 'Continuez à espacer vos révisions pour consolider.')
        : 'Pas encore travaillé. Lancez une série pour démarrer.'))));

  root.append(h('div', { class: 'recap-grid' },
    h('div', { class: 'stat-tile' }, h('small', null, 'Note moyenne'), h('b', null, st.count ? st.avg.toFixed(1) : '—'), h('small', { class: 'muted' }, 'sur 5')),
    h('div', { class: 'stat-tile' }, h('small', null, 'Réalisés'), h('b', null, String(st.count)), h('small', { class: 'muted' }, `${exs.length} dans le chapitre`)),
    h('div', { class: 'stat-tile' }, h('small', null, 'Dernière révision'), h('b', null, st.lastDay ? fmtDay(st.lastDay) : '—'), h('small', { class: 'muted' }, sinceText(st.daysSince)))));

  if (st.count) {
    const c = h('div', { class: 'chart-card card-stone' }, h('h3', null, 'Note moyenne par semaine'));
    const d = h('div'); d.innerHTML = lineChart(weekly.map((w) => ({ label: fmtDay(w.start), value: w.avg, title: `Semaine du ${fmtDay(w.start)} : ${w.avg == null ? 'aucun exercice' : w.avg.toFixed(1)} (${w.count})` })), { labelEvery: 3 });
    c.append(d); root.append(c);
  }

  root.append(h('div', { class: 'chapter-actions' },
    btn('Série aléatoire (5)', { cls: 'btn-primary', icon: 'shuffle', id: 'chapter-series', disabled: exs.length ? null : true, onClick: () => startSeries(name, 5) }),
    btn('Ajouter un exercice', { cls: 'btn-ghost', icon: 'plus', id: 'chapter-add', onClick: () => openExerciseEditor(blankExercise({ chapter: name }), { isNew: true, onSave: async (e) => { await saveExercises([e]); refresh(); toast('Exercice ajouté.'); } }) })));

  root.append(sectionTitle(`Exercices (${exs.length})`));
  if (!exs.length) {
    root.append(h('div', { class: 'empty card' }, h('p', null, 'Ce chapitre ne contient aucun exercice.'),
      btn('Supprimer ce chapitre', { cls: 'btn-danger-ghost', icon: 'trash', onClick: async () => { if (await confirmDialog({ title: 'Supprimer le chapitre ?', message: 'Il est vide : seul son nom disparaît.', confirmLabel: 'Supprimer', danger: true })) { await deleteChapterIfEmpty(name); go('#/chapters'); } } })));
    return;
  }
  const list = h('div', { class: 'ex-list' });
  for (const e of exs) list.append(exerciseRow(e, { showChapter: false, extra: rework.has(e.id) ? h('span', { class: 'meta rw' }, icon('flag', 13), 'À retravailler') : null,
    actions: [h('button', { class: 'icon-btn play-btn', type: 'button', 'aria-label': `Lancer l’exercice ${e.number}`, dataset: { start: e.id }, onClick: (ev) => { ev.stopPropagation(); startOne(e); } }, icon('play', 18))],
    onClick: () => openExerciseEditor(e, { onSave: async (x) => { await saveExercises([x]); refresh(); }, onDelete: async (x) => { const { deleteExercise } = await import('../js/state.js'); await deleteExercise(x.id); refresh(); } }) }));
  root.append(list);
}

function renameSheet(name) {
  const input = h('input', { class: 'input', id: 'rename-input', value: name, autocomplete: 'off' });
  const s = openSheet({
    title: 'Renommer le chapitre',
    body: h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', null, 'Nouveau nom'), input), h('p', { class: 'muted small' }, 'Si le nom existe déjà, les deux chapitres sont fusionnés. L’historique est conservé.')),
    actions: [btn('Renommer', { cls: 'btn-primary', icon: 'check', id: 'rename-ok', onClick: async () => {
      const nn = input.value.trim(); if (!nn || nn === name) { s.close(); return; }
      const merge = chapterNames().includes(nn);
      if (merge && !(await confirmDialog({ title: 'Fusionner ?', message: `« ${nn} » existe déjà : les exercices de « ${name} » y seront ajoutés.`, confirmLabel: 'Fusionner' }))) return;
      try { await renameChapter(name, nn); s.close(); go(`#/chapter/${encodeURIComponent(nn)}`); toast('Chapitre renommé.'); } catch (e) { toast(e.message); }
    } })],
  });
  setTimeout(() => { input.focus(); input.select(); }, 120);
}
