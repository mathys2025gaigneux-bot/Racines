// Modèle de données des exercices : création, normalisation (sortie IA / parseur local), contrôles de fidélité.
// Module pur.

import { uid } from './util.js';

export const DEFAULT_CHAPTER = 'Non classé';

export const PCSI_CHAPTERS = [
  'Logique et raisonnement', 'Ensembles et applications', 'Nombres complexes', 'Calculs algébriques (sommes, produits)',
  'Fonctions usuelles', 'Équations différentielles', 'Calcul de primitives et intégrales', 'Suites numériques',
  'Limites et continuité', 'Dérivation', 'Développements limités', 'Arithmétique', 'Polynômes', 'Matrices et systèmes linéaires',
  'Espaces vectoriels', 'Applications linéaires', 'Dénombrement', 'Probabilités', 'Séries numériques', 'Intégration', 'Géométrie',
];

export const QUESTION_KINDS = ['', 'démonstration', 'calcul', 'application'];

export function blankQuestion(label = '') {
  return { id: uid('q'), label, text: '', result: '', kind: '', context: '', correction: '' };
}

export function blankExercise(partial = {}) {
  return {
    id: uid('ex'),
    docId: null,
    number: '',
    title: '',
    chapter: DEFAULT_CHAPTER,
    instruction: '',
    given: [],
    questions: [blankQuestion('1')],
    advisedMinutes: null,
    source: { docName: 'Saisie manuelle', page: null },
    warnings: [],
    reworkEvents: [],
    createdAt: Date.now(),
    ...partial,
  };
}

const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

/* ---------- Contrôles de fidélité LaTeX ---------- */

/** Détecte des problèmes évidents dans une chaîne mêlant texte et LaTeX ($…$, $$…$$). */
export function checkLatex(text) {
  const issues = [];
  const t = String(text || '');
  if (!t) return issues;
  const noEsc = t.replace(/\\\$/g, '');
  const dollars = (noEsc.match(/\$/g) || []).length;
  if (dollars % 2 === 1) issues.push('Formule non refermée (nombre impair de « $ »).');
  const noDollarEsc = t.replace(/\\[{}]/g, '');
  let depth = 0, bad = false;
  for (const ch of noDollarEsc) {
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth < 0) bad = true; }
  }
  if (depth !== 0 || bad) issues.push('Accolades { } non équilibrées.');
  if (/\?\?\?|\[illisible|\[\?\]|�/i.test(t)) issues.push('Passage marqué illisible ou caractère inconnu.');
  return issues;
}

/** Texte complet d'un exercice, utile pour contrôle global. */
export function exerciseFields(ex) {
  const fields = [['consigne', ex.instruction]];
  (ex.given || []).forEach((g, i) => fields.push([`résultat donné ${i + 1}`, g]));
  (ex.questions || []).forEach((q) => {
    fields.push([`question ${q.label || '?'}`, q.text]);
    if (q.result) fields.push([`résultat de la question ${q.label || '?'}`, q.result]);
    if (q.context) fields.push([`contexte de la question ${q.label || '?'}`, q.context]);
  });
  return fields;
}

/** Recalcule les avertissements automatiques (en conservant l'état « vérifié » d'un même message). */
export function refreshAutoWarnings(ex, extraChecker = null) {
  const prev = new Map((ex.warnings || []).map((w) => [`${w.where}|${w.message}`, w]));
  const manual = (ex.warnings || []).filter((w) => w.source !== 'auto');
  const auto = [];
  for (const [where, text] of exerciseFields(ex)) {
    const issues = [...checkLatex(text), ...(extraChecker ? extraChecker(text) : [])];
    for (const message of issues) {
      const old = prev.get(`${where}|${message}`);
      auto.push({ where, message, source: 'auto', resolved: old?.resolved || false });
    }
  }
  ex.warnings = [...manual, ...auto];
  return ex;
}

export const unresolvedWarnings = (ex) => (ex.warnings || []).filter((w) => !w.resolved);

/* ---------- Normalisation de la sortie IA ---------- */

function normQuestion(q, label, context = '', forceLabel = false) {
  return {
    id: uid('q'),
    label: forceLabel ? label : str(q.label) || label,
    text: str(q.text ?? q.statement),
    result: str(q.result ?? q.intermediateResult),
    kind: ['démonstration', 'calcul', 'application'].includes(str(q.kind)) ? str(q.kind) : '',
    context: str(q.context) || context,
    correction: str(q.correction),
  };
}

/**
 * Transforme le JSON renvoyé par l'IA en exercices RACINES.
 * Aplatit les sous-questions : « 2 » avec sous-questions a), b) → deux questions « 2.a », « 2.b » dont le contexte est l'énoncé de « 2 ».
 */
export function normalizeExtraction(raw, { docName = 'Document', docId = null } = {}) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.exercises) ? raw.exercises : [];
  const docWarnings = (Array.isArray(raw?.documentWarnings) ? raw.documentWarnings : []).map(str).filter(Boolean);
  const exercises = list.map((r, idx) => {
    const questions = [];
    (Array.isArray(r.questions) ? r.questions : []).forEach((q, qi) => {
      const label = str(q.label) || String(qi + 1);
      const subs = Array.isArray(q.subquestions) ? q.subquestions : Array.isArray(q.subs) ? q.subs : [];
      if (subs.length) {
        subs.forEach((s, si) => {
          const sl = (str(s.label) || String.fromCharCode(97 + si)).replace(/[.)]$/, '');
          const full = sl.startsWith(label + '.') ? sl : `${label}.${sl}`;
          questions.push(normQuestion(s, full, str(q.text), true));
          if (q.uncertain || s.uncertain) questions[questions.length - 1]._uncertain = true;
        });
      } else {
        questions.push(normQuestion(q, label));
        if (q.uncertain) questions[questions.length - 1]._uncertain = true;
      }
    });
    const warnings = (Array.isArray(r.warnings) ? r.warnings : []).map((w) =>
      typeof w === 'string'
        ? { where: 'exercice', message: w, source: 'ia', resolved: false }
        : { where: str(w.where) || 'exercice', message: str(w.message), source: 'ia', resolved: false },
    ).filter((w) => w.message);
    for (const q of questions) {
      if (q._uncertain) warnings.push({ where: `question ${q.label}`, message: 'L’IA signale un doute sur cet énoncé : à vérifier avec le document.', source: 'ia', resolved: false });
      delete q._uncertain;
    }
    const mins = Number(r.adviceMinutes ?? r.advisedMinutes ?? r.minutes);
    const ex = blankExercise({
      docId,
      number: str(r.number) || String(idx + 1),
      title: str(r.title),
      chapter: str(r.chapter) || DEFAULT_CHAPTER,
      instruction: str(r.instruction ?? r.consigne),
      given: (Array.isArray(r.given) ? r.given : []).map(str).filter(Boolean),
      questions: questions.length ? questions : [blankQuestion('1')],
      advisedMinutes: Number.isFinite(mins) && mins > 0 ? Math.round(mins) : null,
      source: { docName, page: r.page != null ? str(r.page) : null },
      warnings,
    });
    if (!questions.length) ex.warnings.push({ where: 'exercice', message: 'Aucune question détectée : à compléter manuellement.', source: 'ia', resolved: false });
    return ex;
  });
  return { exercises, documentWarnings: docWarnings };
}

/** Validation d'un exercice avant enregistrement (retourne la liste des problèmes bloquants). */
export function validateExercise(ex) {
  const errs = [];
  if (!str(ex.chapter)) errs.push('Chapitre manquant.');
  if (!str(ex.instruction) && !(ex.questions || []).some((q) => str(q.text))) errs.push('Exercice vide : ajoutez une consigne ou une question.');
  if (!(ex.questions || []).length) errs.push('Au moins une question est nécessaire.');
  return errs;
}
