// Bibliothèque : TD importés, exercices (recherche, modification, suppression, ajout manuel), import.
import { h, icon, btn, confirmDialog, toast, clear } from './dom.js';
import { state, saveExercises, deleteExercise, chapterNames, loadDemo, removeDemo, reload, getExercise } from '../js/state.js';
import { db } from '../js/database.js';
import { blankExercise } from '../js/exercise-model.js';
import { sectionTitle, emptyState, exerciseRow, chip } from './components.js';
import { openExerciseEditor } from './editor.js';
import { openImportFlow } from './import.js';
import { startOne } from './actions.js';
import { fmtDay } from '../js/util.js';
import { refresh } from './nav.js';

const collapsed = new Set();

export function editExercise(e) {
  openExerciseEditor(e, { onSave: async (x) => { await saveExercises([x]); refresh(); toast('Exercice enregistré.'); }, onDelete: async (x) => { await deleteExercise(x.id); refresh(); toast('Exercice supprimé.'); } });
}

export function renderLibrary(root, query = {}) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Bibliothèque'),
    h('div', { class: 'head-actions' },
      btn('Importer', { cls: 'btn-primary btn-sm', icon: 'upload', id: 'lib-import', onClick: openImportFlow }),
      btn('', { cls: 'btn-ghost btn-sm icon-only', icon: 'plus', id: 'lib-new', 'aria-label': 'Nouvel exercice', onClick: () => openExerciseEditor(blankExercise({ number: String(state.exercises.length + 1) }), { isNew: true, onSave: async (x) => { await saveExercises([x]); refresh(); toast('Exercice ajouté.'); } }) }))));
  if (query.import) { history.replaceState(null, '', '#/library'); setTimeout(openImportFlow, 60); }

  const demoCount = state.exercises.filter((e) => e.demo).length;
  if (!state.exercises.length) {
    root.append(emptyState({
      title: 'Bibliothèque vide', text: 'Importez vos TD (PDF, images ou texte) : chaque exercice devient une carte interactive. Vous pouvez aussi saisir un exercice à la main ou charger la démo.',
      actions: [btn('Importer un TD', { cls: 'btn-primary', icon: 'upload', onClick: openImportFlow }), btn('Charger la démo', { cls: 'btn-ghost', icon: 'sparkle', id: 'lib-demo', onClick: async () => { await loadDemo(); refresh(); toast('Démo chargée.'); } })],
    }));
    return;
  }

  const filters = { q: '', chapter: '' };
  const search = h('input', { class: 'input', type: 'search', id: 'lib-search', placeholder: 'Rechercher un exercice, un chapitre, un mot…', 'aria-label': 'Rechercher' });
  const chSel = h('select', { class: 'input', id: 'lib-chapter', 'aria-label': 'Filtrer par chapitre' }, h('option', { value: '' }, 'Tous les chapitres'), ...chapterNames().map((c) => h('option', { value: c }, c)));
  const list = h('div', { class: 'lib-list', id: 'lib-list' });
  const draw = () => {
    clear(list);
    const q = filters.q.toLowerCase();
    const match = (e) => (!filters.chapter || e.chapter === filters.chapter) && (!q || `${e.chapter} ${e.number} ${e.title} ${e.instruction} ${e.questions.map((x) => x.text).join(' ')}`.toLowerCase().includes(q));
    const groups = new Map();
    for (const e of state.exercises.filter(match)) { const k = e.docId || '_manual'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    if (!groups.size) { list.append(h('p', { class: 'muted center' }, 'Aucun exercice ne correspond.')); return; }
    const docName = (k) => state.documents.find((d) => d.id === k)?.name || (k === '_manual' ? 'Saisie manuelle' : groups.get(k)[0]?.source?.docName || 'Document');
    for (const [k, exs] of groups) {
      const isCol = collapsed.has(k) && !q && !filters.chapter;
      const doc = state.documents.find((d) => d.id === k);
      list.append(h('div', { class: 'doc-head', dataset: { doc: k } },
        h('button', { class: 'doc-toggle', type: 'button', 'aria-expanded': String(!isCol), onClick: () => { collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k); draw(); } },
          icon(isCol ? 'chevron' : 'chevdown', 18), h('div', null, h('b', null, docName(k)), h('small', { class: 'muted' }, `${exs.length} exercice${exs.length > 1 ? 's' : ''}${doc?.demo ? ' · démo' : ''}${doc ? ` · ${fmtDay(new Date(doc.createdAt).toISOString().slice(0, 10))}` : ''}`))),
        doc && !doc.demo ? h('button', { class: 'icon-btn small danger', type: 'button', 'aria-label': `Supprimer ${doc.name}`, dataset: { delDoc: k }, onClick: () => deleteDoc(doc) }, icon('trash', 18)) : null));
      if (isCol) continue;
      for (const e of exs) list.append(exerciseRow(e, { onClick: () => editExercise(e), actions: [h('button', { class: 'icon-btn play-btn', type: 'button', 'aria-label': `Lancer l’exercice ${e.number}`, dataset: { start: e.id }, onClick: (ev) => { ev.stopPropagation(); startOne(e); } }, icon('play', 18))] }));
    }
  };
  search.addEventListener('input', () => { filters.q = search.value.trim(); draw(); });
  chSel.addEventListener('change', () => { filters.chapter = chSel.value; draw(); });
  root.append(h('div', { class: 'toolbar' }, search, chSel), list);
  draw();

  // Démo
  root.append(h('div', { class: 'demo-foot' },
    demoCount
      ? btn('Retirer les exercices de démonstration', { cls: 'btn-danger-ghost btn-sm', icon: 'trash', id: 'lib-remove-demo', onClick: async () => { if (await confirmDialog({ title: 'Retirer la démo ?', message: 'Les exercices de démonstration et les notes obtenues dessus seront supprimés. Vos vrais TD et leurs statistiques ne sont pas touchés.', confirmLabel: 'Retirer', danger: true })) { await removeDemo(); refresh(); toast('Démo retirée.'); } } })
      : btn('Charger les exercices de démonstration', { cls: 'btn-ghost btn-sm', icon: 'sparkle', id: 'lib-demo', onClick: async () => { await loadDemo(); refresh(); toast('Démo chargée.'); } })));
}

async function deleteDoc(doc) {
  const exs = state.exercises.filter((e) => e.docId === doc.id);
  if (!(await confirmDialog({ title: 'Supprimer ce TD ?', message: `« ${doc.name} » et ses ${exs.length} exercice(s) seront retirés de la bibliothèque. Les notes déjà obtenues restent dans vos statistiques.`, confirmLabel: 'Supprimer', danger: true }))) return;
  await db.batch([...exs.map((e) => ({ store: 'exercises', delete: e.id })), { store: 'documents', delete: doc.id }]);
  await reload(); refresh(); toast('TD supprimé.');
}
