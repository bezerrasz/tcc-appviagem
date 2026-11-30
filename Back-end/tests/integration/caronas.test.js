'use strict';

require('../helpers/setup');
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi, PNG, formComArquivo } = require('../helpers/api');

let api;
before(async () => { api = await iniciarApi(); });
after(async () => { await api.parar(); });

// Motorista com carro + grupo com os passageiros + carona aberta.
async function cenario({ passageiros = 2, capacidade = 5, consumoMedio = 12 } = {}) {
  const m = await api.criarUsuario('motorista');
  await api.req('PATCH', '/usuarios/me', { token: m.token, body: { chavePix: 'motorista@pix' } });
  const ps = [];
  for (let i = 0; i < passageiros; i += 1) ps.push(await api.criarUsuario('passageiro'));
  await api.criarCarro(m, { capacidade, consumoMedio });
  const idGrupo = await api.criarGrupo(m, ps);
  const idCarona = await api.anunciar(m, idGrupo);
  return { m, ps, idGrupo, idCarona };
}

const pedir = (p, id) => api.req('POST', `/caronas/${id}/pedir`, { token: p.token });
const decidir = (m, id, p, acao) => api.req('PATCH', `/caronas/${id}/passageiros/${p.id}`, { token: m.token, body: { acao } });
const custos = (m, id, kmRodados = 30, valorLitro = 6) => api.req('PATCH', `/caronas/${id}/custos`, { token: m.token, body: { kmRodados, valorLitro } });
const concluir = (m, id) => api.req('PATCH', `/caronas/${id}/concluir`, { token: m.token });

describe('anuncio', () => {
  test('so motorista com carro ativo anuncia; o card vai para o chat', async () => {
    const p = await api.criarUsuario('passageiro');
    const m = await api.criarUsuario('motorista');
    const idGrupo = await api.criarGrupo(m, [p]);
    assert.equal((await api.req('POST', `/grupos/${idGrupo}/caronas`, { token: p.token, body: {} })).status, 403);
    assert.equal((await api.req('POST', `/grupos/${idGrupo}/caronas`, { token: m.token, body: {} })).status, 400);
    await api.criarCarro(m, { capacidade: 4 });
    const r = await api.req('POST', `/grupos/${idGrupo}/caronas`, { token: m.token, body: { destino: 'Campus' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.tipo, 'CARONA');
    assert.equal(r.body.carona.lugares, 3);
    const longo = await api.req('POST', `/grupos/${idGrupo}/caronas`, { token: m.token, body: { destino: 'x'.repeat(121) } });
    assert.equal(longo.status, 400);
  });
});

describe('pedidos', () => {
  test('pedir, repetir, cancelar e pedir de novo', async () => {
    const { ps: [p], idCarona } = await cenario({ passageiros: 1 });
    assert.equal((await pedir(p, idCarona)).status, 200);
    assert.equal((await pedir(p, idCarona)).status, 409);
    assert.equal((await api.req('DELETE', `/caronas/${idCarona}/pedir`, { token: p.token })).status, 200);
    assert.equal((await pedir(p, idCarona)).status, 200);
  });

  test('motorista nao pede a propria carona; conta so de motorista nao pede vaga', async () => {
    const { m, idGrupo, idCarona } = await cenario({ passageiros: 0 });
    assert.equal((await pedir(m, idCarona)).status, 403);
    const soMotorista = await api.criarUsuario('motorista');
    await api.req('POST', `/grupos/${idGrupo}/membros`, { token: m.token, body: { idUsuario: soMotorista.id } });
    const r = await pedir(soMotorista, idCarona);
    assert.equal(r.status, 403);
  });

  test('nao-membro do grupo nao ve nem pede', async () => {
    const { idCarona } = await cenario({ passageiros: 0 });
    const estranho = await api.criarUsuario('passageiro');
    assert.equal((await api.req('GET', `/caronas/${idCarona}`, { token: estranho.token })).status, 403);
    assert.equal((await pedir(estranho, idCarona)).status, 403);
  });

  test('pedidos simultaneos do mesmo passageiro: um passa, o outro da 409', async () => {
    const { ps: [p], idCarona } = await cenario({ passageiros: 1 });
    const rs = await Promise.all([pedir(p, idCarona), pedir(p, idCarona), pedir(p, idCarona)]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409]);
  });

  test('aprovacao respeita as vagas, inclusive em aprovacoes simultaneas', async () => {
    const { m, ps, idCarona } = await cenario({ passageiros: 3, capacidade: 3 });
    for (const p of ps) await pedir(p, idCarona);
    const rs = await Promise.all(ps.map((p) => decidir(m, idCarona, p, 'aprovar')));
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 409]);
    const det = await api.req('GET', `/caronas/${idCarona}`, { token: m.token });
    assert.equal(det.body.ocupadas, 2);
  });

  test('so o motorista decide', async () => {
    const { ps: [p, q], idCarona } = await cenario();
    await pedir(p, idCarona);
    assert.equal((await decidir(q, idCarona, p, 'aprovar')).status, 403);
  });
});

describe('custos, conclusao e cancelamento', () => {
  test('rateio usa o consumo do carro; conclusao fixa o valor e recusa pendentes', async () => {
    const { m, ps: [p1, p2], idCarona } = await cenario({ consumoMedio: 12 });
    await pedir(p1, idCarona);
    await pedir(p2, idCarona);
    await decidir(m, idCarona, p1, 'aprovar');
    assert.equal((await concluir(m, idCarona)).status, 400); // sem custos
    for (const [km, litro] of [[0, 6], [5001, 6], [30, 0], [30, 100], ['x', 6]]) {
      assert.equal((await custos(m, idCarona, km, litro)).status, 400, `${km}/${litro}`);
    }
    const c = await custos(m, idCarona);
    assert.equal(c.body.custos.combustivel, 15);
    assert.equal(c.body.custos.total, 20.5);
    assert.equal(c.body.custos.valorPorPassageiro, 10.25);

    const fim = await concluir(m, idCarona);
    assert.equal(fim.status, 200);
    assert.equal(fim.body.status, 'concluida');
    const v1 = fim.body.passageiros.find((x) => x.idUsuario === p1.id);
    const v2 = fim.body.passageiros.find((x) => x.idUsuario === p2.id);
    assert.equal(v1.pagamento.valor, 10.25);
    assert.equal(v2.status, 'recusado');

    assert.equal((await concluir(m, idCarona)).status, 409);
    assert.equal((await custos(m, idCarona)).status, 409);
    assert.equal((await api.req('PATCH', `/caronas/${idCarona}/cancelar`, { token: m.token })).status, 409);
  });

  test('o motorista tambem paga a parte dele: entra no saldo pago, sem Pix', async () => {
    const { m, ps: [p1, p2], idCarona } = await cenario({ consumoMedio: 12 });
    for (const p of [p1, p2]) {
      await pedir(p, idCarona);
      await decidir(m, idCarona, p, 'aprovar');
    }
    // 30 km a R$ 6: total 20,50 / 3 pessoas = 6,83.
    const aberta = await custos(m, idCarona);
    assert.equal(aberta.body.custos.valorMotorista, 6.83, 'previsao enquanto aberta');
    const antes = await api.req('GET', '/usuarios/me/financeiro', { token: m.token });
    assert.equal(antes.body.saldoPago, 0);

    const fim = await concluir(m, idCarona);
    assert.equal(fim.body.custos.valorMotorista, 6.83);
    const carona = await api.db.Carona.findByPk(idCarona);
    assert.equal(Number(carona.valorMotorista), 6.83);

    const depois = await api.req('GET', '/usuarios/me/financeiro', { token: m.token });
    assert.equal(depois.body.saldoPago, 6.83);
    // Nao vira cobranca: nada a pagar para o motorista, nada a receber dele.
    assert.equal(depois.body.aPagar.length, 0);
    assert.equal(depois.body.aReceber.length, 2);
    assert.equal(depois.body.totalAReceber, 13.66);
  });

  test('sem passageiro aprovado nao conclui (deve cancelar) e nao mostra valor por pessoa', async () => {
    const { m, ps: [p], idCarona } = await cenario({ passageiros: 1 });

    // Sozinho e sem custos: o bloqueio vem antes de pedir km/litro.
    const semNinguem = await concluir(m, idCarona);
    assert.equal(semNinguem.status, 409);
    assert.match(semNinguem.body.message, /ao menos um passageiro/);

    // Com custos informados: o detalhe nao inventa "por pessoa = total".
    const c = await custos(m, idCarona, 40, 6.2);
    // 40 km / 12 km/L * R$ 6,20 = 20,67 + manutencao 4,00 + taxa 5,00.
    assert.equal(c.body.custos.total, 29.67);
    assert.equal(c.body.custos.valorPorPassageiro, null);
    assert.equal((await concluir(m, idCarona)).status, 409);

    // Pedido so pendente tambem nao conta.
    await pedir(p, idCarona);
    assert.equal((await concluir(m, idCarona)).status, 409);

    // Aprovou e depois removeu o unico passageiro: volta a bloquear.
    await decidir(m, idCarona, p, 'aprovar');
    await decidir(m, idCarona, p, 'recusar');
    assert.equal((await concluir(m, idCarona)).status, 409);

    const carona = await api.db.Carona.findByPk(idCarona);
    assert.equal(carona.status, 'aberta');
    const cancelada = await api.req('PATCH', `/caronas/${idCarona}/cancelar`, { token: m.token });
    assert.equal(cancelada.status, 200);
  });

  test('unico passageiro saindo durante a conclusao: nunca conclui vazia', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { m, ps: [p], idCarona } = await cenario({ passageiros: 1 });
      await pedir(p, idCarona);
      await decidir(m, idCarona, p, 'aprovar');
      await custos(m, idCarona);
      const [fim] = await Promise.all([
        concluir(m, idCarona),
        api.req('DELETE', `/caronas/${idCarona}/pedir`, { token: p.token }),
      ]);
      const carona = await api.db.Carona.findByPk(idCarona);
      const cobrados = await api.db.CaronaUsuario.count({ where: { idCarona, status: 'aprovado' } });
      if (carona.status === 'concluida') {
        assert.equal(fim.status, 200);
        assert.equal(cobrados, 1);
      } else {
        assert.equal(fim.status, 409);
        assert.equal(carona.status, 'aberta');
      }
    }
  });

  test('chave pix do motorista so aparece para ele e para aprovados', async () => {
    const { m, ps: [aprovado, pendente], idCarona } = await cenario();
    await pedir(aprovado, idCarona);
    await pedir(pendente, idCarona);
    await decidir(m, idCarona, aprovado, 'aprovar');
    const ver = async (u) => (await api.req('GET', `/caronas/${idCarona}`, { token: u.token })).body.motorista.chavePix;
    assert.equal(await ver(m), 'motorista@pix');
    assert.equal(await ver(aprovado), 'motorista@pix');
    assert.equal(await ver(pendente), null);
  });

  test('cancelar e concluir ao mesmo tempo nao deixa carona cancelada com cobranca', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { m, ps: [p], idCarona } = await cenario({ passageiros: 1 });
      await pedir(p, idCarona);
      await decidir(m, idCarona, p, 'aprovar');
      await custos(m, idCarona);
      const [a, b] = await Promise.all([
        concluir(m, idCarona),
        api.req('PATCH', `/caronas/${idCarona}/cancelar`, { token: m.token }),
      ]);
      assert.deepEqual([a.status, b.status].sort(), [200, 409]);
      const carona = await api.db.Carona.findByPk(idCarona);
      const vinculo = await api.db.CaronaUsuario.findOne({ where: { idCarona } });
      if (carona.status === 'cancelada') assert.equal(vinculo.valorDevido, null);
      else assert.equal(Number(vinculo.valorDevido) > 0, true);
    }
  });

  test('passageiro saindo durante a conclusao nao bagunca o rateio', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { m, ps: [p1, p2], idCarona } = await cenario();
      for (const p of [p1, p2]) {
        await pedir(p, idCarona);
        await decidir(m, idCarona, p, 'aprovar');
      }
      await custos(m, idCarona);
      await Promise.all([
        concluir(m, idCarona),
        api.req('DELETE', `/caronas/${idCarona}/pedir`, { token: p2.token }),
      ]);
      const vinculos = await api.db.CaronaUsuario.findAll({ where: { idCarona, status: 'aprovado' } });
      const carona = await api.db.Carona.findByPk(idCarona);
      assert.equal(carona.status, 'concluida');
      // Valor por pessoa = total / (aprovados que ficaram + motorista).
      const esperado = vinculos.length === 2 ? 20.5 / 3 : 20.5 / 2;
      for (const v of vinculos) assert.equal(Number(v.valorDevido), Math.round(esperado * 100) / 100);
    }
  });
});

describe('listagem', () => {
  test('"minhas caronas" traz as de motorista e as de passageiro com o status do pedido', async () => {
    const { m, ps: [p], idCarona } = await cenario({ passageiros: 1 });
    await pedir(p, idCarona);
    const doMotorista = await api.req('GET', '/caronas', { token: m.token });
    assert.equal(doMotorista.body[0].papel, 'motorista');
    const doPassageiro = await api.req('GET', '/caronas', { token: p.token });
    assert.equal(doPassageiro.body[0].papel, 'passageiro');
    assert.equal(doPassageiro.body[0].meuStatus, 'pendente');
  });
});

describe('pagamento via comprovante', () => {
  async function concluida() {
    const c = await cenario();
    const [p1, p2] = c.ps;
    for (const p of [p1, p2]) {
      await pedir(p, c.idCarona);
      await decidir(c.m, c.idCarona, p, 'aprovar');
    }
    await custos(c.m, c.idCarona, 40, 6);
    await concluir(c.m, c.idCarona);
    return c;
  }
  const enviar = (p, id, conteudo = PNG, tipo = 'image/png') =>
    api.req('POST', `/caronas/${id}/comprovante`, { token: p.token, form: formComArquivo('comprovante', conteudo, tipo, 'c.png') });

  test('fluxo completo: envia, motorista ve, confirma e os saldos mudam', async () => {
    const { m, ps: [p1, p2], idCarona } = await concluida();
    const fin0 = await api.req('GET', '/usuarios/me/financeiro', { token: p1.token });
    assert.equal(fin0.body.aPagar.length, 1);
    assert.equal(fin0.body.aPagar[0].aguardandoConfirmacao, false);
    const valor = fin0.body.aPagar[0].valor;
    assert.equal(fin0.body.totalAPagar, valor);

    assert.equal((await api.req('POST', `/caronas/${idCarona}/passageiros/${p1.id}/confirmar-pagamento`, { token: m.token })).status, 409);
    assert.equal((await enviar(p1, idCarona, Buffer.from('<html>'))).status, 400);
    assert.equal((await enviar(p1, idCarona)).status, 200);
    assert.equal((await enviar(p1, idCarona)).status, 409);

    const fin1 = await api.req('GET', '/usuarios/me/financeiro', { token: p1.token });
    assert.equal(fin1.body.aPagar[0].aguardandoConfirmacao, true);

    const rota = `/caronas/${idCarona}/passageiros/${p1.id}/comprovante`;
    assert.equal((await api.req('GET', rota, { token: m.token })).status, 200);
    assert.equal((await api.req('GET', rota, { token: p1.token })).status, 200);
    assert.equal((await api.req('GET', rota, { token: p2.token })).status, 403);

    assert.equal((await api.req('POST', `/caronas/${idCarona}/passageiros/${p1.id}/confirmar-pagamento`, { token: p2.token })).status, 403);
    const conf = await api.req('POST', `/caronas/${idCarona}/passageiros/${p1.id}/confirmar-pagamento`, { token: m.token });
    assert.equal(conf.status, 200);
    assert.equal((await api.req('POST', `/caronas/${idCarona}/passageiros/${p1.id}/confirmar-pagamento`, { token: m.token })).status, 409);

    const finP = await api.req('GET', '/usuarios/me/financeiro', { token: p1.token });
    assert.equal(finP.body.saldoPago, valor);
    assert.equal(finP.body.aPagar.length, 0);
    const finM = await api.req('GET', '/usuarios/me/financeiro', { token: m.token });
    assert.equal(finM.body.saldoRecebido, valor);
    assert.equal(finM.body.aReceber.length, 1); // falta o p2
    assert.equal(finM.body.aReceber[0].idPassageiro, p2.id);
  });

  test('confirmacoes simultaneas creditam o saldo uma vez so', async () => {
    const { m, ps: [p1], idCarona } = await concluida();
    await enviar(p1, idCarona);
    const rota = `/caronas/${idCarona}/passageiros/${p1.id}/confirmar-pagamento`;
    const rs = await Promise.all([1, 2, 3].map(() => api.req('POST', rota, { token: m.token })));
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409]);
    const u = await api.db.Usuario.findByPk(p1.id);
    const v = await api.db.CaronaUsuario.findOne({ where: { idCarona, idPassageiro: p1.id } });
    assert.equal(Number(u.saldoPago), Number(v.valorDevido));
  });

  test('motorista recusa o comprovante e o passageiro reenvia', async () => {
    const { m, ps: [p1], idCarona } = await concluida();
    await enviar(p1, idCarona);
    const rec = await api.req('POST', `/caronas/${idCarona}/passageiros/${p1.id}/recusar-comprovante`, { token: m.token });
    assert.equal(rec.status, 200);
    assert.equal((await enviar(p1, idCarona)).status, 200);
  });

  test('comprovante so depois de concluida e so de aprovado', async () => {
    const { m, ps: [p1, p2], idCarona } = await cenario();
    await pedir(p1, idCarona);
    await decidir(m, idCarona, p1, 'aprovar');
    assert.equal((await enviar(p1, idCarona)).status, 409);
    await custos(m, idCarona);
    await concluir(m, idCarona);
    assert.equal((await enviar(p2, idCarona)).status, 403);
  });
});
