import test from 'node:test';
import assert from 'node:assert/strict';
import { errText, getProvider, DirectProvider, analyzeWithAI, isDirectUrl } from '../js/ai-service.js';

const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
const withFetch = async (f, fn) => { const old = globalThis.fetch; globalThis.fetch = f; try { return await fn(); } finally { globalThis.fetch = old; } };

test('errText ne produit jamais [object Object]', () => {
  assert.equal(errText({ message: 'quota', code: 429 }), 'quota (code 429)');
  assert.equal(errText({ error: { message: 'boum' } }), 'boum');
  assert.ok(!errText({ a: 1 }).includes('[object'));
});
test('détection automatique du mode direct', () => {
  assert.ok(isDirectUrl('https://openrouter.ai/api/v1'));
  assert.ok(isDirectUrl('https://api.openai.com/v1/'));
  assert.ok(!isDirectUrl('https://racines-ia.moi.workers.dev'));
  assert.equal(getProvider({ gatewayUrl: 'https://openrouter.ai/api/v1', gatewayToken: 'k', gatewayModel: 'openrouter/free' }).direct, true);
});
test('direct : requête OpenAI valide + réponse', async () => {
  let seen;
  const p = new DirectProvider({ url: 'https://openrouter.ai/api/v1', token: 'sk', model: 'openrouter/free' });
  const t = await withFetch(async (u, init) => { seen = { u, init }; return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] })); }, () => p.ping());
  assert.equal(t, 'OK'); assert.equal(seen.u, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(seen.init.headers.Authorization, 'Bearer sk'); assert.equal(JSON.parse(seen.init.body).model, 'openrouter/free');
});
test('direct : erreurs lisibles (objet d’erreur OpenRouter, 401, 429, 200 avec error)', async () => {
  const p = new DirectProvider({ url: 'https://openrouter.ai/api/v1', token: 'sk', model: 'm' });
  const run = (status, body) => withFetch(reply(status, body), () => p.ping()).then(() => null, (e) => e.message);
  assert.match(await run(401, { error: { message: 'No auth', code: 401 } }), /Clé refusée/);
  assert.match(await run(429, { error: { message: 'rate' } }), /Trop de requêtes/);
  assert.match(await run(400, { error: { message: 'model not found', code: 400 } }), /model not found/);
  assert.match(await run(200, { error: { message: 'Provider returned error' } }), /Provider returned error/);
  assert.match(await run(200, { choices: [{ message: { content: '' } }] }), /vide/);
});
test('analyse : le texte du PDF est envoyé sans images en mode direct', async () => {
  const bodies = [];
  const json = { exercises: [{ number: '1', chapter: 'Intégration', instruction: '', questions: [{ label: '1', text: 'Calculer $\\int_0^1 x\\,dx$.' }] }] };
  const p = new DirectProvider({ url: 'https://openrouter.ai/api/v1', token: 'sk', model: 'm' });
  const prepared = { name: 'TD.pdf', items: [{ kind: 'image', mime: 'image/jpeg', data: 'AAAA', page: 1, text: 'Exercice 1. Calculer l’intégrale de x entre 0 et 1.' }] };
  const res = await withFetch(async (u, init) => { bodies.push(init.body); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(json) } }] })); }, () => analyzeWithAI({ provider: p, prepared }));
  assert.equal(res.exercises.length, 1);
  assert.ok(!bodies[0].includes('image_url') && bodies[0].includes('[Page 1]'));
  assert.ok(res.documentWarnings.some((w) => /sans les images/.test(w)));
});

const okReply = (ex) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ exercises: ex }) } }] }));
const exo = (n) => ({ number: String(n), chapter: 'Intégration', questions: [{ label: '1', text: `Calculer $${n}$.` }] });

test('gros texte : découpé en plusieurs lots, un lot raté puis réessayé', async () => {
  const text = Array.from({ length: 6 }, (_, i) => `Exercice ${i + 1}\n` + 'Calculer une intégrale compliquée. '.repeat(40)).join('\n');
  const p = new DirectProvider({ url: 'https://openrouter.ai/api/v1', token: 'sk', model: 'm' });
  let calls = 0;
  const res = await withFetch(async () => { calls++; if (calls === 1) return new Response('boom', { status: 500 }); return okReply([exo(calls)]); },
    () => analyzeWithAI({ provider: p, prepared: { name: 'T', items: [{ kind: 'text', text }] } }));
  assert.ok(calls >= 3, `plusieurs lots (${calls} appels)`);
  assert.ok(res.exercises.length >= 2);
});
test('lot définitivement raté : les autres sont conservés avec un avertissement', async () => {
  const text = Array.from({ length: 6 }, (_, i) => `Exercice ${i + 1}\n` + 'Calculer une intégrale compliquée. '.repeat(40)).join('\n');
  const p = new DirectProvider({ url: 'https://openrouter.ai/api/v1', token: 'sk', model: 'm' });
  let n = 0;
  const res = await withFetch(async () => { n++; return n <= 2 ? new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 503 }) : okReply([exo(n)]); },
    () => analyzeWithAI({ provider: p, prepared: { name: 'T', items: [{ kind: 'text', text }] } }));
  assert.ok(res.exercises.length >= 1);
  assert.ok(res.documentWarnings.some((w) => /non analysé/.test(w)));
});
test('modèle qui refuse le rôle system : repli automatique', async () => {
  const p = new DirectProvider({ url: 'https://openrouter.ai/api/v1', token: 'sk', model: 'm' });
  const bodies = [];
  const t = await withFetch(async (u, init) => { const b = JSON.parse(init.body); bodies.push(b); return b.messages[0].role === 'system' ? new Response(JSON.stringify({ error: { message: 'Developer instruction is not enabled for this model' } }), { status: 400 }) : new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] })); }, () => p.ping());
  assert.equal(t, 'OK'); assert.equal(bodies.length, 2); assert.equal(bodies[1].messages[0].role, 'user');
});
