'use strict';

require('../helpers/setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { io: conectar } = require('socket.io-client');
const { iniciarApi } = require('../helpers/api');

let api;
const sockets = [];
before(async () => { api = await iniciarApi(); });
after(async () => {
  for (const s of sockets) s.close();
  await api.parar();
});

function abrir(token) {
  const s = conectar(api.base, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.on('connect', () => resolve(s));
    s.on('connect_error', (e) => reject(e));
  });
}

const esperar = (s, evento) => new Promise((resolve) => s.once(evento, resolve));
const emitirComAck = (s, evento, dado) => new Promise((resolve) => s.emit(evento, dado, resolve));

test('handshake recusa token ausente, invalido ou de usuario desativado', async () => {
  await assert.rejects(abrir(undefined), /UNAUTHENTICATED/);
  await assert.rejects(abrir('xyz'), /UNAUTHENTICATED/);
  const u = await api.criarUsuario();
  await api.db.Usuario.update({ ativo: false }, { where: { idUsuario: u.id } });
  await assert.rejects(abrir(u.token), /UNAUTHENTICATED/);
});

test('so membro entra na sala e recebe as mensagens novas do grupo', async () => {
  const dono = await api.criarUsuario();
  const estranho = await api.criarUsuario();
  const idGrupo = await api.criarGrupo(dono);
  const sDono = await abrir(dono.token);
  const sEstranho = await abrir(estranho.token);

  assert.deepEqual(await emitirComAck(sDono, 'grupo:entrar', idGrupo), { ok: true });
  assert.deepEqual(await emitirComAck(sEstranho, 'grupo:entrar', idGrupo), { ok: false, error: 'FORBIDDEN' });
  assert.deepEqual(await emitirComAck(sDono, 'grupo:entrar', 'abc'), { ok: false, error: 'GRUPO_INVALIDO' });

  const chegou = esperar(sDono, 'mensagem:nova');
  await api.req('POST', `/grupos/${idGrupo}/mensagens`, { token: dono.token, body: { conteudo: 'ao vivo' } });
  assert.equal((await chegou).conteudo, 'ao vivo');
});

test('quem e adicionado a um grupo e avisado na sala pessoal', async () => {
  const dono = await api.criarUsuario();
  const novo = await api.criarUsuario();
  const sNovo = await abrir(novo.token);
  const aviso = esperar(sNovo, 'grupo:adicionado');
  const idGrupo = await api.criarGrupo(dono, [novo]);
  const g = await aviso;
  assert.equal(g.idGrupo, idGrupo);
  assert.equal(g.isAdm, false);
});
