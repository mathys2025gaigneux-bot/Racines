// Passerelle IA de RACINES — fonction serverless Cloudflare Workers (gratuit).
// Elle détient la clé API (jamais dans l'appli publique) et traduit la requête de l'appli vers le fournisseur choisi.
//
// Variables à définir dans Cloudflare (Settings → Variables and Secrets) :
//   ACCESS_TOKEN   (secret)  jeton que vous recopiez dans RACINES → Réglages → Passerelle IA
//   API_KEY        (secret)  clé API du fournisseur
//   PROVIDER       anthropic | openai | gemini         (défaut : anthropic)
//   MODEL          nom du modèle chez le fournisseur   (ex. claude-sonnet-4-5, gpt-4o, gemini-2.0-flash)
//   ALLOWED_ORIGIN origine autorisée, ex. https://votrepseudo.github.io  (défaut : * — à restreindre)
//   API_BASE       facultatif : URL de base d'un fournisseur compatible OpenAI (ex. https://api.mistral.ai/v1)
//
// Contrat avec l'appli :  POST  { system, content:[{type:'text',text}|{type:'image',mime,data}], maxTokens, temperature, model? }
//                         →     { text }   ou   { error }

const MAX_BODY = 25 * 1024 * 1024;

const enc = new TextEncoder();
async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

function cors(env, req) {
  const allowed = env.ALLOWED_ORIGIN || '*';
  const origin = req.headers.get('Origin') || '';
  const allow = allowed === '*' ? '*' : (origin === allowed ? origin : allowed);
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

const json = (obj, status, headers) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

/* ---------- Adaptateurs : requête → fournisseur, réponse → texte ---------- */
export const ADAPTERS = {
  anthropic: {
    build({ system, content, maxTokens, temperature, model }, env) {
      return {
        url: `${env.API_BASE || 'https://api.anthropic.com'}/v1/messages`,
        headers: { 'x-api-key': env.API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: {
          model, max_tokens: maxTokens, temperature, system,
          messages: [{ role: 'user', content: content.map((c) => c.type === 'image'
            ? { type: 'image', source: { type: 'base64', media_type: c.mime, data: c.data } }
            : { type: 'text', text: c.text }) }],
        },
      };
    },
    read: (d) => (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''),
  },
  openai: {
    build({ system, content, maxTokens, temperature, model }, env) {
      return {
        url: `${env.API_BASE || 'https://api.openai.com/v1'}/chat/completions`,
        headers: { Authorization: `Bearer ${env.API_KEY}`, 'content-type': 'application/json' },
        body: {
          model, max_tokens: maxTokens, temperature,
          messages: [{ role: 'system', content: system }, { role: 'user', content: content.map((c) => c.type === 'image'
            ? { type: 'image_url', image_url: { url: `data:${c.mime};base64,${c.data}` } }
            : { type: 'text', text: c.text }) }],
        },
      };
    },
    read: (d) => d.choices?.[0]?.message?.content || '',
  },
  gemini: {
    build({ system, content, maxTokens, temperature, model }, env) {
      return {
        url: `${env.API_BASE || 'https://generativelanguage.googleapis.com/v1beta'}/models/${encodeURIComponent(model)}:generateContent`,
        headers: { 'x-goog-api-key': env.API_KEY, 'content-type': 'application/json' },
        body: {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: content.map((c) => c.type === 'image' ? { inlineData: { mimeType: c.mime, data: c.data } } : { text: c.text }) }],
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        },
      };
    },
    read: (d) => (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''),
  },
};

const DEFAULT_MODELS = { anthropic: 'claude-sonnet-4-5', openai: 'gpt-4o', gemini: 'gemini-2.0-flash' };

export async function handle(req, env, fetchImpl = fetch) {
  const ch = cors(env, req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: ch });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405, ch);
  if (!env.ACCESS_TOKEN || !env.API_KEY) return json({ error: 'Passerelle mal configurée : ACCESS_TOKEN et API_KEY manquants.' }, 500, ch);

  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!bearer || !(await safeEqual(bearer, env.ACCESS_TOKEN))) return json({ error: 'Jeton d’accès invalide.' }, 401, ch);

  if (Number(req.headers.get('Content-Length') || 0) > MAX_BODY) return json({ error: 'Requête trop volumineuse.' }, 413, ch);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Corps JSON invalide.' }, 400, ch); }
  if (typeof body.system !== 'string' || !Array.isArray(body.content) || !body.content.length) return json({ error: 'Requête invalide (system/content).' }, 400, ch);

  const provider = (env.PROVIDER || 'anthropic').toLowerCase();
  const ad = ADAPTERS[provider];
  if (!ad) return json({ error: `Fournisseur inconnu : ${provider}.` }, 500, ch);

  const params = {
    system: body.system,
    content: body.content,
    maxTokens: Math.min(Math.max(Number(body.maxTokens) || 4000, 1), 32000),
    temperature: typeof body.temperature === 'number' ? body.temperature : 0,
    model: env.MODEL || (typeof body.model === 'string' && body.model) || DEFAULT_MODELS[provider],
  };
  const spec = ad.build(params, env);
  let res;
  try { res = await fetchImpl(spec.url, { method: 'POST', headers: spec.headers, body: JSON.stringify(spec.body) }); }
  catch { return json({ error: 'Le fournisseur d’IA est injoignable.' }, 502, ch); }
  let data = null;
  try { data = await res.json(); } catch { /* ignoré */ }
  if (!res.ok) return json({ error: `Erreur du fournisseur (${res.status}) : ${data?.error?.message || data?.error || 'réponse vide'}` }, 502, ch);
  const text = ad.read(data || {});
  if (!text) return json({ error: 'Réponse vide du fournisseur.' }, 502, ch);
  return json({ text }, 200, ch);
}

export default { fetch: (req, env) => handle(req, env) };
