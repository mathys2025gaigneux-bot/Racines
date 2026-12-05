import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTextToExercises } from '../js/local-parser.js';
import { normalizeExtraction, checkLatex, refreshAutoWarnings } from '../js/exercise-model.js';

const TD = `
Chapitre : Suites numériques

Exercice 1 (20 min)
Soit $(u_n)$ la suite définie par $u_0=1$ et $u_{n+1}=\\sqrt{1+u_n}$.
1. Montrer que $\\forall n\\in\\mathbb N,\\ 1\\le u_n\\le 2$.
Résultat : $\\forall n\\in\\mathbb N,\\ 1\\le u_n\\le 2$
2. Étudier la monotonie de $(u_n)$.
a) Calculer $u_{n+1}^2-u_n^2$.
b) En déduire le signe de $u_{n+1}-u_n$.
Admis : $x^2-x-1$ est positif hors des racines.

Chapitre : Nombres complexes
Exo 2
Temps conseillé : 15 min
Résoudre dans $\\mathbb C$ l'équation $z^2+z+1=0$.
`;

test('parseur local : exercices, chapitres, temps, questions, sous-questions, résultats', () => {
  const { exercises } = parseTextToExercises(TD, { docName: 'TD1.txt' });
  assert.equal(exercises.length, 2);
  const [e1, e2] = exercises;
  assert.equal(e1.chapter, 'Suites numériques');
  assert.equal(e1.number, '1');
  assert.equal(e1.advisedMinutes, 20);
  assert.match(e1.instruction, /Soit \$\(u_n\)\$/);
  assert.equal(e1.questions.length, 3); // Q1, Q2.a, Q2.b
  assert.equal(e1.questions[0].result, '$\\forall n\\in\\mathbb N,\\ 1\\le u_n\\le 2$');
  assert.equal(e1.questions[1].label, '2.a');
  assert.match(e1.questions[1].context, /monotonie/);
  assert.equal(e1.given.length, 1);
  assert.equal(e2.chapter, 'Nombres complexes');
  assert.equal(e2.advisedMinutes, 15);
  assert.equal(e2.questions.length, 1);
  assert.ok(e2.warnings.length >= 1, 'consigne utilisée comme question');
  assert.equal(e1.source.docName, 'TD1.txt');
});

test('parseur local : aucun exercice → message', () => {
  const r = parseTextToExercises('du texte sans structure');
  assert.equal(r.exercises.length, 0);
  assert.ok(r.documentWarnings.length);
});

test('normalisation IA : sous-questions aplaties, doutes → avertissements, temps', () => {
  const raw = {
    exercises: [{
      number: '4', chapter: 'Algèbre', instruction: 'Soit $E$ un ev.', adviceMinutes: 25, page: 3,
      questions: [
        { label: '1', text: 'Montrer que $F$ est un sev.', result: '$F$ est un sev', kind: 'démonstration' },
        { label: '2', text: 'On pose $G=\\{x\\}$.', subquestions: [{ label: 'a', text: 'Calculer $\\dim G$.' }, { label: 'b', text: 'Conclure.', uncertain: true }] },
      ],
      warnings: [{ where: 'question 1', message: 'Indice illisible' }],
    }],
    documentWarnings: ['Page 2 floue'],
  };
  const { exercises, documentWarnings } = normalizeExtraction(raw, { docName: 'TD4.pdf', docId: 'd1' });
  const e = exercises[0];
  assert.equal(e.advisedMinutes, 25);
  assert.deepEqual(e.questions.map((q) => q.label), ['1', '2.a', '2.b']);
  assert.equal(e.questions[1].context, 'On pose $G=\\{x\\}$.');
  assert.equal(e.warnings.length, 2);
  assert.equal(e.source.page, '3');
  assert.deepEqual(documentWarnings, ['Page 2 floue']);
});

test('contrôles LaTeX : $ impair, accolades, illisible', () => {
  assert.equal(checkLatex('$x^2$ et $y$').length, 0);
  assert.equal(checkLatex('Soit $x^2 ').length, 1);
  assert.equal(checkLatex('$\\frac{a}{b$').length >= 1, true);
  assert.equal(checkLatex('prix \\$5').length, 0);
  assert.equal(checkLatex('formule [illisible]').length, 1);
});

test('avertissements automatiques : conservés une fois marqués vérifiés', () => {
  const ex = { instruction: 'Soit $x', given: [], questions: [{ label: '1', text: 'ok', result: '' }], warnings: [] };
  refreshAutoWarnings(ex);
  assert.equal(ex.warnings.length, 1);
  ex.warnings[0].resolved = true;
  refreshAutoWarnings(ex);
  assert.equal(ex.warnings[0].resolved, true);
  ex.instruction = 'Soit $x$';
  refreshAutoWarnings(ex);
  assert.equal(ex.warnings.length, 0);
});
