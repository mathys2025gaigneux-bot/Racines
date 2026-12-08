// Analyse locale (sans IA) d'un texte structuré. Utile hors-ligne et pour les TD déjà bien balisés.
//
// Format reconnu :
//   Chapitre : Suites numériques           (optionnel, valable pour les exercices suivants)
//   Exercice 3 (20 min)                    (ou « Exo 3 », « Problème 3 » ; durée optionnelle)
//   Consigne : ...                         (ou simplement le texte avant la première question)
//   1. Montrer que ...                     (ou « 1) », « Question 1 »)
//   a) ...                                 (sous-question de la question courante)
//   Résultat : ...                         (résultat établi par la question qui précède)
//   Admis : ...                            (résultat fourni par l'énoncé)
//   Temps conseillé : 25 min               (ou « Durée : 25 min »)

import { normalizeExtraction } from './exercise-model.js';

const RE_CHAPTER = /^\s*(?:chapitre|chap\.?|thème)\s*[:\-–]\s*(.+?)\s*$/i;
const RE_EXO = /^\s*(?:exercice|exo|problème|probleme)\s*(\d+[a-z]?)\s*(?:[:.\-–]\s*)?(.*)$/i;
const RE_TIME_INLINE = /\(?\s*(\d{1,3})\s*(?:min|minutes|mn)\s*\)?/i;
const RE_TIME_LINE = /^\s*(?:temps conseillé|durée|duree|temps)\s*[:\-–]\s*(\d{1,3})\s*(?:min|minutes|mn)?\s*$/i;
const RE_Q = /^\s*(?:question\s+|q\s*)?(\d{1,2})\s*(?:[.)°]\s+|[.)°](?=\D)|\s[-–]\s+)(.*\S.*)$/i;
const RE_SUB = /^\s*([a-h])\s*[.)°]\s+(.*)$/i;
const RE_RESULT = /^\s*(?:résultat|resultat|donc|on obtient)\s*[:\-–]\s*(.+)$/i;
const RE_GIVEN = /^\s*(?:admis|donné|donne|on admet)\s*[:\-–]\s*(.+)$/i;
const RE_CONSIGNE = /^\s*(?:consigne|énoncé|enonce)\s*[:\-–]\s*(.*)$/i;

export function parseTextToExercises(text, { docName = 'Texte collé', docId = null } = {}) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let chapter = '';
  const raws = [];
  let cur = null;
  let target = null; // dernier champ de texte auquel on peut ajouter des lignes de continuation

  const push = () => { if (cur) raws.push(cur); cur = null; target = null; };

  for (const line of lines) {
    const t = line.trim();
    if (!t) { continue; }
    let m;
    if ((m = t.match(RE_CHAPTER))) {
      if (cur) cur.chapterFromHeader = cur.chapterFromHeader || null;
      chapter = m[1];
      continue;
    }
    if ((m = t.match(RE_EXO))) {
      push();
      cur = { number: m[1], chapter, instruction: '', questions: [], given: [], advisedMinutes: null, warnings: [] };
      const rest = m[2];
      const tm = rest.match(RE_TIME_INLINE);
      if (tm) { cur.advisedMinutes = Number(tm[1]); }
      const clean = rest.replace(RE_TIME_INLINE, '').replace(/^[\s:.\-–]+|[\s:.\-–]+$/g, '');
      if (clean) { cur.title = clean; }
      target = null;
      continue;
    }
    if (!cur) continue;
    if ((m = t.match(RE_TIME_LINE))) { cur.advisedMinutes = Number(m[1]); continue; }
    if ((m = t.match(RE_CONSIGNE))) { cur.instruction = m[1]; target = { obj: cur, key: 'instruction' }; continue; }
    if ((m = t.match(RE_GIVEN))) { cur.given.push(m[1]); target = { arr: cur.given }; continue; }
    if ((m = t.match(RE_RESULT))) {
      const q = cur.questions[cur.questions.length - 1];
      if (q) { const sub = q.subquestions?.[q.subquestions.length - 1]; (sub || q).result = m[1]; target = { obj: sub || q, key: 'result' }; }
      continue;
    }
    if ((m = t.match(RE_Q))) {
      const q = { label: m[1], text: m[2], subquestions: [] };
      cur.questions.push(q);
      target = { obj: q, key: 'text' };
      continue;
    }
    if ((m = t.match(RE_SUB)) && cur.questions.length) {
      const q = cur.questions[cur.questions.length - 1];
      const s = { label: m[1].toLowerCase(), text: m[2] };
      q.subquestions.push(s);
      target = { obj: s, key: 'text' };
      continue;
    }
    // ligne de continuation
    if (target?.arr) target.arr[target.arr.length - 1] += ' ' + t;
    else if (target?.obj) target.obj[target.key] = (target.obj[target.key] ? target.obj[target.key] + ' ' : '') + t;
    else cur.instruction = (cur.instruction ? cur.instruction + ' ' : '') + t, target = { obj: cur, key: 'instruction' };
  }
  push();

  // Si l'exercice n'a qu'une consigne sans question numérotée : la consigne devient l'unique question.
  for (const r of raws) {
    if (!r.questions.length && r.instruction) {
      r.questions = [{ label: '1', text: r.instruction }];
      r.instruction = '';
      r.warnings.push('Aucune question numérotée détectée : la consigne a été utilisée comme question unique.');
    }
    if (!r.chapter) r.warnings.push({ where: 'chapitre', message: 'Chapitre non précisé : à renseigner.' });
  }
  const res = normalizeExtraction({ exercises: raws }, { docName, docId });
  res.exercises.forEach((e) => e.warnings.forEach((w) => { if (w.source === 'ia') w.source = 'local'; }));
  if (!res.exercises.length) res.documentWarnings.push('Aucun exercice reconnu. Utilisez des titres du type « Exercice 1 » (voir l’aide du format).');
  return res;
}
