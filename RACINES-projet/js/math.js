// Rendu des formules avec KaTeX (chargé en script classique, hors-ligne).

const DELIMS = [
  { left: '$$', right: '$$', display: true },
  { left: '\\[', right: '\\]', display: true },
  { left: '\\(', right: '\\)', display: false },
  { left: '$', right: '$', display: false },
];

export function renderMath(el) {
  if (typeof window.renderMathInElement === 'function') {
    try {
      window.renderMathInElement(el, { delimiters: DELIMS, throwOnError: false, errorColor: '#E0A24C', strict: 'ignore', trust: false });
    } catch { /* le texte brut reste affiché */ }
  }
  return el;
}

/** Élément contenant `text` (échappé : jamais interprété comme HTML) avec les formules rendues. */
export function math(text, tag = 'div', cls = '') {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = text || '';
  return renderMath(el);
}

/** Liste des formules qu'KaTeX ne sait pas analyser (pour alerter l'utilisateur avant l'enregistrement). */
export function mathErrors(text) {
  const out = [];
  if (!window.katex || !text) return out;
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let m;
  while ((m = re.exec(text))) {
    const expr = m[1] ?? m[2];
    try { window.katex.renderToString(expr, { throwOnError: true, strict: 'ignore' }); }
    catch (e) { out.push(`Formule non reconnue par le rendu : « ${expr.slice(0, 40)}${expr.length > 40 ? '…' : ''} » (${String(e.message).replace(/^KaTeX parse error: /, '').slice(0, 70)})`); }
  }
  return out;
}
