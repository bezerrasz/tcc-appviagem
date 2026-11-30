'use strict';

require('../helpers/setup');
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi, PNG, formComArquivo } = require('../helpers/api');

let api;
before(async () => { api = await iniciarApi(); });
after(async () => { await api.parar(); });

function dataHaAnos(anos, deltaDias = 0) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - anos);
  d.setDate(d.getDate() + deltaDias);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const base = (n) => ({
  nome: `cad${n}`,
  email: `cad${n}@teste.com`,
  senha: 'senha123',
  cpf: String(20000000000 + n),
  dataNascimento: '1990-01-01',
  tipo: 'passageiro',
});

describe('cadastro', () => {
  test('cadastra e nao devolve hash nem cpf', async () => {
    const r = await api.req('POST', '/usuarios', { body: base(1) });
    assert.equal(r.status, 201);
    assert.equal(r.body.nome, 'cad1');
    assert.equal(r.body.senhaHash, undefined);
    assert.equal(r.body.cpf, undefined);
  });

  test('e-mail, cpf e nome duplicados dao 409 com o campo', async () => {
    await api.req('POST', '/usuarios', { body: base(2) });
    const email = await api.req('POST', '/usuarios', { body: { ...base(3), email: 'CAD2@teste.com' } });
    assert.equal(email.status, 409);
    assert.equal(email.body.details.campo, 'email');
    const cpf = await api.req('POST', '/usuarios', { body: { ...base(4), cpf: base(2).cpf } });
    assert.equal(cpf.body.details.campo, 'cpf');
    const nome = await api.req('POST', '/usuarios', { body: { ...base(5), nome: 'CAD2' } });
    assert.equal(nome.body.details.campo, 'nome');
  });

  test('campos longos demais ou de tipo errado dao 400, nao 500', async () => {
    const casos = [
      { nome: 'x'.repeat(121) },
      { email: `${'a'.repeat(180)}@t.com` },
      { senha: 'a'.repeat(73) },
      { nome: 123, email: 5, senha: 1, cpf: {}, dataNascimento: 7, tipo: 'x' },
      { dataNascimento: 'nao-e-data' },
      { tipo: 'admin' },
    ];
    let n = 10;
    for (const extra of casos) {
      const r = await api.req('POST', '/usuarios', { body: { ...base(n++), ...extra } });
      assert.equal(r.status, 400, JSON.stringify(extra).slice(0, 60));
      assert.equal(r.body.error, 'VALIDATION');
    }
  });

  test('idade minima de 18 anos respeita o dia do aniversario', async () => {
    const amanha = await api.req('POST', '/usuarios', { body: { ...base(30), dataNascimento: dataHaAnos(18, 1) } });
    assert.equal(amanha.status, 400);
    assert.ok(amanha.body.details.dataNascimento);
    const hoje = await api.req('POST', '/usuarios', { body: { ...base(31), dataNascimento: dataHaAnos(18) } });
    assert.equal(hoje.status, 201);
  });
});

describe('login e sessao', () => {
  test('loga por e-mail (sem diferenciar maiusculas) ou por nome', async () => {
    const u = await api.criarUsuario('ambos');
    const porEmail = await api.req('POST', '/auth/login', { body: { identificador: u.email.toUpperCase(), senha: 'senha123' } });
    assert.equal(porEmail.status, 200);
    assert.ok(porEmail.body.token);
    const porNome = await api.req('POST', '/auth/login', { body: { identificador: u.nome, senha: 'senha123' } });
    assert.equal(porNome.status, 200);
  });

  test('senha errada, usuario inexistente e corpo invalido dao 401', async () => {
    const u = await api.criarUsuario();
    for (const body of [
      { identificador: u.email, senha: 'errada123' },
      { identificador: 'ninguem@t.com', senha: 'senha123' },
      { identificador: 123, senha: 'x' },
      { identificador: { $ne: 1 }, senha: { $ne: 1 } },
      {},
    ]) {
      const r = await api.req('POST', '/auth/login', { body });
      assert.equal(r.status, 401, JSON.stringify(body));
    }
  });

  test('/auth/me devolve o usuario completo (usado para restaurar a sessao)', async () => {
    const u = await api.criarUsuario('motorista');
    const r = await api.req('GET', '/auth/me', { token: u.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.usuario.idUsuario, u.id);
    assert.equal(r.body.usuario.tipo, 'motorista');
    assert.equal(r.body.user.idUsuario, u.id);
  });

  test('token invalido ou de usuario desativado e recusado', async () => {
    const r = await api.req('GET', '/auth/me', { token: 'abc' });
    assert.equal(r.status, 401);
    const u = await api.criarUsuario();
    await api.db.Usuario.update({ ativo: false }, { where: { idUsuario: u.id } });
    const desativado = await api.req('GET', '/auth/me', { token: u.token });
    assert.equal(desativado.status, 401);
    const login = await api.req('POST', '/auth/login', { body: { identificador: u.email, senha: 'senha123' } });
    assert.equal(login.status, 401);
    assert.match(login.body.message, /inativo/i);
  });
});

describe('perfil', () => {
  test('atualiza chave pix, e-mail e data; valida cada campo', async () => {
    const u = await api.criarUsuario();
    const ok = await api.req('PATCH', '/usuarios/me', { token: u.token, body: { chavePix: ' minha@pix ' } });
    assert.equal(ok.body.chavePix, 'minha@pix');
    const remove = await api.req('PATCH', '/usuarios/me', { token: u.token, body: { chavePix: '' } });
    assert.equal(remove.body.chavePix, null);
    const longa = await api.req('PATCH', '/usuarios/me', { token: u.token, body: { chavePix: 'x'.repeat(78) } });
    assert.equal(longa.status, 400);
    const email = await api.req('PATCH', '/usuarios/me', { token: u.token, body: { email: 'invalido' } });
    assert.equal(email.status, 400);
    const menor = await api.req('PATCH', '/usuarios/me', { token: u.token, body: { dataNascimento: dataHaAnos(10) } });
    assert.equal(menor.status, 400);
  });

  test('trocar para e-mail de outro usuario da 409', async () => {
    const a = await api.criarUsuario();
    const b = await api.criarUsuario();
    const r = await api.req('PATCH', '/usuarios/me', { token: b.token, body: { email: a.email } });
    assert.equal(r.status, 409);
  });

  test('foto de perfil: aceita imagem real e recusa arquivo disfarcado', async () => {
    const u = await api.criarUsuario();
    const ok = await api.req('PUT', '/usuarios/me/foto', { token: u.token, form: formComArquivo('foto', PNG, 'image/png', 'a.png') });
    assert.equal(ok.status, 200);
    assert.match(ok.body.fotoPerfil, new RegExp(`^${u.id}-\\d+\\.png$`));
    const falsa = await api.req('PUT', '/usuarios/me/foto', { token: u.token, form: formComArquivo('foto', Buffer.from('<script>'), 'image/png', 'x.png') });
    assert.equal(falsa.status, 400);
    const semAuth = await api.req('GET', `/uploads/profilePictures/${ok.body.fotoPerfil}`);
    assert.equal(semAuth.status, 401);
    const comAuth = await api.req('GET', `/uploads/profilePictures/${ok.body.fotoPerfil}`, { token: u.token });
    assert.equal(comAuth.status, 200);
  });
});

describe('busca de usuarios', () => {
  test('exige termo minimo, mascara o e-mail e trata curingas como texto', async () => {
    const u = await api.criarUsuario('ambos', { nome: 'buscavel_unico' });
    const curto = await api.req('GET', '/usuarios?busca=b', { token: u.token });
    assert.deepEqual(curto.body, []);
    const achou = await api.req('GET', '/usuarios?busca=buscavel', { token: u.token });
    assert.equal(achou.body.length, 1);
    assert.equal(achou.body[0].email, 'bus***@teste.com');
    for (const curinga of ['%25%25', '__', '%25_']) {
      const r = await api.req('GET', `/usuarios?busca=${curinga}`, { token: u.token });
      assert.deepEqual(r.body, [], curinga);
    }
  });
});
