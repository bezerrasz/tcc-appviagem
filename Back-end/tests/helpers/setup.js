'use strict';

// Ambiente dos testes. Deve ser o PRIMEIRO require de cada arquivo de teste:
// config/config.js e os models leem estas variaveis ao serem carregados.
//
// Usa o banco "<DB_NAME>_test" (config.test), nunca o de desenvolvimento, e
// uma pasta temporaria de uploads.

const os = require('os');
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env'), quiet: true });

process.env.NODE_ENV = 'test';
process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tcc-uploads-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'segredo-dos-testes';
// Limites altos por padrao: os testes fazem muitas requisicoes do mesmo IP.
// O teste de rate limit define os seus antes de carregar o servidor.
process.env.RATE_LIMIT_GLOBAL = process.env.RATE_LIMIT_GLOBAL || '100000';
process.env.RATE_LIMIT_LOGIN = process.env.RATE_LIMIT_LOGIN || '100000';
process.env.RATE_LIMIT_REGISTRO = process.env.RATE_LIMIT_REGISTRO || '100000';

const NOME_BANCO = `${process.env.DB_NAME}_test`;

module.exports = { NOME_BANCO };
