'use strict';

// Limites baixos so neste arquivo (cada arquivo de teste roda num processo
// proprio). TRUST_PROXY=false simula a API acessada direto, sem proxy na frente.
process.env.RATE_LIMIT_LOGIN = '3';
process.env.RATE_LIMIT_REGISTRO = '100000';
process.env.TRUST_PROXY = 'false';

require('../helpers/setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi } = require('../helpers/api');

let api;
before(async () => { api = await iniciarApi(); });
after(async () => { await api.parar(); });

test('login: bloqueia apos as tentativas erradas e trocar X-Forwarded-For nao escapa', async () => {
  const u = await api.criarUsuario();
  const errado = (i) => api.req('POST', '/auth/login', {
    body: { identificador: u.email, senha: 'errada123' },
    headers: { 'X-Forwarded-For': `10.0.0.${i}` },
  });
  const status = [];
  for (let i = 1; i <= 5; i += 1) status.push((await errado(i)).status);
  assert.deepEqual(status, [401, 401, 401, 429, 429]);
  const msg = (await errado(9)).body;
  assert.equal(msg.error, 'RATE_LIMIT');
  assert.ok(msg.message);
});

test('JSON malformado e rota inexistente respondem em JSON', async () => {
  const ruim = await api.req('POST', '/grupos', { body: '{nome:' });
  assert.equal(ruim.status, 400);
  assert.equal(ruim.body.error, 'VALIDATION');
  const nf = await api.req('GET', '/nao-existe');
  assert.equal(nf.status, 404);
  assert.equal(nf.body.error, 'NOT_FOUND');
});

test('rotas protegidas exigem token', async () => {
  for (const [metodo, rota] of [['GET', '/grupos'], ['GET', '/caronas'], ['GET', '/carros'], ['GET', '/usuarios?busca=ab'], ['GET', '/usuarios/me/financeiro']]) {
    assert.equal((await api.req(metodo, rota)).status, 401, rota);
  }
});

test('health responde sem autenticacao', async () => {
  const r = await api.req('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'ok');
});
