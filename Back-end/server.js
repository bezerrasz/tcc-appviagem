require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit'); // 👈 1. Importamos a biblioteca do escudo

const { sequelize } = require('./models');
const authenticate = require('./middlewares/authenticate');
const fotoPerfil = require('./utils/foto_perfil');
const { initSocket } = require('./realtime/socket_server');
const healthRoutes = require('./routes/health');
const usuarioRoutes = require('./routes/usuario');
const authRoutes = require('./routes/auth');
const grupoRoutes = require('./routes/grupo/grupo');
const caronaRoutes = require('./routes/carona/carona');
const carroRoutes = require('./routes/carro/carro');

const app = express();

// Em quem confiar para ler o IP real do cliente (X-Forwarded-For). Antes era
// sempre 1 proxy: acessando a API direto (sem proxy na frente), qualquer um
// trocava o header a cada tentativa e escapava do limite de login. O padrao
// 'loopback' confia so em proxy na propria maquina (ex.: agente do ngrok);
// TRUST_PROXY no .env permite ajustar (ex.: 1 atras de um proxy de nuvem).
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

function parseTrustProxy(valor) {
  if (valor === undefined || valor === '') return 'loopback';
  if (valor === 'true') return true;
  if (valor === 'false') return false;
  const n = Number(valor);
  return Number.isInteger(n) ? n : valor;
}

// Limites configuraveis pelo .env (os testes automatizados usam valores
// proprios); sem a variavel vale o padrao.
function limiteEnv(nome, padrao) {
  const n = Number(process.env[nome]);
  return Number.isInteger(n) && n > 0 ? n : padrao;
}

// 2. Criamos o Escudo Global (Evita lentidão e queda da API inteira).
// 150 requisicoes/15 min travava o uso normal do app (chat, telas que
// recarregam, fotos); 1000 (~1 req/s) protege sem atrapalhar.
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // Janela de 15 minutos
  max: limiteEnv('RATE_LIMIT_GLOBAL', 1000),
  message: { error: 'RATE_LIMIT', message: 'Muitas requisições deste IP. Tente novamente mais tarde.' }
});

app.use(cors({
  origin: '*', 
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'ngrok-skip-browser-warning']
}));

// 3. Criamos o Escudo de Autenticação (Evita força bruta no login)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // Janela de 15 minutos
  max: limiteEnv('RATE_LIMIT_LOGIN', 10), // Limite de 10 tentativas de login por IP
  // So tentativas que falharam contam: quem acerta a senha nao e bloqueado.
  skipSuccessfulRequests: true,
  message: { error: 'RATE_LIMIT', message: 'Muitas tentativas de login. Bloqueado por 15 minutos por segurança.' }
});

// Cadastro: limite proprio (mais folgado), para nao criar contas em massa.
const registroLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: limiteEnv('RATE_LIMIT_REGISTRO', 20),
  message: { error: 'RATE_LIMIT', message: 'Muitos cadastros deste IP. Tente novamente mais tarde.' }
});

app.use(express.json());

// Fotos de perfil (uploads/profilePictures). So para usuarios autenticados:
// o app envia o token no header ao carregar a imagem. Apenas esta subpasta e
// exposta; os comprovantes Pix em uploads/comprovantes continuam privados.
app.use(
  '/uploads/profilePictures',
  authenticate,
  express.static(fotoPerfil.PASTA, {
    index: false,
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  }),
);

// 4. Aplicamos o escudo global no aplicativo todo, ANTES de abrir as rotas
app.use(globalLimiter);

app.use(healthRoutes);
app.use(usuarioRoutes);

// 5. Aplicamos o escudo mais forte APENAS nas rotas de login/cadastro
// (o authLimiter era criado mas nunca aplicado: o login ficava sem protecao
// contra forca bruta).
app.post('/auth/login', authLimiter);
app.post('/usuarios', registroLimiter);
app.use(authRoutes);

app.use(grupoRoutes);
app.use(caronaRoutes);
app.use(carroRoutes);

// Rota inexistente: responde no mesmo formato JSON do resto da API.
app.use((req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Rota nao encontrada.' });
});

// Erros que escapam dos controllers (ex.: JSON malformado no body). Sem isto o
// Express devolvia uma pagina HTML, que o app nao consegue interpretar.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'VALIDATION', message: 'JSON invalido no corpo da requisicao.' });
  }
  console.error('[server]', err);
  return res.status(err.status || 500).json({ error: 'INTERNAL', message: 'Erro interno.' });
});

// Servidor HTTP compartilhado entre Express e Socket.IO.
const httpServer = http.createServer(app);
const io = initSocket(httpServer);
// Disponibiliza o io para os controllers (ex: broadcast de mensagem nova).
app.set('io', io);

const port = Number(process.env.PORT) || 3000;

// So sobe o servidor quando executado direto (node server.js). Os testes
// importam o app e escolhem a propria porta.
if (require.main === module) {
  sequelize.authenticate()
    .then(() => {
      console.log(`Banco conectado: ${process.env.DB_NAME}`);
      httpServer.listen(port, () => {
        console.log(`API rodando em http://localhost:${port}`);
      });
    })
    .catch((err) => {
      console.error('Falha ao conectar no banco:', err.message);
      process.exit(1);
    });
}

module.exports = { app, httpServer, io };