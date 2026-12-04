// Service d'analyse des documents par IA — indépendant du fournisseur.
//
// Architecture : l'appli (publique, sur GitHub Pages) NE CONTIENT AUCUNE CLÉ. Elle parle à une « passerelle »
// (voir backend/worker.js : fonction serverless Cloudflare) qui détient la clé et appelle le modèle de votre choix.
// Changer de fournisseur ou de modèle = changer les variables de la passerelle, sans toucher à l'appli.
// Pour brancher un autre type de passerelle, ajouter une entrée à PROVIDERS (voir plus bas).

import { normalizeExtraction, PCSI_CHAPTERS } from './exercise-model.js';
import { parseTextToExercises } from './local-parser.js';

export const IMAGES_PER_REQUEST = 6;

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
      if (!res.ok) throw new Error(data?.error || `Erreur ${res.status} de la passerelle.`);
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
  gateway: (settings) => new GatewayProvider({ url: settings.gatewayUrl, token: settings.gatewayToken, model: settings.gatewayModel }),
};

export const getProvider = (settings) => PROVIDERS[settings.aiProvider || 'gateway'](settings);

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
  const batches = [];
  let cur = [], imgs = 0;
  for (const it of prepared.items) {
    if (it.kind === 'image' && imgs >= IMAGES_PER_REQUEST) { batches.push(cur); cur = []; imgs = 0; }
    cur.push(it);
    if (it.kind === 'image') imgs++;
  }
  if (cur.length) batches.push(cur);

  const all = [];
  const docWarnings = [];
  for (let b = 0; b < batches.length; b++) {
    onProgress({ step: b, total: batches.length, message: batches.length > 1 ? `Analyse du lot ${b + 1}/${batches.length}…` : 'Analyse du document par l’IA…' });
    const content = [{ type: 'text', text: `Document : « ${prepared.name} ». Extrais tous les exercices de ce qui suit.` }];
    for (const it of batches[b]) {
      if (it.kind === 'image') content.push({ type: 'text', text: `[Page ${it.page}]` }, { type: 'image', mime: it.mime, data: it.data });
      else content.push({ type: 'text', text: it.text });
    }
    const text = await provider.complete({ system, content });
    const json = parseJsonLoose(text);
    const res = normalizeExtraction(json, { docName: prepared.name, docId });
    if (all.length && res.exercises.length && all[all.length - 1].number === res.exercises[0].number) {
      const w = { where: 'exercice', message: 'Cet exercice semble à cheval sur deux lots de pages : vérifiez qu’il est complet.', source: 'ia', resolved: false };
      all[all.length - 1].warnings.push(w);
      res.exercises[0].warnings.push({ ...w });
    }
    all.push(...res.exercises);
    docWarnings.push(...res.documentWarnings);
  }
  onProgress({ step: batches.length, total: batches.length, message: 'Analyse terminée.' });
  return { exercises: all, documentWarnings: docWarnings };
}

/** Analyse locale (sans IA, sans réseau) : texte balisé uniquement. */
export function analyzeLocally({ prepared, docId = null }) {
  const text = prepared.rawText ?? prepared.items.filter((i) => i.kind === 'text').map((i) => i.text).join('\n');
  return parseTextToExercises(text, { docName: prepared.name, docId });
}
