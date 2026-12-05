// Exercices de démonstration (fictifs mais mathématiquement exacts) pour tester RACINES avant d'importer vos propres TD.

import { blankExercise } from './exercise-model.js';

const R = String.raw;

function exo(docId, docName, number, chapter, minutes, instruction, questions, given = []) {
  return blankExercise({
    id: `demo_${docId}_${number}`,
    docId,
    number: String(number),
    chapter,
    advisedMinutes: minutes,
    instruction,
    given,
    demo: true,
    source: { docName, page: null },
    questions: questions.map(([text, result = '', kind = ''], i) => ({ id: `demo_${docId}_${number}_q${i + 1}`, label: String(i + 1), text, result, kind, context: '' })),
  });
}

const D1 = { id: 'demo_td1', name: 'TD 1 — Suites et nombres complexes (démo)' };
const D2 = { id: 'demo_td2', name: 'TD 2 — Analyse (démo)' };
const D3 = { id: 'demo_td3', name: 'TD 3 — Algèbre et logique (démo)' };

export function demoDocuments() {
  return [D1, D2, D3].map((d) => ({ id: d.id, name: d.name, kind: 'demo', createdAt: Date.now(), demo: true, pages: null }));
}

export function demoExercises() {
  return [
    /* ------------------------- TD 1 ------------------------- */
    exo(D1.id, D1.name, 1, 'Suites numériques', 25,
      R`Soit $(u_n)_{n\in\mathbb N}$ la suite définie par $u_0=1$ et, pour tout $n\in\mathbb N$, $u_{n+1}=\sqrt{2+u_n}$.`,
      [
        [R`Montrer que pour tout $n\in\mathbb N$, $1\le u_n\le 2$.`, R`$\forall n\in\mathbb N,\ 1\le u_n\le 2$`, 'démonstration'],
        [R`Montrer que la suite $(u_n)$ est croissante.`, R`$(u_n)$ est croissante`, 'démonstration'],
        [R`En déduire que $(u_n)$ converge et déterminer sa limite.`, R`$u_n\xrightarrow[n\to+\infty]{}2$`],
        [R`Montrer que pour tout $n\in\mathbb N$, $0\le 2-u_{n+1}\le \dfrac13\,(2-u_n)$.`, R`$0\le 2-u_{n+1}\le \dfrac13(2-u_n)$`, 'démonstration'],
        [R`En déduire que $0\le 2-u_n\le \left(\dfrac13\right)^n$ pour tout $n\in\mathbb N$, puis retrouver la limite de $(u_n)$.`, R`$0\le 2-u_n\le 3^{-n}$`],
      ]),
    exo(D1.id, D1.name, 2, 'Suites numériques', 15,
      R`On considère la suite $(u_n)$ définie par $u_0=3$ et $u_{n+1}=3u_n-4$ pour tout $n\in\mathbb N$.`,
      [
        [R`Calculer $u_1$ et $u_2$.`, R`$u_1=5$ et $u_2=11$`, 'calcul'],
        [R`On pose $v_n=u_n-2$. Montrer que $(v_n)$ est une suite géométrique dont on précisera la raison et le premier terme.`, R`$(v_n)$ est géométrique de raison $3$ et de premier terme $v_0=1$`, 'démonstration'],
        [R`En déduire l'expression de $u_n$ en fonction de $n$.`, R`$\forall n\in\mathbb N,\ u_n=2+3^n$`],
        [R`Déterminer la limite de $(u_n)$.`, R`$u_n\to+\infty$`],
      ]),
    exo(D1.id, D1.name, 3, 'Nombres complexes', 20,
      R`On pose $\omega=e^{i\pi/3}$.`,
      [
        [R`Résoudre dans $\mathbb C$ l'équation $z^2-z+1=0$ et exprimer les solutions à l'aide de $\omega$.`, R`Les solutions sont $\omega$ et $\overline{\omega}=e^{-i\pi/3}$`, 'calcul'],
        [R`Calculer $\omega^3$ puis $\omega^6$.`, R`$\omega^3=-1$ et $\omega^6=1$`, 'calcul'],
        [R`En déduire la valeur de $1+\omega^2+\omega^4$.`, R`$1+\omega^2+\omega^4=0$`],
        [R`Mettre $1+\omega$ sous forme trigonométrique.`, R`$1+\omega=\sqrt3\,e^{i\pi/6}$`, 'calcul'],
      ]),
    exo(D1.id, D1.name, 4, 'Nombres complexes', 15,
      R`Soit $z\in\mathbb C$ tel que $|z|=1$ et $z\neq-1$.`,
      [
        [R`Montrer que $\dfrac{1-z}{1+z}$ est un imaginaire pur.`, R`$\dfrac{1-z}{1+z}\in i\mathbb R$`, 'démonstration'],
        [R`On écrit $z=e^{i\theta}$ avec $\theta\in\,]-\pi,\pi[$. Calculer $\dfrac{1-z}{1+z}$ en fonction de $\theta$.`, R`$\dfrac{1-e^{i\theta}}{1+e^{i\theta}}=-i\tan\dfrac{\theta}{2}$`, 'calcul'],
      ]),

    /* ------------------------- TD 2 ------------------------- */
    exo(D2.id, D2.name, 1, 'Dérivation et études de fonctions', 20,
      R`On considère la fonction $f:x\mapsto\ln(1+x)-x+\dfrac{x^2}{2}$ définie sur $\mathbb R_+$.`,
      [
        [R`Justifier que $f$ est dérivable sur $\mathbb R_+$ et calculer $f'(x)$.`, R`$f'(x)=\dfrac{x^2}{1+x}$`, 'calcul'],
        [R`En déduire que $\forall x\ge0,\ \ln(1+x)\ge x-\dfrac{x^2}{2}$.`, R`$\forall x\ge0,\ \ln(1+x)\ge x-\dfrac{x^2}{2}$`, 'démonstration'],
        [R`Montrer de même que $\forall x\ge0,\ \ln(1+x)\le x$.`, R`$\forall x\ge0,\ \ln(1+x)\le x$`, 'démonstration'],
        [R`En déduire un encadrement de $\ln(1{,}1)$.`, R`$0{,}095\le\ln(1{,}1)\le0{,}1$`, 'application'],
      ]),
    exo(D2.id, D2.name, 2, 'Calcul de primitives et intégrales', 25,
      R`Pour tout $n\in\mathbb N$, on pose $K_n=\displaystyle\int_0^1 x^n e^x\,\mathrm dx$.`,
      [
        [R`Calculer $K_0$.`, R`$K_0=e-1$`, 'calcul'],
        [R`À l'aide d'une intégration par parties, montrer que $\forall n\in\mathbb N,\ K_{n+1}=e-(n+1)K_n$.`, R`$\forall n\in\mathbb N,\ K_{n+1}=e-(n+1)K_n$`, 'démonstration'],
        [R`En déduire $K_1$ et $K_2$.`, R`$K_1=1$ et $K_2=e-2$`, 'calcul'],
        [R`Montrer que $0\le K_n\le\dfrac{e}{n+1}$.`, R`$0\le K_n\le\dfrac{e}{n+1}$`, 'démonstration'],
        [R`En déduire la limite de $(K_n)$.`, R`$K_n\to0$`],
      ]),
    exo(D2.id, D2.name, 3, 'Calcul de primitives et intégrales', 15,
      R`Calculs de primitives et d'intégrales.`,
      [
        [R`Calculer $\displaystyle\int_0^{\pi/2}\sin^2x\,\mathrm dx$ (on pourra linéariser).`, R`$\displaystyle\int_0^{\pi/2}\sin^2x\,\mathrm dx=\dfrac\pi4$`, 'calcul'],
        [R`Déterminer une primitive de $x\mapsto\dfrac1{x^2+2x+5}$ sur $\mathbb R$.`, R`$F(x)=\dfrac12\arctan\dfrac{x+1}{2}$`, 'calcul'],
        [R`Calculer $\displaystyle\int_0^1\dfrac{2x+2}{x^2+2x+5}\,\mathrm dx$.`, R`$\ln\dfrac85$`, 'calcul'],
      ]),

    /* ------------------------- TD 3 ------------------------- */
    exo(D3.id, D3.name, 1, 'Matrices et systèmes linéaires', 20,
      R`Soit $A=\begin{pmatrix}1&1\\0&1\end{pmatrix}$.`,
      [
        [R`Calculer $A^2$ et $A^3$.`, R`$A^2=\begin{pmatrix}1&2\\0&1\end{pmatrix}$ et $A^3=\begin{pmatrix}1&3\\0&1\end{pmatrix}$`, 'calcul'],
        [R`Démontrer par récurrence que $\forall n\in\mathbb N,\ A^n=\begin{pmatrix}1&n\\0&1\end{pmatrix}$.`, R`$\forall n\in\mathbb N,\ A^n=\begin{pmatrix}1&n\\0&1\end{pmatrix}$`, 'démonstration'],
        [R`Montrer que $A$ est inversible et déterminer $A^{-1}$.`, R`$A^{-1}=\begin{pmatrix}1&-1\\0&1\end{pmatrix}$`, 'calcul'],
        [R`Résoudre $A\begin{pmatrix}x\\y\end{pmatrix}=\begin{pmatrix}3\\1\end{pmatrix}$.`, R`$(x,y)=(2,1)$`, 'calcul'],
      ]),
    exo(D3.id, D3.name, 2, 'Matrices et systèmes linéaires', 20,
      R`On considère le système $(S)$ : $\begin{cases}x+y+z=6\\x-y+2z=5\\2x+y-z=1\end{cases}$ d'inconnue $(x,y,z)\in\mathbb R^3$.`,
      [
        [R`Écrire $(S)$ sous la forme $MX=Y$.`, R`$M=\begin{pmatrix}1&1&1\\1&-1&2\\2&1&-1\end{pmatrix}$, $Y=\begin{pmatrix}6\\5\\1\end{pmatrix}$`, 'calcul'],
        [R`Résoudre $(S)$ par la méthode du pivot de Gauss.`, R`$(S)$ admet l'unique solution $(x,y,z)=(1,2,3)$`, 'calcul'],
        [R`Que peut-on en déduire sur la matrice $M$ ?`, R`$M$ est inversible`, 'application'],
      ]),
    exo(D3.id, D3.name, 3, 'Logique et raisonnement', 15,
      R`Exercices de logique et de raisonnement.`,
      [
        [R`Écrire la négation de la proposition « $\forall\varepsilon>0,\ \exists N\in\mathbb N,\ \forall n\ge N,\ |u_n-\ell|\le\varepsilon$ ».`, R`$\exists\varepsilon>0,\ \forall N\in\mathbb N,\ \exists n\ge N,\ |u_n-\ell|>\varepsilon$`, 'calcul'],
        [R`Montrer par l'absurde que $\sqrt2\notin\mathbb Q$.`, R`$\sqrt2$ est irrationnel`, 'démonstration'],
        [R`Montrer que $\forall n\in\mathbb N,\ 7\mid 8^n-1$.`, R`$\forall n\in\mathbb N,\ 7\mid 8^n-1$`, 'démonstration'],
      ]),
  ];
}
