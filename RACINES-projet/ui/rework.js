// Section « À retravailler » : exercices notés 1-2, 3 répétés, ou ajoutés à la main ; relance directe.
import { h, icon, btn, toast } from './dom.js';
import { state, reworkList, setRework } from '../js/state.js';
import { REWORK_REASONS } from '../js/exercise-engine.js';
import { exerciseRow, emptyState, openExercisePicker, sectionTitle } from './components.js';
import { startOne, startRework } from './actions.js';
import { go, refresh } from './nav.js';

export function renderRework(root) {
  const list = reworkList();
  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retour', onClick: () => go('#/home') }, icon('back')),
    h('h1', null, 'À retravailler'),
    btn('', { cls: 'btn-ghost btn-sm icon-only', icon: 'plus', id: 'rework-add', 'aria-label': 'Ajouter un exercice', onClick: () => openExercisePicker({ title: 'Ajouter à retravailler', exercises: state.exercises.filter((e) => !list.some((x) => x.e.id === e.id)), onPick: async (e) => { await setRework(e, true); refresh(); toast('Ajouté.'); }, emptyText: 'Tous les exercices y sont déjà.' }) })));
  root.append(h('p', { class: 'muted small' }, 'Les exercices notés 1 ou 2, ceux notés 3 plusieurs fois et ceux que vous ajoutez y arrivent. Ils en sortent après plusieurs réussites (4 ou 5) espacées d’au moins deux jours.'));
  if (!list.length) {
    root.append(emptyState({ title: 'Rien à retravailler', text: 'Parfait ! Les exercices difficiles apparaîtront ici automatiquement.' }));
    return;
  }
  root.append(btn(`Tout relancer (${list.length})`, { cls: 'btn-primary', icon: 'shuffle', id: 'rework-all', onClick: startRework }));
  root.append(sectionTitle('Exercices'));
  const box = h('div', { class: 'ex-list', id: 'rework-list' });
  for (const { e, reason } of list) {
    box.append(exerciseRow(e, {
      extra: h('span', { class: 'meta rw' }, icon('flag', 13), REWORK_REASONS[reason] || 'À retravailler'),
      onClick: () => startOne(e, 'rework'),
      actions: [
        h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Retirer de la liste', dataset: { remove: e.id }, onClick: async (ev) => { ev.stopPropagation(); await setRework(e, false); refresh(); toast('Retiré de la liste.'); } }, icon('close', 18)),
        h('button', { class: 'icon-btn play-btn', type: 'button', 'aria-label': `Lancer l’exercice ${e.number}`, dataset: { start: e.id }, onClick: (ev) => { ev.stopPropagation(); startOne(e, 'rework'); } }, icon('play', 18)),
      ],
    }));
  }
  root.append(box);
}
