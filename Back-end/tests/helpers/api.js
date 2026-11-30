'use strict';

// Sobe a API real (Express + Socket.IO) numa porta livre, contra o banco de
// teste ja migrado e vazio, e oferece atalhos para as requisicoes.

// O banco de teste e migrado uma vez em tests/helpers/global_setup.js.

// Esvazia todas as tabelas (menos o controle de migrations).
async function limparBanco(sequelize) {
  const [tabelas] = await sequelize.query(
    'SELECT table_name AS nome FROM information_schema.tables WHERE table_schema = DATABASE()',
  );
  await sequelize.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const { nome } of tabelas) {
    // No Windows o MySQL guarda o nome em minusculas (sequelizemeta).
    if (nome.toLowerCase() !== 'sequelizemeta') await sequelize.query(`TRUNCATE TABLE \`${nome}\``);
  }
  await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
}

async function iniciarApi() {
  const { httpServer, io } = require('../../server');
  const db = require('../../models');
  await limparBanco(db.sequelize);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${httpServer.address().port}`;

  async function parar() {
    io.close();
    await new Promise((resolve) => httpServer.close(() => resolve()));
    await db.sequelize.close();
  }

  return { base, db, parar, ...atalhos(base) };
}

function atalhos(base) {
  async function req(method, rota, { token, body, form, headers = {} } = {}) {
    const h = { ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const r = await fetch(base + rota, { method, headers: h, body: payload });
    const texto = await r.text();
    let json;
    try { json = JSON.parse(texto); } catch { json = texto; }
    return { status: r.status, body: json, headers: r.headers };
  }

  let seq = 0;
  // Cadastra e loga um usuario novo. Retorna { id, token, nome, email }.
  async function criarUsuario(tipo = 'ambos', extra = {}) {
    seq += 1;
    const sufixo = `${process.pid}${seq}`;
    const nome = extra.nome || `user${sufixo}`;
    const dados = {
      nome,
      email: `${nome}@teste.com`,
      senha: 'senha123',
      cpf: String(10000000000 + Number(sufixo) % 89999999999).padStart(11, '0'),
      dataNascimento: '1995-03-10',
      tipo,
      ...extra,
    };
    const cad = await req('POST', '/usuarios', { body: dados });
    if (cad.status !== 201) throw new Error(`cadastro falhou: ${JSON.stringify(cad.body)}`);
    const login = await req('POST', '/auth/login', { body: { identificador: dados.email, senha: dados.senha } });
    return { id: cad.body.idUsuario, token: login.body.token, nome, email: dados.email };
  }

  async function criarGrupo(dono, membros = []) {
    const g = await req('POST', '/grupos', { token: dono.token, body: { nome: `Grupo ${++seq}` } });
    for (const m of membros) {
      await req('POST', `/grupos/${g.body.idGrupo}/membros`, { token: dono.token, body: { idUsuario: m.id } });
    }
    return g.body.idGrupo;
  }

  async function criarCarro(dono, extra = {}) {
    seq += 1;
    const placa = `TST${seq % 10}A${String(seq % 100).padStart(2, '0')}`;
    const r = await req('POST', '/carros', {
      token: dono.token,
      body: { marca: 'Fiat', modelo: 'Uno', cor: 'Prata', placa, anoFabricacao: 2015, capacidade: 5, consumoMedio: 12, ...extra },
    });
    if (r.status !== 201) throw new Error(`carro falhou: ${JSON.stringify(r.body)}`);
    return r.body;
  }

  async function anunciar(motorista, idGrupo, destino = 'Faculdade') {
    const r = await req('POST', `/grupos/${idGrupo}/caronas`, { token: motorista.token, body: { destino } });
    if (r.status !== 201) throw new Error(`anuncio falhou: ${JSON.stringify(r.body)}`);
    return r.body.carona.idCarona;
  }

  return { req, criarUsuario, criarGrupo, criarCarro, anunciar };
}

// PNG 1x1 valido (assinatura conferida pelo backend).
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c10000000049454e44ae426082',
  'hex',
);

function formComArquivo(campo, conteudo, tipo, nome) {
  const form = new FormData();
  form.append(campo, new Blob([conteudo], { type: tipo }), nome);
  return form;
}

module.exports = { iniciarApi, PNG, formComArquivo };
