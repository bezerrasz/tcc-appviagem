'use strict';

require('../helpers/setup');
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi } = require('../helpers/api');

let api;
before(async () => { api = await iniciarApi(); });
after(async () => { await api.parar(); });

describe('grupos e chat', () => {
  test('criador vira admin; so admin adiciona; membro duplicado da 409', async () => {
    const dono = await api.criarUsuario();
    const a = await api.criarUsuario();
    const b = await api.criarUsuario();
    const idGrupo = await api.criarGrupo(dono, [a]);
    const naoAdm = await api.req('POST', `/grupos/${idGrupo}/membros`, { token: a.token, body: { idUsuario: b.id } });
    assert.equal(naoAdm.status, 403);
    const dup = await api.req('POST', `/grupos/${idGrupo}/membros`, { token: dono.token, body: { idUsuario: a.id } });
    assert.equal(dup.status, 409);
    const membros = await api.req('GET', `/grupos/${idGrupo}/membros`, { token: a.token });
    assert.equal(membros.body.length, 2);
    assert.equal(membros.body[0].isAdm, true);
  });

  test('nao-membro nao le nem escreve no grupo', async () => {
    const dono = await api.criarUsuario();
    const estranho = await api.criarUsuario();
    const idGrupo = await api.criarGrupo(dono);
    assert.equal((await api.req('GET', `/grupos/${idGrupo}/mensagens`, { token: estranho.token })).status, 403);
    assert.equal((await api.req('POST', `/grupos/${idGrupo}/mensagens`, { token: estranho.token, body: { conteudo: 'oi' } })).status, 403);
    assert.equal((await api.req('GET', '/grupos/999999/membros', { token: estranho.token })).status, 404);
  });

  test('nome do grupo e mensagem sao validados', async () => {
    const dono = await api.criarUsuario();
    for (const nome of ['ab', 'x'.repeat(121), 123, null]) {
      const r = await api.req('POST', '/grupos', { token: dono.token, body: { nome } });
      assert.equal(r.status, 400, String(nome).slice(0, 10));
    }
    const idGrupo = await api.criarGrupo(dono);
    for (const conteudo of ['   ', 'x'.repeat(2001), 42, { a: 1 }]) {
      const r = await api.req('POST', `/grupos/${idGrupo}/mensagens`, { token: dono.token, body: { conteudo } });
      assert.equal(r.status, 400, String(conteudo).slice(0, 10));
    }
    const ok = await api.req('POST', `/grupos/${idGrupo}/mensagens`, { token: dono.token, body: { conteudo: ' oi ' } });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.conteudo, 'oi');
  });

  test('historico vem em ordem cronologica', async () => {
    const dono = await api.criarUsuario();
    const idGrupo = await api.criarGrupo(dono);
    for (const conteudo of ['1', '2', '3']) {
      await api.req('POST', `/grupos/${idGrupo}/mensagens`, { token: dono.token, body: { conteudo } });
    }
    const r = await api.req('GET', `/grupos/${idGrupo}/mensagens`, { token: dono.token });
    assert.deepEqual(r.body.map((m) => m.conteudo), ['1', '2', '3']);
  });

  test('so admin remove membro; bloqueia auto-remocao e membro em carona aberta', async () => {
    const dono = await api.criarUsuario('motorista');
    await api.criarCarro(dono);
    const membro = await api.criarUsuario('passageiro');
    const outro = await api.criarUsuario('passageiro');
    const idGrupo = await api.criarGrupo(dono, [membro, outro]);

    // Nao-admin nao remove
    const naoAdm = await api.req('DELETE', `/grupos/${idGrupo}/membros/${outro.id}`, { token: membro.token });
    assert.equal(naoAdm.status, 403);

    // Admin nao remove a si mesmo
    const auto = await api.req('DELETE', `/grupos/${idGrupo}/membros/${dono.id}`, { token: dono.token });
    assert.equal(auto.status, 409);

    // Bloqueia se membro participa de carona aberta
    const idCarona = await api.anunciar(dono, idGrupo);
    await api.req('POST', `/caronas/${idCarona}/pedir`, { token: membro.token });
    const emCarona = await api.req('DELETE', `/grupos/${idGrupo}/membros/${membro.id}`, { token: dono.token });
    assert.equal(emCarona.status, 409);

    // Depois de cancelar a carona, remove com sucesso e perde acesso ao grupo
    await api.req('PATCH', `/caronas/${idCarona}/cancelar`, { token: dono.token });
    const ok = await api.req('DELETE', `/grupos/${idGrupo}/membros/${membro.id}`, { token: dono.token });
    assert.equal(ok.status, 204);

    const semAcesso = await api.req('GET', `/grupos/${idGrupo}/mensagens`, { token: membro.token });
    assert.equal(semAcesso.status, 403);

    const membros = await api.req('GET', `/grupos/${idGrupo}/membros`, { token: dono.token });
    assert.deepEqual(membros.body.map((m) => m.idUsuario).sort((a, b) => a - b), [dono.id, outro.id].sort((a, b) => a - b));
  });

  test('so admin exclui grupo; bloqueia com carona aberta e desativa apos encerrar', async () => {
    const dono = await api.criarUsuario('motorista');
    await api.criarCarro(dono);
    const membro = await api.criarUsuario('passageiro');
    const idGrupo = await api.criarGrupo(dono, [membro]);

    // Nao-admin nao exclui
    const naoAdm = await api.req('DELETE', `/grupos/${idGrupo}`, { token: membro.token });
    assert.equal(naoAdm.status, 403);

    // Bloqueia com carona aberta
    const idCarona = await api.anunciar(dono, idGrupo);
    const comCarona = await api.req('DELETE', `/grupos/${idGrupo}`, { token: dono.token });
    assert.equal(comCarona.status, 409);

    // Cancela a carona e exclui
    await api.req('PATCH', `/caronas/${idCarona}/cancelar`, { token: dono.token });
    const ok = await api.req('DELETE', `/grupos/${idGrupo}`, { token: dono.token });
    assert.equal(ok.status, 204);

    // Nao aparece mais na listagem nem permite acesso
    const lista = await api.req('GET', '/grupos', { token: dono.token });
    assert.equal(lista.body.some((g) => g.idGrupo === idGrupo), false);
    const notFound = await api.req('GET', `/grupos/${idGrupo}/membros`, { token: dono.token });
    assert.equal(notFound.status, 404);
  });
});

describe('carros', () => {
  test('primeiro carro entra ativo; ativar troca o ativo', async () => {
    const m = await api.criarUsuario('motorista');
    const c1 = await api.criarCarro(m);
    const c2 = await api.criarCarro(m);
    assert.equal(c1.ativo, true);
    assert.equal(c2.ativo, false);
    await api.req('PATCH', `/carros/${c2.idCarro}/ativar`, { token: m.token });
    const lista = await api.req('GET', '/carros', { token: m.token });
    assert.deepEqual(lista.body.filter((c) => c.ativo).map((c) => c.idCarro), [c2.idCarro]);
  });

  test('conta so de passageiro nao cadastra carro', async () => {
    const p = await api.criarUsuario('passageiro');
    const r = await api.req('POST', '/carros', {
      token: p.token,
      body: { marca: 'Fiat', modelo: 'Uno', cor: 'Azul', placa: 'ABC1234', anoFabricacao: 2010, capacidade: 5, consumoMedio: 10 },
    });
    assert.equal(r.status, 403);
  });

  test('valida campos, tamanhos e placa', async () => {
    const m = await api.criarUsuario('motorista');
    const ok = { marca: 'Fiat', modelo: 'Uno', cor: 'Azul', placa: 'abc-1d23', anoFabricacao: 2010, capacidade: 5, consumoMedio: 10 };
    const casos = [
      { marca: 'm'.repeat(61) }, { modelo: 'x' }, { cor: 'c'.repeat(31) },
      { placa: '1234ABC' }, { anoFabricacao: 1800 }, { capacidade: 1 }, { capacidade: 51 },
      { consumoMedio: 0 }, { marca: 5 },
    ];
    for (const extra of casos) {
      const r = await api.req('POST', '/carros', { token: m.token, body: { ...ok, ...extra } });
      assert.equal(r.status, 400, JSON.stringify(extra));
    }
    const criado = await api.req('POST', '/carros', { token: m.token, body: ok });
    assert.equal(criado.body.placa, 'ABC1D23');
  });

  test('nao mexe no carro de outro usuario', async () => {
    const dono = await api.criarUsuario('motorista');
    const outro = await api.criarUsuario('motorista');
    const c = await api.criarCarro(dono);
    assert.equal((await api.req('DELETE', `/carros/${c.idCarro}`, { token: outro.token })).status, 404);
    assert.equal((await api.req('PATCH', `/carros/${c.idCarro}/ativar`, { token: outro.token })).status, 404);
  });

  test('nao exclui carro de carona aberta; depois de concluida, exclui e ativa o restante', async () => {
    const m = await api.criarUsuario('motorista');
    const ativo = await api.criarCarro(m);
    const reserva = await api.criarCarro(m);
    const idGrupo = await api.criarGrupo(m);
    const idCarona = await api.anunciar(m, idGrupo);

    const bloqueado = await api.req('DELETE', `/carros/${ativo.idCarro}`, { token: m.token });
    assert.equal(bloqueado.status, 409);

    await api.req('PATCH', `/caronas/${idCarona}/cancelar`, { token: m.token });
    const excluido = await api.req('DELETE', `/carros/${ativo.idCarro}`, { token: m.token });
    assert.equal(excluido.status, 204);
    const lista = await api.req('GET', '/carros', { token: m.token });
    assert.deepEqual(lista.body.map((c) => [c.idCarro, c.ativo]), [[reserva.idCarro, true]]);
  });

  test('nao reduz capacidade abaixo dos aprovados em carona aberta', async () => {
    const m = await api.criarUsuario('motorista');
    const p1 = await api.criarUsuario('passageiro');
    const p2 = await api.criarUsuario('passageiro');
    const carro = await api.criarCarro(m, { capacidade: 4 });
    const idGrupo = await api.criarGrupo(m, [p1, p2]);
    const idCarona = await api.anunciar(m, idGrupo);
    for (const p of [p1, p2]) {
      await api.req('POST', `/caronas/${idCarona}/pedir`, { token: p.token });
      await api.req('PATCH', `/caronas/${idCarona}/passageiros/${p.id}`, { token: m.token, body: { acao: 'aprovar' } });
    }
    const body = { marca: 'Fiat', modelo: 'Uno', cor: 'Prata', placa: carro.placa, anoFabricacao: 2015, capacidade: 2, consumoMedio: 12 };
    const r = await api.req('PATCH', `/carros/${carro.idCarro}`, { token: m.token, body });
    assert.equal(r.status, 409);
  });
});
