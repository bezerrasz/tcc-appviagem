'use strict';

require('../helpers/setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const upload = require('../../utils/upload');
const { PNG } = require('../helpers/api');

function arquivoTemp(conteudo) {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sig-')), 'f');
  fs.writeFileSync(p, conteudo);
  return p;
}

test('assinatura confere o conteudo, nao o mimetype informado', async () => {
  assert.equal(await upload.assinaturaValida(arquivoTemp(PNG), 'image/png'), true);
  assert.equal(await upload.assinaturaValida(arquivoTemp('<html>'), 'image/png'), false);
  assert.equal(await upload.assinaturaValida(arquivoTemp('%PDF-1.7 ...'), 'application/pdf'), true);
  assert.equal(await upload.assinaturaValida(arquivoTemp(PNG), 'text/html'), false);
});

test('caminhoSeguro recusa nomes que saem da pasta', () => {
  const pasta = path.join(os.tmpdir(), 'pasta');
  assert.equal(upload.caminhoSeguro(pasta, 'foto.png'), path.join(pasta, 'foto.png'));
  assert.equal(upload.caminhoSeguro(pasta, '../.env'), null);
  assert.equal(upload.caminhoSeguro(pasta, '..\\.env'), process.platform === 'win32' ? null : path.join(pasta, '..\\.env'));
  assert.equal(upload.caminhoSeguro(pasta, ''), null);
  assert.equal(upload.caminhoSeguro(pasta, null), null);
});

test('uploads de teste vao para a pasta temporaria', () => {
  const pasta = upload.pastaDeUploads('x');
  assert.ok(pasta.startsWith(path.resolve(process.env.UPLOADS_DIR)));
});
