// Éditeur d'exercice : modifier, supprimer, ajouter des questions ; contrôle de fidélité (formules, avertissements à vérifier).
import { h, icon, btn, openSheet, clear, confirmDialog, toast } from './dom.js';
import { renderMath, mathErrors } from '../js/math.js';
import { chapterNames } from '../js/state.js';
import { blankQuestion, refreshAutoWarnings, validateExercise, QUESTION_KINDS, PCSI_CHAPTERS, DEFAULT_CHAPTER } from '../js/exercise-model.js';
import { debounce } from './dom.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

/** Zone de texte avec aperçu LaTeX en direct. */
function mathField({ label, value, onInput, rows = 3, placeholder = '', id, hint }) {
  const ta = h('textarea', { class: 'input mathfield', rows: String(rows), placeholder, id, spellcheck: 'false', autocapitalize: 'off' });
  ta.value = value || '';
  const prev = h('div', { class: 'mf-preview parchment' });
  const draw = () => {
    const t = ta.value;
    prev.hidden = !t.trim();
    prev.textContent = t;
    if (t.includes('$') || t.includes('\\')) renderMath(prev);
  };
  const lazy = debounce(draw, 180);
  ta.addEventListener('input', () => { onInput(ta.value); lazy(); });
  draw();
  return h('div', { class: 'field' }, label ? h('span', null, label) : null, hint ? h('small', { class: 'muted' }, hint) : null, ta, prev);
}

/**
 * @param exercise  exercice à modifier (copié : rien n'est changé tant qu'on n'enregistre pas)
 * @param opts      { title, isNew, onSave(ex), onDelete(ex), pageImage: (page)=>dataUrl|null, saveLabel }
 */
export function openExerciseEditor(exercise, opts = {}) {
  const ex = clone(exercise);
  if (!ex.questions?.length) ex.questions = [blankQuestion('1')];
  ex.warnings ||= [];
  const root = h('div', { class: 'form editor' });
  const questionsBox = h('div', { class: 'q-edit-list' });
  const givenBox = h('div', { class: 'given-edit-list' });
  const warnBox = h('div', { class: 'warn-box' });

  const chapters = [...new Set([...chapterNames(), ...PCSI_CHAPTERS])];
  const chapterIn = h('input', { class: 'input', id: 'ed-chapter', list: 'ed-chapters', value: ex.chapter === DEFAULT_CHAPTER ? '' : ex.chapter, placeholder: 'Ex. Suites numériques', autocomplete: 'off' });
  chapterIn.addEventListener('input', () => { ex.chapter = chapterIn.value.trim() || DEFAULT_CHAPTER; });
  const dl = h('datalist', { id: 'ed-chapters' }, ...chapters.map((c) => h('option', { value: c })));
  const numberIn = h('input', { class: 'input', id: 'ed-number', value: ex.number, inputmode: 'text', placeholder: '1' });
  numberIn.addEventListener('input', () => { ex.number = numberIn.value.trim(); });
  const titleIn = h('input', { class: 'input', id: 'ed-title', value: ex.title || '', placeholder: 'Optionnel' });
  titleIn.addEventListener('input', () => { ex.title = titleIn.value.trim(); });
  const minIn = h('input', { class: 'input', id: 'ed-minutes', type: 'number', min: '1', max: '240', inputmode: 'numeric', value: ex.advisedMinutes || '', placeholder: '—' });
  minIn.addEventListener('input', () => { const v = parseInt(minIn.value, 10); ex.advisedMinutes = Number.isFinite(v) && v > 0 ? v : null; });

  const refreshWarnings = () => {
    refreshAutoWarnings(ex, mathErrors);
    drawWarnings();
  };
  const lazyRefresh = debounce(refreshWarnings, 400);

  function drawWarnings() {
    clear(warnBox);
    const list = ex.warnings || [];
    if (!list.length) { warnBox.hidden = true; return; }
    warnBox.hidden = false;
    const open = list.filter((w) => !w.resolved).length;
    warnBox.append(h('h3', { class: 'warn-title' }, icon('warn', 18), open ? `${open} point${open > 1 ? 's' : ''} à vérifier` : 'Tout est vérifié'));
    list.forEach((w) => {
      const cb = h('input', { type: 'checkbox', checked: w.resolved || null, 'aria-label': 'Marquer comme vérifié' });
      cb.addEventListener('change', () => { w.resolved = cb.checked; drawWarnings(); });
      warnBox.append(h('label', { class: `warn-item ${w.resolved ? 'ok' : ''}` }, cb,
        h('span', null, h('b', null, w.where), ' — ', w.message, w.source === 'ia' ? h('em', { class: 'muted' }, ' (signalé par l’IA)') : null)));
    });
    const pg = ex.source?.page;
    const img = pg && opts.pageImage?.(pg);
    if (img) warnBox.append(btn(`Voir la page ${pg} du document`, { cls: 'btn-ghost btn-sm', icon: 'image', onClick: () => showPage(pg, img) }));
  }

  function showPage(pg, src) {
    openSheet({ title: `Document d’origine — page ${pg}`, full: true, cls: 'sheet-page', body: h('div', { class: 'page-view' }, h('img', { src, alt: `Page ${pg} du document d’origine` })) });
  }

  function drawGiven() {
    clear(givenBox);
    (ex.given ||= []).forEach((g, i) => {
      givenBox.append(h('div', { class: 'given-edit' },
        mathField({ value: g, rows: 2, onInput: (v) => { ex.given[i] = v; lazyRefresh(); }, placeholder: 'Résultat admis ou rappelé par l’énoncé' }),
        h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Retirer ce résultat admis', onClick: () => { ex.given.splice(i, 1); drawGiven(); lazyRefresh(); } }, icon('trash', 18))));
    });
    givenBox.append(btn('Ajouter un résultat admis', { cls: 'btn-ghost btn-sm', icon: 'plus', onClick: () => { ex.given.push(''); drawGiven(); } }));
  }

  function drawQuestions() {
    clear(questionsBox);
    ex.questions.forEach((q, i) => {
      const kind = h('select', { class: 'input', 'aria-label': 'Type de question' }, ...QUESTION_KINDS.map((k) => h('option', { value: k, selected: k === (q.kind || '') || null }, k || 'Type : libre')));
      kind.addEventListener('change', () => { q.kind = kind.value; });
      const label = h('input', { class: 'input q-label', value: q.label, 'aria-label': 'Numéro de la question', placeholder: String(i + 1) });
      label.addEventListener('input', () => { q.label = label.value.trim(); });
      const ctx = q.context ? mathField({ label: 'Contexte (énoncé de la question parente)', value: q.context, rows: 2, onInput: (v) => { q.context = v; lazyRefresh(); } }) : null;
      questionsBox.append(h('section', { class: 'q-edit card-lite', dataset: { q: String(i) } },
        h('div', { class: 'q-edit-head' },
          h('b', null, `Question`), label, kind,
          h('div', { class: 'q-edit-tools' },
            h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Monter', disabled: i === 0 || null, onClick: () => { [ex.questions[i - 1], ex.questions[i]] = [ex.questions[i], ex.questions[i - 1]]; drawQuestions(); } }, icon('up', 18)),
            h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Descendre', disabled: i === ex.questions.length - 1 || null, onClick: () => { [ex.questions[i + 1], ex.questions[i]] = [ex.questions[i], ex.questions[i + 1]]; drawQuestions(); } }, icon('down', 18)),
            h('button', { class: 'icon-btn small danger', type: 'button', 'aria-label': 'Supprimer la question', onClick: () => { if (ex.questions.length === 1) { toast('Il faut au moins une question.'); return; } ex.questions.splice(i, 1); drawQuestions(); lazyRefresh(); } }, icon('trash', 18)))),
        ctx,
        mathField({ label: 'Énoncé', value: q.text, rows: 3, onInput: (v) => { q.text = v; lazyRefresh(); }, placeholder: 'Énoncé exact de la question (formules entre $…$)' }),
        mathField({ label: 'Résultat établi (ajouté au bloc « Résultats déjà démontrés » une fois la question terminée)', value: q.result, rows: 2, onInput: (v) => { q.result = v; lazyRefresh(); }, placeholder: 'Ex. $\\forall n\\in\\mathbb N,\\ u_n\\le 2$' }),
        mathField({ label: 'Correction (facultatif — masquée pendant l’exercice, consultable ensuite)', value: q.correction || '', rows: 3, onInput: (v) => { q.correction = v; }, placeholder: 'Corrigé de cette question : texte et formules entre $…$' }),
        !q.context ? h('button', { class: 'link-btn', type: 'button', onClick: () => { q.context = ' '; drawQuestions(); } }, '+ Ajouter un contexte (sous-question)') : null,
      ));
    });
    questionsBox.append(btn('Ajouter une question', { cls: 'btn-ghost', icon: 'plus', id: 'ed-add-q', onClick: () => {
      const n = ex.questions.length + 1;
      ex.questions.push(blankQuestion(String(n)));
      drawQuestions();
      questionsBox.lastElementChild.previousElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } }));
  }

  root.append(
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', null, 'Chapitre'), chapterIn, dl),
      h('label', { class: 'field' }, h('span', null, 'N° d’exercice'), numberIn)),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', null, 'Titre'), titleIn),
      h('label', { class: 'field' }, h('span', null, 'Temps conseillé (min)'), minIn)),
    mathField({ label: 'Consigne générale', value: ex.instruction, rows: 4, id: 'ed-instruction', onInput: (v) => { ex.instruction = v; lazyRefresh(); }, placeholder: 'Énoncé commun à toutes les questions' }),
    h('div', { class: 'field' }, h('span', null, 'Résultats admis / rappelés par l’énoncé'), givenBox),
    warnBox,
    h('h3', { class: 'group-title' }, 'Questions'),
    questionsBox,
    h('p', { class: 'muted small' }, ex.source?.docName ? `Document d’origine : ${ex.source.docName}${ex.source.page ? `, page ${ex.source.page}` : ''}` : ''),
  );
  drawGiven();
  drawQuestions();
  refreshWarnings();

  const save = async () => {
    refreshAutoWarnings(ex, mathErrors);
    const errs = validateExercise(ex);
    if (errs.length) { toast(errs[0]); return; }
    ex.questions.forEach((q, i) => { if (!q.label) q.label = String(i + 1); if (q.context && !q.context.trim()) q.context = ''; });
    await opts.onSave?.(ex);
    sheet.close();
  };

  const sheet = openSheet({
    title: opts.title || (opts.isNew ? 'Nouvel exercice' : `Exercice ${ex.number || ''}`.trim()),
    full: true,
    cls: 'sheet-editor',
    body: root,
    actions: [
      opts.onDelete ? btn('Supprimer', { cls: 'btn-danger-ghost', icon: 'trash', onClick: async () => {
        if (await confirmDialog({ title: 'Supprimer cet exercice ?', message: 'L’exercice sera retiré de la bibliothèque. Vos notes passées restent dans les statistiques.', confirmLabel: 'Supprimer', danger: true })) { await opts.onDelete(exercise); sheet.close(); }
      } }) : null,
      btn(opts.saveLabel || 'Enregistrer', { cls: 'btn-primary', icon: 'check', id: 'ed-save', onClick: save }),
    ].filter(Boolean),
  });
  return sheet;
}
