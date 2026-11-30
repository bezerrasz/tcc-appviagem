'use strict';

// Roda uma vez antes de todos os arquivos de teste (node --test-global-setup):
// cria o banco de teste e aplica as migrations. Feito aqui, e nao em cada
// arquivo, para que dois processos de teste nunca migrem ao mesmo tempo.

require('./setup');
const { execSync } = require('child_process');
const path = require('path');
const mysql = require('mysql2/promise');
const { NOME_BANCO } = require('./setup');

async function globalSetup() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${NOME_BANCO}\` CHARACTER SET utf8mb4`);
  await conn.end();
  execSync('npx sequelize-cli db:migrate --env test', {
    cwd: path.resolve(__dirname, '..', '..'),
    stdio: 'pipe',
    env: process.env,
  });
}

module.exports = { globalSetup };
