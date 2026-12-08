// Importation d'un TD : fichiers (PDF / images / texte) ou texte collé → analyse (IA ou locale) → PRÉVISUALISATION et correction → enregistrement.
import { h, icon, btn, openSheet, confirmDialog, toast, clear, pickFiles } from './dom.js';
import { mathErrors } from '../js/math.js';
import { state, saveExercises, chapterNames, today } from '../js/state.js';
import { db } from '../js/database.js';
import { prepareFile, fileKind } from '../js/import-files.js';
import { getProvider, analyzeWithAI, analyzeLocally, errText } from '../js/ai-service.js';
import { refreshAutoWarnings, unresolvedWarnings, blankExercise, PCSI_CHAPTERS, normalizeExtraction } from '../js/exercise-model.js';
import { uid, fmtDay } from '../js/util.js';
import { exerciseRow } from './components.js';
import { openExerciseEditor } from './editor.js';
import { go, refresh } from './nav.js';

const LOCAL_HELP = `Chapitre : Suites numériques
Exercice 1 (20 min)
Soit $(u_n)$ la suite définie par $u_0=1$ et $u_{n+1}=\\sqrt{1+u_n}$.
1. Montrer que $\\forall n\\in\\mathbb N,\\ 1\\le u_n\\le 2$.
Résultat : $\\forall n\\in\\mathbb N,\\ 1\\le u_n\\le 2$
2. Étudier la monotonie.
a) Calculer $u_{n+1}^2-u_n^2$.
Admis : …`;

export function openImportFlow() {
  const S = { files: [], pasted: '', mode: null, docs: [], cancelled: false, error: '' };
  const provider = () => getProvider(state.settings);
  const aiReady = () => provider().ready && navigator.onLine !== false;
  S.mode = aiReady() ? 'ai' : 'local';
  const body = h('div', { class: 'import-flow' });
  let sheet;

  /* ---------- Étape 1 : source ---------- */
  function drawSource() {
    clear(body);
    const fileList = h('div', { class: 'file-list' }, S.files.map((f, i) => h('div', { class: 'file-row' }, icon(fileKind(f) === 'image' ? 'image' : 'file', 18), h('span', { class: 'ellipsis' }, f.name), h('small', { class: 'muted' }, `${Math.max(1, Math.round(f.size / 1024))} Ko`),
      h('button', { class: 'icon-btn small', type: 'button', 'aria-label': `Retirer ${f.name}`, onClick: () => { S.files.splice(i, 1); drawSource(); } }, icon('close', 16)))));
    const paste = h('textarea', { class: 'input', id: 'import-text', rows: '6', placeholder: 'Ou collez ici le texte d’un TD (formules en LaTeX : $…$)', spellcheck: 'false' });
    paste.value = S.pasted;
    paste.addEventListener('input', () => { S.pasted = paste.value; });
    const aiOk = aiReady();
    const modeBox = h('div', { class: 'mode-box' },
      h('label', { class: `mode ${S.mode === 'ai' ? 'on' : ''} ${aiOk ? '' : 'off'}` }, h('input', { type: 'radio', name: 'mode', value: 'ai', id: 'mode-ai', checked: S.mode === 'ai' || null, disabled: aiOk ? null : true, onChange: () => { S.mode = 'ai'; drawSource(); } }),
        h('div', null, h('b', null, 'Analyse par IA'), h('small', null, aiOk ? 'PDF, photos et texte : exercices, questions, chapitres et résultats extraits automatiquement.' : (provider().ready ? 'Indisponible hors-ligne.' : 'Non configurée (Réglages → Intelligence artificielle).')))),
      h('label', { class: `mode ${S.mode === 'local' ? 'on' : ''}` }, h('input', { type: 'radio', name: 'mode', value: 'local', id: 'mode-local', checked: S.mode === 'local' || null, onChange: () => { S.mode = 'local'; drawSource(); } }),
        h('div', null, h('b', null, 'Analyse locale (sans IA)'), h('small', null, 'Texte balisé uniquement (Exercice 1, 1., a)…). Fonctionne hors-ligne.'))));
    body.append(
      h('p', { class: 'muted small' }, 'Les énoncés sont recopiés tels quels, jamais reformulés. Vous vérifierez et corrigerez le résultat avant l’enregistrement.'),
      btn('Choisir des fichiers', { cls: 'btn-ghost', icon: 'upload', id: 'import-pick', onClick: async () => { const fs = await pickFiles({ accept: '.pdf,application/pdf,image/*,.txt,.md,.tex,.json,application/json,text/plain', multiple: true }); if (fs.length) { S.files.push(...fs); drawSource(); } } }),
      S.files.length ? fileList : h('p', { class: 'muted small' }, 'PDF, photo, texte, ou fichier d’exercices RACINES (.json).'),
      paste, modeBox,
      S.error ? h('div', { class: 'warn-box' }, icon('warn', 18), h('span', { id: 'import-error' }, S.error)) : null,
      S.mode === 'local' ? h('details', { class: 'help' }, h('summary', null, 'Format reconnu par l’analyse locale'), h('pre', { class: 'code' }, LOCAL_HELP)) : null,
      !provider().ready ? h('button', { class: 'link-btn', type: 'button', onClick: () => { sheet.close(); go('#/settings'); } }, 'Configurer l’IA dans les réglages') : null,
      btn('Analyser', { cls: 'btn-primary btn-lg', icon: 'sparkle', id: 'import-go', onClick: analyze }));
  }

  /* ---------- Étape 2 : analyse ---------- */
  /** Fichier « pack » RACINES (.json) : exercices déjà structurés, avec corrections, durées et chapitres → aucune IA nécessaire. */
  const parsePack = (text) => {
    try { const j = JSON.parse(text); return (j && (j.racines === 'exercise-pack' || Array.isArray(j.exercises))) ? j : null; } catch { return null; }
  };

  async function analyze() {
    S.error = '';
    const inputs = [...S.files.map((f) => ({ file: f })), ...(S.pasted.trim() ? [{ text: S.pasted }] : [])];
    if (!inputs.length) { S.error = 'Choisissez un fichier ou collez du texte.'; drawSource(); return; }
    for (const inp of inputs) {
      if (inp.file && /\.json$/i.test(inp.file.name)) { try { inp.pack = parsePack(await inp.file.text()); } catch { inp.pack = null; } if (!inp.pack) { S.error = `« ${inp.file.name} » n’est pas un fichier d’exercices RACINES valide.`; drawSource(); return; } }
      else if (inp.text) inp.pack = parsePack(inp.text);
    }
    if (S.mode === 'ai' && !aiReady() && !inputs.every((i) => i.pack)) { S.error = 'L’IA n’est pas disponible. Utilisez l’analyse locale ou configurez la passerelle.'; drawSource(); return; }
    const bar = h('i'); const msg = h('p', { class: 'muted', id: 'import-progress' }, 'Préparation…');
    clear(body); body.append(h('div', { class: 'busy' }, h('div', { class: 'spinner' }), h('div', { class: 'progress' }, bar), msg, btn('Annuler', { cls: 'btn-ghost', onClick: () => { S.cancelled = true; drawSource(); } })));
    S.cancelled = false; S.docs = [];
    const setP = (p) => { if (S.cancelled) return; msg.textContent = p.message || ''; if (p.total) bar.style.width = `${Math.round((p.step / p.total) * 100)}%`; };
    try {
      for (const [i, inp] of inputs.entries()) {
        if (S.cancelled) return;
        if (inp.pack) {
          const docId = uid('doc');
          const name = inp.pack.source || (inp.file ? inp.file.name.replace(/\.json$/i, '') : `Pack — ${fmtDay(today())}`);
          const res = normalizeExtraction(inp.pack, { docName: name, docId });
          for (const e of res.exercises) refreshAutoWarnings(e, mathErrors);
          S.docs.push({ docId, name, kind: 'pack', pageCount: 0, items: [], exercises: res.exercises, warnings: [] });
          continue;
        }
        const prepared = inp.file ? await prepareFile(inp.file, { onProgress: setP }) : { name: `Texte collé — ${fmtDay(today())}`, kind: 'text', items: [{ kind: 'text', text: inp.text }], rawText: inp.text, pageCount: 1, warnings: [] };
        if (S.cancelled) return;
        const docId = uid('doc');
        let res;
        if (S.mode === 'ai') res = await analyzeWithAI({ provider: provider(), prepared, knownChapters: chapterNames(), docId, onProgress: setP });
        else {
          if (prepared.kind === 'image') throw new Error(`« ${prepared.name} » est une image : l’analyse locale ne lit pas les images. Utilisez l’IA.`);
          if (!String(prepared.rawText || '').trim()) throw new Error(`« ${prepared.name} » ne contient pas de texte exploitable (PDF scanné ?). Utilisez l’IA.`);
          res = analyzeLocally({ prepared, docId });
          if (prepared.kind === 'pdf') res.documentWarnings = [...(res.documentWarnings || []), 'Texte extrait d’un PDF : les formules ne sont pas converties en LaTeX. Vérifiez chaque énoncé avec la page d’origine.'];
        }
        for (const e of res.exercises) refreshAutoWarnings(e, mathErrors);
        S.docs.push({ docId, name: prepared.name, kind: prepared.kind, pageCount: prepared.pageCount, items: prepared.items, exercises: res.exercises, warnings: [...(prepared.warnings || []), ...(res.documentWarnings || [])] });
      }
      drawPreview();
    } catch (e) {
      if (S.cancelled) return;
      S.error = errText(e?.message ?? e) || 'Échec de l’analyse.';
      drawSource();
    }
  }

  /* ---------- Étape 3 : prévisualisation et correction ---------- */
  /** Points réellement douteux (formule illisible, doute de l’IA) : un chapitre manquant ou un format local ne bloque jamais l’enregistrement. */
  const blocking = (e) => unresolvedWarnings(e).filter((w) => w.where !== 'chapitre' && w.source !== 'local');
  const allChapters = () => [...new Set([...chapterNames(), ...PCSI_CHAPTERS])];
  const setDocChapter = (d, chap) => { for (const e of d.exercises) { e.chapter = chap; for (const w of e.warnings || []) if (w.where === 'chapitre') w.resolved = true; } };
  const pageImage = (doc) => (pg) => doc.items.find((it) => it.kind === 'image' && String(it.page) === String(pg))?.preview || null;

  function drawPreview() {
    clear(body);
    const total = S.docs.reduce((n, d) => n + d.exercises.length, 0);
    const open = S.docs.reduce((n, d) => n + d.exercises.reduce((m, e) => m + blocking(e).length, 0), 0);
    body.append(h('div', { class: 'preview-head card-stone' }, icon('eye', 22),
      h('div', null, h('b', { id: 'preview-count' }, `${total} exercice${total > 1 ? 's' : ''} détecté${total > 1 ? 's' : ''}`), h('p', { class: 'muted small' }, 'Rien n’est enregistré tant que vous n’avez pas validé. Touchez un exercice pour le corriger.'))));
    if (open) body.append(h('div', { class: 'warn-box' }, icon('warn', 18), h('span', { id: 'preview-warnings' }, `${open} point${open > 1 ? 's' : ''} à vérifier (formule illisible, doute de l’IA…). Ouvrez les exercices marqués « À vérifier ».`)));
    for (const d of S.docs) {
      for (const w of d.warnings) body.append(h('div', { class: 'warn-box inline' }, icon('warn', 18), h('span', null, w)));
      body.append(h('h3', { class: 'group-title' }, d.name, h('small', { class: 'muted' }, d.pageCount > 1 ? ` · ${d.pageCount} pages` : '')));
      if (d.exercises.length) {
        const sel = h('select', { class: 'input', id: 'doc-chapter', 'aria-label': 'Chapitre de tout le document' },
          h('option', { value: '' }, 'Chapitre de tout le TD : choisir…'), allChapters().map((c) => h('option', { value: c }, c)));
        sel.addEventListener('change', () => { if (sel.value) { setDocChapter(d, sel.value); drawPreview(); } });
        body.append(h('label', { class: 'field doc-chapter' }, h('span', { class: 'muted small' }, 'Tous les exercices de ce TD portent sur un seul chapitre ? Un choix suffit :'), sel));
      }
      if (!d.exercises.length) body.append(h('p', { class: 'muted' }, 'Aucun exercice détecté dans ce document. Ajoutez-les manuellement ou changez de mode d’analyse.'));
      d.exercises.forEach((e, i) => {
        body.append(exerciseRow(e, {
          onClick: () => openExerciseEditor(e, { title: `Vérifier — exercice ${e.number}`, pageImage: pageImage(d), saveLabel: 'Valider les corrections', onSave: (x) => { d.exercises[i] = x; drawPreview(); }, onDelete: (x) => { d.exercises.splice(i, 1); drawPreview(); } }),
          actions: [h('button', { class: 'icon-btn small danger', type: 'button', 'aria-label': `Retirer l’exercice ${e.number}`, onClick: (ev) => { ev.stopPropagation(); d.exercises.splice(i, 1); drawPreview(); } }, icon('trash', 18))],
        }));
      });
      body.append(btn('Ajouter un exercice à ce document', { cls: 'btn-ghost btn-sm', icon: 'plus', onClick: () => openExerciseEditor(blankExercise({ docId: d.docId, number: String(d.exercises.length + 1), source: { docName: d.name, page: null } }), { isNew: true, onSave: (x) => { d.exercises.push(x); drawPreview(); } }) }));
    }
    body.append(h('div', { class: 'preview-actions' },
      btn('Recommencer', { cls: 'btn-ghost', icon: 'back', onClick: () => { S.docs = []; drawSource(); } }),
      btn(`Enregistrer ${total} exercice${total > 1 ? 's' : ''}`, { cls: 'btn-primary', icon: 'check', id: 'import-save', disabled: total ? null : true, onClick: save })));
  }

  async function save() {
    const all = S.docs.flatMap((d) => d.exercises);
    if (!all.length) return;
    const open = all.reduce((n, e) => n + blocking(e).length, 0);
    if (open && !(await confirmDialog({ title: 'Points non vérifiés', message: `${open} point${open > 1 ? 's' : ''} signalé${open > 1 ? 's' : ''} (formule illisible, doute…) n’${open > 1 ? 'ont' : 'a'} pas été marqué${open > 1 ? 's' : ''} comme vérifié${open > 1 ? 's' : ''}. Enregistrer quand même ? Les exercices resteront marqués « À vérifier ».`, confirmLabel: 'Enregistrer quand même', cancelLabel: 'Revenir' }))) return;
    const dup = S.docs.filter((d) => state.documents.some((x) => x.name === d.name));
    if (dup.length && !(await confirmDialog({ title: 'Document déjà importé ?', message: `Un document nommé « ${dup[0].name} » existe déjà. Ajouter ces exercices en plus ?`, confirmLabel: 'Ajouter quand même' }))) return;
    for (const d of S.docs) {
      for (const e of d.exercises) { e.docId = d.docId; e.source = { ...(e.source || {}), docName: d.name }; }
      await db.put('documents', { id: d.docId, name: d.name, kind: d.kind, createdAt: Date.now(), pages: d.pageCount, exerciseCount: d.exercises.length });
    }
    await saveExercises(all);
    sheet.close();
    toast(`${all.length} exercice${all.length > 1 ? 's' : ''} ajouté${all.length > 1 ? 's' : ''} à la bibliothèque.`);
    go('#/library'); refresh();
  }

  drawSource();
  sheet = openSheet({ title: 'Importer un TD', full: true, cls: 'sheet-import', body });
  return sheet;
}
