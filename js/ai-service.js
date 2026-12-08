// Service d'analyse des documents par IA — indépendant du fournisseur.
//
// Architecture : l'appli (publique, sur GitHub Pages) NE CONTIENT AUCUNE CLÉ. Elle parle à une « passerelle »
// (voir backend/worker.js : fonction serverless Cloudflare) qui détient la clé et appelle le modèle de votre choix.
// Changer de fournisseur ou de modèle = changer les variables de la passerelle, sans toucher à l'appli.
// Pour brancher un autre type de passerelle, ajouter une entrée à PROVIDERS (voir plus bas).

import { normalizeExtraction, PCSI_CHAPTERS } from './exercise-model.js';
import { parseTextToExercises } from './local-parser.js';

export const IMAGES_PER_REQUEST = 3;

export function buildSystemPrompt(knownChapters = []) {
  const chapters = [...new Set([...knownChapters, ...PCSI_CHAPTERS])].slice(0, 60).join(' ; ');
  return `Tu es un moteur d'extraction pour une application de révision de mathématiques (classe préparatoire PCSI).
Ta seule mission : transformer des feuilles de TD en JSON structuré, SANS JAMAIS MODIFIER LES ÉNONCÉS.

RÈGLES DE FIDÉLITÉ (absolues)
- Recopie les énoncés MOT POUR MOT. N'invente rien, ne simplifie rien, ne reformule rien, ne corrige rien, ne résous rien.
- Conserve exactement les notations, les hypothèses, les quantificateurs, les indices, les ensembles et les formules.
- Écris toutes les formules en LaTeX entre $…$ (ou $$…$$ pour une formule isolée). Le texte français reste du texte normal.
- Si un passage ou une formule est illisible, ambigu ou incertain : écris [illisible] à sa place (ou ta meilleure lecture entre crochets) ET ajoute un avertissement dans "warnings" (where = « question 2.a », message = ce qui pose problème). Mets "uncertain": true sur la question concernée. Ne devine jamais en silence.
- N'ajoute aucune question qui n'existe pas dans le document. N'ajoute pas de corrigé.

STRUCTURE À EXTRAIRE
- Chaque exercice : numéro tel qu'imprimé ("number"), titre éventuel, chapitre, consigne générale ("instruction" : le texte introductif commun à toutes les questions, définitions des objets, hypothèses), liste de questions.
- Question : "label" (ex. "1", "2"), "text" (énoncé intégral), "kind" ("démonstration" si l'on demande de montrer/démontrer, "calcul" si l'on demande de calculer/déterminer/résoudre, "application" si l'on demande de déduire/appliquer, sinon ""), "result".
- "correction" : UNIQUEMENT si le document contient déjà un corrigé de cette question, recopie-le ; sinon "". Ne rédige jamais de correction toi-même.
- "result" : si l'énoncé de la question donne explicitement le résultat à établir (« Montrer que P », « Démontrer que P », « En déduire que P »), recopie P (la proposition, pas une preuve). Sinon laisse "". C'est le « résultat intermédiaire » qui servira aux questions suivantes.
- Sous-questions (a), b), i)…) : mets-les dans "subquestions" de la question parente, chacune avec "label" et "text" (et "result" si pertinent). Le texte de la question parente reste dans "text".
- "given" : résultats ou faits fournis/admis par l'énoncé (« On admet que… », « On rappelle que… »), chacun recopié tel quel.
- "adviceMinutes" : durée conseillée UNIQUEMENT si le document l'indique (ex. « (30 min) »), sinon null.
- "chapter" : le chapitre de cours concerné. Si le document l'indique, utilise-le ; sinon choisis le plus adapté dans cette liste : ${chapters}. Si aucun ne convient, propose un intitulé court.
- "page" : numéro de la page du document où commence l'exercice (d'après les balises [Page N]).

SORTIE
Réponds UNIQUEMENT par un objet JSON valide (sans commentaire, sans bloc markdown) de la forme :
{"exercises":[{"number":"1","title":"","chapter":"","instruction":"","given":[],"questions":[{"label":"1","text":"","kind":"","result":"","uncertain":false,"subquestions":[]}],"adviceMinutes":null,"page":1,"warnings":[{"where":"","message":""}]}],"documentWarnings":[]}
Dans les chaînes JSON, double chaque antislash LaTeX (\\\\frac, \\\\in, …).`;
}

/** Extrait un objet JSON d'une réponse de modèle (tolère les blocs ```json et le texte autour). */
export function parseJsonLoose(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  try { return JSON.parse(t); }
  catch (e) { throw new Error('La réponse de l’IA n’est pas un JSON valide. Réessayez (ou réduisez le nombre de pages).'); }
}

/* ------------------------------------------------------------------ */
/* Fournisseurs                                                        */
/* ------------------------------------------------------------------ */

/** Transforme n'importe quelle forme d'erreur (texte, {message}, {error:{message}}) en texte lisible. */
export function errText(e) {
  if (e == null) return '';
  if (typeof e === 'string') return e;
  if (typeof e === 'object') {
    const m = e.message ?? e.error?.message ?? e.error ?? e.detail ?? e.metadata?.raw;
    if (m != null && m !== e) return errText(m) + (e.code && typeof m === 'string' ? ` (code ${e.code})` : '');
    try { return JSON.stringify(e).slice(0, 300); } catch { return 'erreur inconnue'; }
  }
  return String(e);
}

const DIRECT_URL = /openrouter\.ai|api\.openai\.com|api\.mistral\.ai|api\.groq\.com|api\.together|api\.deepseek|api\.x\.ai|generativelanguage\.googleapis\.com\/v1beta\/openai|\/v1\/?$|\/chat\/completions\/?$/i;
export const isDirectUrl = (u) => DIRECT_URL.test(String(u || ''));

/** Fournisseur « direct » : API compatible OpenAI (OpenRouter, OpenAI, Mistral, Groq, Gemini…) appelée depuis l'appareil avec VOTRE clé,
 *  enregistrée uniquement dans le stockage local de cet appareil (jamais dans le code de l'appli). */
export class DirectProvider {
  constructor({ url, token = '', model = '', input = 'auto' }) { this.url = (url || '').trim().replace(/\/+$/, ''); this.token = token; this.model = model || (/openrouter/i.test(url) ? 'openrouter/free' : ''); this.input = input; this.direct = true; }
  get ready() { return /^https?:\/\//i.test(this.url) && !!this.token && !!this.model; }
  get endpoint() { return /\/chat\/completions$/i.test(this.url) ? this.url : `${this.url}/chat/completions`; }
  /** Envoyer le texte des PDF plutôt que des images ? (les modèles gratuits ne lisent souvent pas les images) */
  get preferText() { return this.input !== 'images'; }

  async complete({ system, content, maxTokens = 8000, timeoutMs = 150000, mergeSystem = false }) {
    if (!this.ready) throw new Error('IA non configurée : renseignez l’URL, la clé et le modèle (Réglages → Intelligence artificielle).');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Hors-ligne : l’analyse par IA nécessite une connexion internet.');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}`, 'X-Title': 'RACINES', ...(typeof location !== 'undefined' && location.origin?.startsWith('http') ? { 'HTTP-Referer': location.origin } : {}) },
        body: JSON.stringify({
          model: this.model, temperature: 0, max_tokens: Math.min(maxTokens, 8000),
          messages: mergeSystem
            ? [{ role: 'user', content: [{ type: 'text', text: `${system}\n\n---\n` }, ...content.map((c) => c.type === 'image' ? { type: 'image_url', image_url: { url: `data:${c.mime};base64,${c.data}` } } : { type: 'text', text: c.text })] }]
            : [{ role: 'system', content: system }, { role: 'user', content: content.map((c) => c.type === 'image' ? { type: 'image_url', image_url: { url: `data:${c.mime};base64,${c.data}` } } : { type: 'text', text: c.text }) }],
        }),
        signal: ctrl.signal,
      });
      let data = null;
      try { data = await res.json(); } catch { /* corps non JSON */ }
      if (!res.ok || data?.error) {
        const msg = errText(data?.error) || `erreur ${res.status}`;
        if (!mergeSystem && /system|developer|instruction/i.test(msg) && res.status < 500) { clearTimeout(timer); return this.complete({ system, content, maxTokens, timeoutMs, mergeSystem: true }); }
        if (res.status === 401 || res.status === 403) throw new Error(`Clé refusée par le fournisseur (${msg}). Vérifiez la clé API.`);
        if (res.status === 402) throw new Error(`Crédit insuffisant chez le fournisseur (${msg}).`);
        if (res.status === 429) throw new Error('Trop de requêtes : les modèles gratuits sont limités. Patientez une minute et réessayez.');
        throw new Error(`Le fournisseur a répondu : ${msg}`);
      }
      const m = data?.choices?.[0]?.message?.content;
      const text = Array.isArray(m) ? m.map((p) => p.text || '').join('') : m;
      if (typeof text !== 'string' || !text.trim()) throw new Error('Réponse vide du modèle (modèle gratuit saturé ?). Réessayez ou changez de modèle.');
      return text;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Délai dépassé : l’IA met trop de temps à répondre.');
      if (e instanceof TypeError) throw new Error('Impossible de joindre le fournisseur (réseau ou URL incorrecte).');
      throw e;
    } finally { clearTimeout(timer); }
  }

  async ping() { return this.complete({ system: 'Réponds exactement : OK', content: [{ type: 'text', text: 'Test de connexion.' }], maxTokens: 30, timeoutMs: 60000 }); }
}

export class GatewayProvider {
  constructor({ url, token = '', model = '' }) { this.url = (url || '').trim(); this.token = token; this.model = model; }

  get ready() { return /^https?:\/\//i.test(this.url); }

  async complete({ system, content, maxTokens = 16000, timeoutMs = 180000 }) {
    if (!this.ready) throw new Error('Passerelle IA non configurée (Réglages → Intelligence artificielle).');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Hors-ligne : l’analyse par IA nécessite une connexion internet.');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
        body: JSON.stringify({ system, content, maxTokens, temperature: 0, ...(this.model ? { model: this.model } : {}) }),
        signal: ctrl.signal,
      });
      let data = null;
      try { data = await res.json(); } catch { /* corps non JSON */ }
      if (!res.ok) throw new Error(errText(data?.error) || `Erreur ${res.status} de la passerelle.`);
      if (typeof data?.text !== 'string') throw new Error('Réponse inattendue de la passerelle.');
      return data.text;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Délai dépassé : l’IA met trop de temps à répondre.');
      if (e instanceof TypeError) throw new Error('Impossible de joindre la passerelle (réseau, URL ou CORS).');
      throw e;
    } finally { clearTimeout(timer); }
  }

  /** Test rapide de configuration. */
  async ping() {
    const t = await this.complete({ system: 'Réponds exactement : OK', content: [{ type: 'text', text: 'Test de connexion.' }], maxTokens: 20, timeoutMs: 30000 });
    return t;
  }
}

// Pour ajouter un autre type de passerelle : implémenter { ready, complete({system, content, maxTokens}) → texte } et l'enregistrer ici.
export const PROVIDERS = {
  gateway: (s) => new GatewayProvider({ url: s.gatewayUrl, token: s.gatewayToken, model: s.gatewayModel }),
  direct: (s) => new DirectProvider({ url: s.gatewayUrl, token: s.gatewayToken, model: s.gatewayModel, input: s.aiInput || 'auto' }),
};

/** Détection automatique : une URL de type API OpenAI (OpenRouter, etc.) → mode direct ; sinon → passerelle RACINES. */
export const getProvider = (settings) => PROVIDERS[isDirectUrl(settings.gatewayUrl) ? 'direct' : 'gateway'](settings);

/* ------------------------------------------------------------------ */
/* Analyse d'un document préparé (voir import-files.js)               */
/* ------------------------------------------------------------------ */

/**
 * prepared : { name, items:[{kind:'text',text,page?}|{kind:'image',mime,data,page}] }
 * Retourne { exercises, documentWarnings }.
 */
export async function analyzeWithAI({ provider, prepared, knownChapters = [], docId = null, onProgress = () => {} }) {
  const system = buildSystemPrompt(knownChapters);
  // Regroupe : on envoie au plus IMAGES_PER_REQUEST images par requête ; le texte seul va en une fois.
  const docWarnings = [];
  let items = prepared.items;
  if (provider.preferText) {
    let usedText = false;
    items = items.map((it) => {
      if (it.kind === 'image' && it.text && it.text.trim().length > 40) { usedText = true; return { kind: 'text', text: `[Page ${it.page}]\n${it.text}`, page: it.page }; }
      return it;
    });
    if (usedText) docWarnings.push('Le texte du PDF a été envoyé à l’IA sans les images : les formules ne sont pas toujours lisibles. Vérifiez chaque énoncé avec la page d’origine (ou choisissez « Pages en images » dans les réglages avec un modèle qui lit les images).');
  }
  // Découpage en petits lots (plus rapides, résultats plus fiables, un échec ne perd pas tout) :
  // texte : ~4500 caractères par lot, coupé avant un « Exercice » si possible ; images : 3 par lot.
  const MAX_CHARS = 4500;
  const batches = [];
  let cur = [], imgs = 0, chars = 0;
  const flush = () => { if (cur.length) batches.push(cur); cur = []; imgs = 0; chars = 0; };
  const pushText = (text, page) => cur.push({ kind: 'text', text, page });
  for (const it of items) {
    if (it.kind === 'image') {
      if (imgs >= IMAGES_PER_REQUEST) flush();
      cur.push(it); imgs++;
      continue;
    }
    const lines = String(it.text || '').split('\n');
    let piece = [];
    const emit = () => { if (piece.length) { const t = piece.join('\n'); pushText(t, it.page); chars += t.length; piece = []; } };
    for (const line of lines) {
      const startsExo = /^\s*(?:exercice|exo|problème)\s*\d/i.test(line);
      const pieceLen = piece.reduce((n, l) => n + l.length + 1, 0);
      if (chars + pieceLen > MAX_CHARS && (startsExo || chars + pieceLen > MAX_CHARS * 1.5)) { emit(); flush(); }
      piece.push(line);
    }
    emit();
  }
  flush();

  const all = [];
  const failures = [];
  for (let b = 0; b < batches.length; b++) {
    const label = batches.length > 1 ? `Analyse du lot ${b + 1}/${batches.length}` : 'Analyse du document par l’IA';
    const t0 = Date.now();
    const timer = setInterval(() => onProgress({ step: b, total: batches.length, message: `${label}… ${Math.round((Date.now() - t0) / 1000)} s` }), 1000);
    onProgress({ step: b, total: batches.length, message: `${label}…` });
    const content = [{ type: 'text', text: `Document : « ${prepared.name} ». Extrais tous les exercices de ce qui suit.` }];
    for (const it of batches[b]) {
      if (it.kind === 'image') content.push({ type: 'text', text: `[Page ${it.page}]` }, { type: 'image', mime: it.mime, data: it.data });
      else content.push({ type: 'text', text: it.text });
    }
    let res = null, lastErr = null;
    for (let attempt = 0; attempt < 2 && !res; attempt++) {
      try {
        const text = await provider.complete({ system, content });
        let json;
        try { json = parseJsonLoose(text); }
        catch (e) { e.message += ` Début de la réponse : « ${String(text).replace(/\s+/g, ' ').slice(0, 120)} »`; throw e; }
        res = normalizeExtraction(json, { docName: prepared.name, docId });
      } catch (e) {
        lastErr = e;
        if (/Clé refusée|Crédit insuffisant|non configurée|Hors-ligne/.test(e.message)) break; // inutile de réessayer
      }
    }
    clearInterval(timer);
    if (!res) {
      if (!all.length && b === batches.length - 1 && !failures.length) throw lastErr;
      failures.push(`Lot ${b + 1}/${batches.length} non analysé (${errText(lastErr?.message ?? lastErr)}).`);
      if (/Clé refusée|Crédit insuffisant/.test(lastErr?.message || '')) break;
      continue;
    }
    if (all.length && res.exercises.length && all[all.length - 1].number === res.exercises[0].number) {
      const w = { where: 'exercice', message: 'Cet exercice semble à cheval sur deux lots : vérifiez qu’il est complet.', source: 'ia', resolved: false };
      all[all.length - 1].warnings.push(w);
      res.exercises[0].warnings.push({ ...w });
    }
    all.push(...res.exercises);
    docWarnings.push(...res.documentWarnings);
  }
  if (failures.length) {
    if (!all.length) throw new Error(failures[0]);
    docWarnings.push(...failures, 'Les exercices des lots non analysés manquent : relancez l’import de ce document pour les récupérer.');
  }
  onProgress({ step: batches.length, total: batches.length, message: 'Analyse terminée.' });
  return { exercises: all, documentWarnings: docWarnings };
}

/** Analyse locale (sans IA, sans réseau) : texte balisé uniquement. */
export function analyzeLocally({ prepared, docId = null }) {
  const text = prepared.rawText ?? prepared.items.filter((i) => i.kind === 'text').map((i) => i.text).join('\n');
  return parseTextToExercises(text, { docName: prepared.name, docId });
}
