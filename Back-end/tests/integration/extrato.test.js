'use strict';

require('../helpers/setup');
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi, PNG, formComArquivo } = require('../helpers/api');

let api;
before(async () => { api = await iniciarApi(); });
after(async () => { await api.parar(); });

const SEMPRE = { de: '2000-01-01T00:00:00.000Z', ate: '2100-01-01T00:00:00.000Z' };
const extrato = (u, { de, ate }) =>
  api.req('GET', `/usuarios/me/extrato?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`, { token: u.token });
const diasAtras = (n) => new Date(Date.now() - n * 24 * 3600 * 1000);

// Motorista + 2 passageiros numa carona concluida (30 km a R$ 6 => 6,83 cada).
// O p1 paga (Pix confirmado); o p2 fica pendente.
async function caronaPaga() {
  const m = await api.criarUsuario('motorista');
  const p1 = await api.criarUsuario('passageiro');
  const p2 = await api.criarUsuario('passageiro');
  await api.criarCarro(m, { consumoMedio: 12 });
  const idGrupo = await api.criarGrupo(m, [p1, p2]);
  const idCarona = await api.anunciar(m, idGrupo, 'Faculdade');
  for (const p of [p1, p2]) {
    await api.req('POST', `/caronas/${idCarona}/pedir`, { token: p.token });
    await api.req('PATCH', `/caronas/${idCarona}/passageiros/${p.id}`, { token: m.token, body: { acao: 'aprovar' } });
  }
  await api.req('PATCH', `/caronas/${idCarona}/custos`, { token: m.token, body: { kmRodados: 30, valorLitro: 6 } });
  await api.req('PATCH', `/caronas/${idCarona}/concluir`, { token: m.token });
  await api.req('POST', `/caronas/${idCarona}/comprovante`, {
    token: p1.token, form: formComArquivo('comprovante', PNG, 'image/png', 'c.png'),
  });
  await api.req('POST', `/caronas/${idCarona}/passageiros/${p1.id}/confirmar-pagamento`, { token: m.token });
  return { m, p1, p2, idCarona };
}

describe('extrato por periodo', () => {
  test('valida o periodo e exige login', async () => {
    const u = await api.criarUsuario();
    for (const q of ['', '?de=2026-01-01', '?de=x&ate=y', '?de=2026-02-01T00:00:00Z&ate=2026-01-01T00:00:00Z', '?de=2026-01-01T00:00:00Z&ate=2026-01-01T00:00:00Z']) {
      const r = await api.req('GET', `/usuarios/me/extrato${q}`, { token: u.token });
      assert.equal(r.status, 400, q);
    }
    assert.equal((await api.req('GET', '/usuarios/me/extrato?de=2026-01-01T00:00:00Z&ate=2026-02-01T00:00:00Z')).status, 401);
  });

  test('motorista gasta a propria parte e ganha os Pix confirmados; pendente nao entra', async () => {
    const { m, p1, p2 } = await caronaPaga();
    const agora = { de: diasAtras(1).toISOString(), ate: new Date(Date.now() + 60000).toISOString() };

    const em = await extrato(m, agora);
    assert.equal(em.status, 200);
    assert.equal(em.body.totalGasto, 6.83); // a parte dele, sem Pix
    assert.equal(em.body.totalGanho, 6.83); // so o Pix do p1 (p2 pendente)
    assert.deepEqual(em.body.movimentos.map((x) => x.tipo).sort(), ['parte_motorista', 'recebimento']);
    const recebimento = em.body.movimentos.find((x) => x.tipo === 'recebimento');
    assert.equal(recebimento.pessoa, p1.nome);
    assert.equal(recebimento.destino, 'Faculdade');

    const e1 = await extrato(p1, agora);
    assert.equal(e1.body.totalGasto, 6.83);
    assert.equal(e1.body.totalGanho, 0);
    assert.equal(e1.body.movimentos[0].tipo, 'pagamento');
    assert.equal(e1.body.movimentos[0].pessoa, m.nome);

    const e2 = await extrato(p2, agora);
    assert.equal(e2.body.totalGasto, 0);
    assert.equal(e2.body.movimentos.length, 0);
  });

  test('cada valor entra no periodo da sua data', async () => {
    const { m, p1, idCarona } = await caronaPaga();
    // Pix do p1 confirmado ha 40 dias; carona concluida ha 400 dias.
    await api.db.CaronaUsuario.update({ dataPagamento: diasAtras(40) }, { where: { idCarona, idPassageiro: p1.id } });
    await api.db.Carona.update({ dataConclusao: diasAtras(400) }, { where: { idCarona } });

    const ultimos30 = { de: diasAtras(30).toISOString(), ate: new Date().toISOString() };
    const ultimos60 = { de: diasAtras(60).toISOString(), ate: new Date().toISOString() };
    const ultimos500 = { de: diasAtras(500).toISOString(), ate: new Date().toISOString() };

    assert.equal((await extrato(p1, ultimos30)).body.totalGasto, 0);
    assert.equal((await extrato(p1, ultimos60)).body.totalGasto, 6.83);

    const m60 = await extrato(m, ultimos60);
    assert.equal(m60.body.totalGanho, 6.83);
    assert.equal(m60.body.totalGasto, 0); // a parte dele foi ha 400 dias
    const m500 = await extrato(m, ultimos500);
    assert.equal(m500.body.totalGasto, 6.83);
    // Mais recente primeiro.
    assert.deepEqual(m500.body.movimentos.map((x) => x.tipo), ['recebimento', 'parte_motorista']);
  });

  test('somando todo o periodo, bate com os saldos do usuario', async () => {
    const { m, p1, p2 } = await caronaPaga();
    for (const u of [m, p1, p2]) {
      const e = await extrato(u, SEMPRE);
      const fin = await api.req('GET', '/usuarios/me/financeiro', { token: u.token });
      assert.equal(e.body.totalGasto, fin.body.saldoPago, u.nome);
      assert.equal(e.body.totalGanho, fin.body.saldoRecebido, u.nome);
    }
  });

  test('ninguem ve movimentos de outro usuario', async () => {
    await caronaPaga();
    const estranho = await api.criarUsuario('ambos');
    const e = await extrato(estranho, SEMPRE);
    assert.equal(e.body.movimentos.length, 0);
    assert.equal(e.body.totalGasto, 0);
    assert.equal(e.body.totalGanho, 0);
  });
});
