require('dotenv').config();

const base = {
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  dialect: process.env.DB_DIALECT || 'mysql',
  // Cada consulta SQL era impressa no console, afogando os logs de erro.
  // DB_LOGGING=true no .env volta a mostrar as consultas.
  logging: process.env.DB_LOGGING === 'true' ? console.log : false,
};

module.exports = {
  development: base,
  test: { ...base, database: `${process.env.DB_NAME}_test` },
  production: base,
};
