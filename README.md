# tcc_appViagem

Aplicativo de caronas universitárias (TCC). Monorepo com cliente Flutter (`Front-end/`) e API Node/Express (`Back-end/`).

## Estrutura

```
tcc_appViagem/
├── Front-end/                  Flutter (cliente: web, Android, iOS)
│   ├── lib/
│   │   ├── core/               Configuração, tema e utilitários
│   │   ├── domain/             Entidades, casos de uso, contratos de repositório
│   │   ├── data/               Datasources (REST/Socket.IO) e repositórios
│   │   └── presentation/       Controllers (Provider), páginas e widgets
│   └── test/                   Testes unitários e de widget
└── Back-end/                   Node + Express + Sequelize (MySQL) + Socket.IO
    ├── config/                 Banco, JWT e regras de negócio (security.js)
    ├── controllers/            Regras das rotas
    ├── routes/                 Rotas HTTP
    ├── models/                 Models Sequelize
    ├── migrations/             Migrations Sequelize
    ├── realtime/               Socket.IO (chat e avisos em tempo real)
    ├── utils/                  Uploads, rateio da carona, payloads
    └── tests/                  Testes unitários e de integração
```

A divisão segue Clean Architecture: `presentation` depende de `domain`; `data` implementa as
interfaces de `domain`; `domain` não conhece framework algum.

## Back-end (Node)

Pré-requisitos: Node ≥ 18 (para rodar os testes, Node ≥ 24) e MySQL 8.

```
cd Back-end
cp .env.example .env        # ajuste credenciais do MySQL e JWT_SECRET
npm install
npx sequelize-cli db:migrate
npx sequelize-cli db:seed:all   # cria o usuário admin do .env
npm run dev                 # ou: npm start
```

A API sobe em `http://localhost:${PORT}` (padrão 3000). Endpoint de saúde: `GET /health`.

Variáveis opcionais do `.env`:

| Variável | Padrão | Para quê |
|---|---|---|
| `TRUST_PROXY` | `loopback` | Em quem confiar para ler o IP real (`X-Forwarded-For`). `loopback` serve para ngrok/proxy na mesma máquina; use `1` atrás de um proxy de nuvem. |
| `RATE_LIMIT_GLOBAL` | `1000` | Requisições por IP a cada 15 min. |
| `RATE_LIMIT_LOGIN` | `10` | Tentativas de login **erradas** por IP a cada 15 min. |
| `RATE_LIMIT_REGISTRO` | `20` | Cadastros por IP a cada 15 min. |
| `DB_LOGGING` | `false` | `true` imprime cada consulta SQL. |
| `UPLOADS_DIR` | `Back-end/uploads` | Pasta das fotos de perfil e comprovantes. |

### Testes do back-end

Usam um banco separado, `<DB_NAME>_test`, criado e migrado automaticamente (o usuário do
`.env` precisa de permissão nele). O banco de desenvolvimento não é tocado.

```
cd Back-end
npm test            # unitários + integração (API real, banco de teste e Socket.IO)
npm run test:unit   # só os unitários (não precisam de banco)
```

## Front-end (Flutter)

Pré-requisitos: Flutter SDK ≥ 3.11.

```
cd Front-end
flutter pub get
flutter run --dart-define=API_BASE_URL=http://localhost:3000
```

O endereço da API vem de `API_BASE_URL` (padrão `http://localhost:3000`). No emulador Android use
`http://10.0.2.2:3000`. Para publicar, gere o build já apontando para a API de produção:

```
flutter build web --dart-define=API_BASE_URL=https://sua-api.exemplo.com
```

### Testes do front-end

```
cd Front-end
flutter test
```
