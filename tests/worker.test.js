import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../backend/worker.js';

const env = { ACCESS_TOKEN: 'tok', API_KEY: 'sk-secret', PROVIDER: 'anthropic', ALLOWED_ORIGIN: 'https://me.github.io' };
const mk = (body, headers = {}, method = 'POST') => new Request('https://w.dev/', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok', ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const payload = { system: 'S', content: [{ type: 'text', text: 'hi' }, { type: 'image', mime: 'image/jpeg', data: 'AAAA' }], maxTokens: 100, temperature: 0 };
const fake = (reply) => { const calls = []; const f = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return new Response(JSON.stringify(reply), { status: 200 }); }; f.calls = calls; return f; };

test('CORS préflight', async () => { const r = await handle(mk(null, {}, 'OPTIONS'), env); assert.equal(r.status, 204); assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://me.github.io'); });
test('jeton invalide → 401, sans appel fournisseur', async () => { const f = fake({}); const r = await handle(mk(payload, { Authorization: 'Bearer nope' }), env, f); assert.equal(r.status, 401); assert.equal(f.calls.length, 0); });
test('anthropic : traduction requête et réponse, clé jamais renvoyée', async () => {
  const f = fake({ content: [{ type: 'text', text: 'OK' }] });
  const r = await handle(mk(payload), env, f); const j = await r.json();
  assert.equal(j.text, 'OK'); assert.equal(f.calls[0].init.headers['x-api-key'], 'sk-secret');
  assert.equal(f.calls[0].body.messages[0].content[1].source.data, 'AAAA'); assert.ok(!JSON.stringify(j).includes('sk-secret'));
});
test('openai', async () => { const f = fake({ choices: [{ message: { content: 'yo' } }] }); const r = await handle(mk(payload), { ...env, PROVIDER: 'openai' }, f); assert.equal((await r.json()).text, 'yo'); assert.match(f.calls[0].body.messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,AAAA/); });
test('gemini', async () => { const f = fake({ candidates: [{ content: { parts: [{ text: 'g' }] } }] }); const r = await handle(mk(payload), { ...env, PROVIDER: 'gemini' }, f); assert.equal((await r.json()).text, 'g'); assert.equal(f.calls[0].body.contents[0].parts[1].inlineData.data, 'AAAA'); });
test('erreur fournisseur → 502 lisible', async () => { const f = async () => new Response(JSON.stringify({ error: { message: 'quota' } }), { status: 429 }); const r = await handle(mk(payload), env, f); assert.equal(r.status, 502); assert.match((await r.json()).error, /quota/); });
test('requête invalide → 400', async () => { const r = await handle(mk({ foo: 1 }), env, fake({})); assert.equal(r.status, 400); });
