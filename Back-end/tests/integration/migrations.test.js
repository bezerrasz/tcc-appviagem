'use strict';

require('../helpers/setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize } = require('sequelize');
const { iniciarApi } = require('../helpers/api');
const valorMotorista = require('../../migrations/20261127120000-add-valor-motorista-to-carona');

let api;
before(async () => { api = await iniciarApi(); });
after(async () => { await api.parar(); });

test('parte do motorista: preenche caronas ja concluidas uma unica vez', async () => {
  const m = await api.criarUsuario('motorista');
  const p = await api.criarUsuario('passageiro');
  await api.criarCarro(m);
  const idGrupo = await api.criarGrupo(m, [p]);

  // Carona concluida "antiga": passageiro com valor fixado e sem a parte do
  // motorista registrada (como ficavam antes desta migration).
  const idCom = await api.anunciar(m, idGrupo);
  await api.db.Carona.update({ status: 'concluida' }, { where: { idCarona: idCom } });
  await api.db.CaronaUsuario.create({ idCarona: idCom, idPassageiro: p.id, status: 'aprovado', valorDevido: 9.5 });

  // Concluida sem passageiro e carona aberta: nao entram.
  const idSem = await api.anunciar(m, idGrupo);
  await api.db.Carona.update({ status: 'concluida' }, { where: { idCarona: idSem } });
  const idAberta = await api.anunciar(m, idGrupo);

  const qi = api.db.sequelize.getQueryInterface();
  await valorMotorista.up(qi, Sequelize);
  await valorMotorista.up(qi, Sequelize); // rodar de novo nao soma duas vezes

  const valor = async (id) => (await api.db.Carona.findByPk(id)).valorMotorista;
  assert.equal(Number(await valor(idCom)), 9.5);
  assert.equal(await valor(idSem), null);
  assert.equal(await valor(idAberta), null);
  const motorista = await api.db.Usuario.findByPk(m.id);
  assert.equal(Number(motorista.saldoPago), 9.5);
});
