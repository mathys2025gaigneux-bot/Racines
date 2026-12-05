// Bibliothèque « Savoir-faire » : formules, théorèmes, méthodes, résultats démontrés, astuces de calcul.
import { h, icon, btn, openSheet, clear, confirmDialog, toast } from './dom.js';
import { math, renderMath } from '../js/math.js';
import { db } from '../js/database.js';
import { state, reload, chapterNames, getExercise } from '../js/state.js';
import { uid, fmtDay } from '../js/util.js';
import { debounce } from './dom.js';
import { PCSI_CHAPTERS } from '../js/exercise-model.js';
import { chip, emptyState } from './components.js';
import { refresh } from './nav.js';

export const KNOW_TYPES = [
  { id: 'formule', label: 'Formule' },
  { id: 'theoreme', label: 'Théorème' },
  { id: 'methode', label: 'Méthode' },
  { id: 'resultat', label: 'Résultat démontré' },
  { id: 'astuce', label: 'Astuce de calcul' },
];
const typeLabel = (id) => KNOW_TYPES.find((t) => t.id === id)?.label || id;

/** Éditeur (création / modification). `item` peut être partiel (préremplissage depuis un exercice). */
export function openKnowhowEditor(item = {}, { onSaved } = {}) {
  const isNew = !item.id;
  const rec = { id: item.id || uid('kh'), type: item.type || 'resultat', title: item.title || '', content: item.content || '', chapter: item.chapter || '', exerciseId: item.exerciseId || null, createdAt: item.createdAt || Date.now() };
  const type = h('select', { class: 'input', id: 'kh-type' }, ...KNOW_TYPES.map((t) => h('option', { value: t.id, selected: t.id === rec.type || null }, t.label)));
  const title = h('input', { class: 'input', id: 'kh-title', value: rec.title, placeholder: 'Titre (ex. Inégalité de Cauchy-Schwarz)' });
  const content = h('textarea', { class: 'input', id: 'kh-content', rows: '6', placeholder: 'Contenu — formules avec $…$ (ex. $\\sum_{k=0}^n k = \\frac{n(n+1)}{2}$)' });
  content.value = rec.content;
  const chapters = [...new Set([...chapterNames(), ...PCSI_CHAPTERS])];
  const chapter = h('input', { class: 'input', id: 'kh-chapter', list: 'kh-chapters', value: rec.chapter, placeholder: 'Chapitre' });
  const dl = h('datalist', { id: 'kh-chapters' }, ...chapters.map((c) => h('option', { value: c })));
  const preview = h('div', { class: 'preview parchment' });
  const draw = () => { preview.textContent = content.value || 'Aperçu…'; renderMath(preview); };
  content.addEventListener('input', debounce(draw, 200));
  draw();
  const origin = rec.exerciseId ? getExercise(rec.exerciseId) : null;
  const sheet = openSheet({
    title: isNew ? 'Nouveau savoir-faire' : 'Modifier le savoir-faire',
    full: true,
    body: h('div', { class: 'form' },
      h('label', { class: 'field' }, h('span', null, 'Type'), type),
      h('label', { class: 'field' }, h('span', null, 'Titre'), title),
      h('label', { class: 'field' }, h('span', null, 'Contenu'), content),
      preview,
      h('label', { class: 'field' }, h('span', null, 'Chapitre'), chapter, dl),
      origin ? h('p', { class: 'muted small' }, `Exercice d’origine : ${origin.chapter} — exercice ${origin.number}`) : null,
    ),
    actions: [
      !isNew ? btn('Supprimer', { cls: 'btn-danger-ghost', icon: 'trash', onClick: async () => { if (await confirmDialog({ title: 'Supprimer ?', message: `« ${rec.title || 'Sans titre'} » sera supprimé.`, confirmLabel: 'Supprimer', danger: true })) { await db.delete('knowhow', rec.id); await reload(); sheet.close(); refresh(); toast('Savoir-faire supprimé.'); } } }) : null,
      btn('Enregistrer', {
        cls: 'btn-primary', icon: 'check', onClick: async () => {
          const out = { ...rec, type: type.value, title: title.value.trim(), content: content.value.trim(), chapter: chapter.value.trim() };
          if (!out.title && !out.content) { toast('Ajoutez un titre ou un contenu.'); return; }
          if (!out.title) out.title = out.content.slice(0, 40);
          await db.put('knowhow', out);
          if (out.chapter && !chapterNames().includes(out.chapter)) await db.put('chapters', { name: out.chapter, createdAt: Date.now() });
          await reload();
          sheet.close();
          onSaved?.(out);
          refresh();
          toast('Savoir-faire enregistré.');
        },
      }),
    ].filter(Boolean),
  });
  return sheet;
}

/** Écran Savoir-faire. */
export function renderKnowhow(root) {
  const filters = { q: '', type: '', chapter: '' };
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Rechercher une formule, une méthode…', 'aria-label': 'Rechercher', id: 'kh-search' });
  const typeChips = h('div', { class: 'chips-row', role: 'group', 'aria-label': 'Filtrer par type' });
  const chapterSel = h('select', { class: 'input', 'aria-label': 'Filtrer par chapitre', id: 'kh-filter-chapter' }, h('option', { value: '' }, 'Tous les chapitres'),
    ...[...new Set([...state.knowhow.map((k) => k.chapter).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'fr')).map((c) => h('option', { value: c }, c)));
  const list = h('div', { class: 'kh-list' });

  const drawChips = () => {
    clear(typeChips);
    for (const t of [{ id: '', label: 'Tout' }, ...KNOW_TYPES]) {
      typeChips.append(h('button', { class: `chip-btn ${filters.type === t.id ? 'on' : ''}`, type: 'button', onClick: () => { filters.type = t.id; drawChips(); drawList(); } }, t.label));
    }
  };
  const drawList = () => {
    clear(list);
    const q = filters.q.toLowerCase();
    const items = state.knowhow.filter((k) => (!filters.type || k.type === filters.type) && (!filters.chapter || k.chapter === filters.chapter) && (!q || `${k.title} ${k.content} ${k.chapter}`.toLowerCase().includes(q)));
    if (!state.knowhow.length) {
      list.append(emptyState({ title: 'Votre carnet est vide', text: 'Enregistrez ici les formules, théorèmes, méthodes et astuces à retenir. Après chaque exercice, RACINES vous proposera d’en ajouter un.', actions: [btn('Ajouter un savoir-faire', { cls: 'btn-primary', icon: 'plus', onClick: () => openKnowhowEditor() })] }));
      return;
    }
    if (!items.length) { list.append(h('p', { class: 'muted center' }, 'Aucun résultat.')); return; }
    for (const k of items) {
      const ex = k.exerciseId ? getExercise(k.exerciseId) : null;
      list.append(h('article', { class: 'kh-card card', onClick: () => openKnowhowEditor(k), role: 'button', tabindex: '0', 'aria-label': `Modifier : ${k.title}` },
        h('div', { class: 'kh-head' }, h('span', { class: `kh-type t-${k.type}` }, typeLabel(k.type)), k.chapter ? chip(k.chapter, 'chip-chapter') : null),
        h('h3', null, k.title),
        math(k.content, 'div', 'kh-content parchment'),
        h('div', { class: 'kh-foot muted small' }, ex ? `Exercice ${ex.number} · ` : '', fmtDay(new Date(k.createdAt).toISOString().slice(0, 10))),
      ));
    }
  };
  search.addEventListener('input', () => { filters.q = search.value.trim(); drawList(); });
  chapterSel.addEventListener('change', () => { filters.chapter = chapterSel.value; drawList(); });
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Savoir-faire'), btn('Ajouter', { cls: 'btn-primary btn-sm', icon: 'plus', onClick: () => openKnowhowEditor(), id: 'kh-add' })),
    h('div', { class: 'toolbar' }, search, chapterSel), typeChips, list);
  drawChips();
  drawList();
}
