# Guia Completo de Primeira Execução e Instalação — FIPP21 Blackjack Multiplayer

Este guia explica passo a passo como **preparar o ambiente, instalar todas as bibliotecas, configurar o `.env`, inicializar o banco de dados MySQL 8, executar o back-end + front-end e rodar os 85 testes automatizados** em uma máquina limpa.

> **Links relacionados:** [`README.md`](../README.md) · [`apresentação.md`](../apresentação.md) · [`relatorio_tecnico.md`](../relatorio_tecnico.md) · [`docs/RELATORIO_QA_E2E.md`](RELATORIO_QA_E2E.md) · [`agents.md`](../agents.md)

---

## Sumário

1. [Pré-requisitos do Sistema](#1-pré-requisitos-do-sistema)
2. [Passo 1 — Clonar o Repositório e Selecionar a Branch](#2-passo-1--clonar-o-repositório-e-selecionar-a-branch)
3. [Passo 2 — Instalar as Bibliotecas (`npm install`)](#3-passo-2--instalar-as-bibliotecas-npm-install)
4. [Passo 3 — Configurar as Variáveis de Ambiente (`.env`)](#4-passo-3--configurar-as-variáveis-de-ambiente-env)
5. [Passo 4 — Subir e Inicializar o Banco MySQL 8 (`banco.sql`)](#5-passo-4--subir-e-inicializar-o-banco-mysql-8-bancosql)
6. [Passo 5 — Executar a Aplicação (Desenvolvimento ou Produção)](#6-passo-5--executar-a-aplicação-desenvolvimento-ou-produção)
7. [Passo 6 — Rodar os 85 Testes Automatizados](#7-passo-6--rodar-os-85-testes-automatizados)
8. [Passo 7 — Checklist de Verificação do Primeiro Acesso](#8-passo-7--checklist-de-verificação-do-primeiro-acesso)
9. [Solução de Problemas Comuns (Troubleshooting)](#9-solução-de-problemas-comuns-troubleshooting)

---

## 1. Pré-requisitos do Sistema

Certifique-se de ter as ferramentas abaixo instaladas antes de começar:

| Ferramenta | Versão Mínima | Versão Recomendada | Motivo Técnico |
| :--- | :---: | :---: | :--- |
| **Node.js** | **`20.12.0`** | **`22 LTS`** | O arquivo [`database/db.js`](../database/db.js) usa `process.loadEnvFile()` nativo (adicionado no Node `20.12` / `21.7` / `22+`), além de `node:test` nativo e Next.js `16.5.1`. |
| **npm** | `10.0+` | Incluído no Node 22 | Gerenciamento de pacotes e execução dos scripts de `package.json`. |
| **Git** | `2.30+` | Última estável | Clonagem do repositório e troca de branch. |
| **Banco de Dados** | **MySQL `8.0`** | **Docker Compose** *(ou MySQL 8 local/nuvem)* | Persistência das 7 tabelas oficiais definidas em [`banco.sql`](../banco.sql). |

Verifique suas versões no terminal:

```bash
node -v    # deve retornar v20.12.0 ou superior (ex.: v22.x)
npm -v     # deve retornar 10.x ou superior
git --version
```

> **Atenção:** Se o `node -v` retornar versão inferior à `20.12.0` (ex.: Node 18 ou 20.10), atualize o Node.js via [nodejs.org](https://nodejs.org/), `nvm install 22 && nvm use 22` ou gerenciador de pacotes do seu sistema operacional antes de prosseguir.

---

## 2. Passo 1 — Clonar o Repositório e Selecionar a Branch

```bash
git clone https://github.com/ryan-ggarcia/black-jack.git
cd black-jack
git checkout jogoApresentacao
```

Confirme que está na raiz do projeto contendo `package.json`, `server.js` e `banco.sql`:

```bash
ls -la
```

---

## 3. Passo 2 — Instalar as Bibliotecas (`npm install`)

O projeto unifica front-end e back-end em um único [`package.json`](../package.json) (ESM `"type": "module"`). Basta executar **um único comando** na raiz:

```bash
npm install
```

### Inventário das Bibliotecas Instaladas (`package.json`)

| Biblioteca | Versão | Camada | Função no FIPP21 |
| :--- | :---: | :---: | :--- |
| **`next`** | `^16.5.1` | Front-end | Framework React com App Router (`app/(public)` e `app/(private)`), roteamento dinâmico (`/mesa/[id]`) e build otimizado Turbopack. |
| **`react`** | `^19.3.0` | Front-end | Biblioteca de componentes, hooks e Context API (`Auth`, `Socket`, `Theme`, `Economia`). |
| **`react-dom`** | `^19.3.0` | Front-end | Renderização DOM e hidratação das páginas React 19. |
| **`express`** | `^4.22.3` | Back-end | Servidor da API RESTful (`/api/auth`, `/api/salas`, `/api/economia`, `/api/docs`, `/api/health`) e middlewares de erro/CORS. |
| **`socket.io`** | `^4.7.4` | Back-end | Servidor WebSocket bidirecional com salas isoladas, autenticação JWT no handshake e confirmação `ack`. |
| **`socket.io-client`** | `^4.7.4` | Front-end | Cliente WebSocket com reconexão automática e envio de JWT na autenticação da conexão. |
| **`mysql2`** | `^3.24.5` | Back-end | Driver MySQL 8 com suporte a `promise`, pool de conexões e *prepared statements* (proteção contra SQL Injection). |
| **`jsonwebtoken`** | `^9.0.3` | Back-end | Geração e verificação de tokens JWT (HS256) compartilhados entre REST e Socket.IO. |

> **Observação sobre dependências de teste e criptografia:** O projeto utiliza **`node:test`** e **`node:assert`** (testes) e **`node:crypto`** (`scrypt` + `timingSafeEqual` para senhas), todos **nativos do Node.js**, sem exigir bibliotecas externas extras de teste ou hashing.

---

## 4. Passo 3 — Configurar as Variáveis de Ambiente (`.env`)

Crie o arquivo `.env` na raiz do projeto copiando o modelo oficial [`.env.example`](../.env.example):

```bash
# Linux / macOS
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Abra o `.env` e ajuste os valores conforme o seu ambiente.

### Tabela Completa de Variáveis de Ambiente

| Variável | Obrigatória? | Valor Padrão (`.env.example`) | Descrição |
| :--- | :---: | :--- | :--- |
| `DB_HOST` | Sim | `127.0.0.1` | Endereço IP ou hostname do servidor MySQL 8. |
| `DB_PORT` | Sim | `3306` | Porta TCP do MySQL 8. |
| `DB_NAME` | Sim | `blackjack` | Nome do schema/banco onde `banco.sql` foi importado. |
| `DB_USER` | Sim | `fipp21` | Usuário MySQL com permissão de leitura/escrita no banco. *(No Docker, não use `root` em `DB_USER`.)* |
| `DB_PASSWORD` | Sim | `fipp21_dev_password` | Senha do usuário `DB_USER`. |
| `MYSQL_ROOT_PASSWORD` | Somente Docker | `root_dev_password` | Senha do usuário `root` dentro do container MySQL 8 do `docker-compose.yml`. |
| `PORT` | Não | `5000` | Porta HTTP/WebSocket do servidor back-end Express + Socket.IO. |
| `JWT_SECRET` | Recomendada | `substitua_por_uma_chave_secreta_forte_em_producao` | Chave secreta usada para assinar e validar tokens JWT. Em produção, use uma string aleatória longa (ex.: `openssl rand -hex 32`). |
| `NODE_ENV` | Não | `development` | Ambiente de execução (`development`, `production` ou `test`). |
| `NEXT_PUBLIC_API_URL` | Não | `http://localhost:5000` | URL base da API REST consumida pelo navegador. Só precisa alterar se o back-end rodar em outro host/porta. |
| `NEXT_PUBLIC_SOCKET_URL` | Não | `http://localhost:5000` | URL do servidor Socket.IO (se omitida, herda `NEXT_PUBLIC_API_URL`). |
| `SALA_EXPIRACAO_HORAS` | Opcional | `12` | Horas sem atividade real para expirar uma sala automaticamente. |
| `SALA_VERIFICACAO_INTERVALO_MS` | Opcional | `300000` | Intervalo em ms da varredura periódica de salas expiradas (`5 min`). |
| `SALA_LIMITE_ENCERRAMENTO_MS` | Opcional | `3500` | Pausa em ms após a última rodada antes de fechar uma sala com limite de rodadas. |
| `RESGATE_COOLDOWN_HORAS` | Opcional | `12` | Intervalo em horas entre resgates gratuitos de `+400` fichas. |

> **Segurança:** O arquivo `.env` está listado em [`.gitignore`](../.gitignore) e **nunca** deve ser commitado com senhas reais.

---

## 5. Passo 4 — Subir e Inicializar o Banco MySQL 8 (`banco.sql`)

Escolha **uma** das duas opções abaixo conforme sua infraestrutura:

### Opção A (Recomendada) — MySQL 8 Automático via Docker Compose

O arquivo [`docker-compose.yml`](../docker-compose.yml) já cria o banco `blackjack`, configura o usuário dedicado `fipp21` e **importa automaticamente [`banco.sql`](../banco.sql)** na primeira inicialização:

```bash
# 1. Subir o container MySQL 8 em segundo plano
docker compose up -d

# 2. Aguardar o status ficar "(healthy)" (cerca de 10 a 20 segundos na 1ª vez)
docker compose ps

# 3. (Opcional) Confirmar que as 7 tabelas foram criadas
docker compose exec mysql mysql -u fipp21 -pfipp21_dev_password -e "USE blackjack; SHOW TABLES;"
```

Você deve ver exatamente **7 tabelas**:
`tb_aposta`, `tb_carta`, `tb_participante`, `tb_rodada`, `tb_sala`, `tb_turno` e `tb_usuario`.

> **Dica:** Para resetar o banco Docker do zero no futuro (apagando o volume e reimportando `banco.sql`):
> `docker compose down -v && docker compose up -d`

---

### Opção B — MySQL 8 Local (ou Instância em Nuvem)

Se você já possui MySQL 8 instalado localmente ou usa um banco hospedado na nuvem:

1. Atualize `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e `DB_PASSWORD` no arquivo `.env`.
2. Crie o banco (caso ainda não exista) e importe o schema oficial [`banco.sql`](../banco.sql):

```bash
# Exemplo via linha de comando (substitua usuário, host e nome do banco se necessário)
mysql -h 127.0.0.1 -P 3306 -u root -p -e "CREATE DATABASE IF NOT EXISTS blackjack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -h 127.0.0.1 -P 3306 -u root -p blackjack < banco.sql
```

> **Alternativa gráfica (MySQL Workbench / DBeaver):** conecte-se ao seu servidor MySQL, selecione o schema definido em `DB_NAME`, abra o arquivo `banco.sql` e execute o script completo.

---

## 6. Passo 5 — Executar a Aplicação (Desenvolvimento ou Produção)

A aplicação roda com **2 processos** em terminais separados: o **Back-end** (`porta 5000`) e o **Front-end Next.js** (`porta 3000`).

### Modo A — Desenvolvimento (com Hot Reload no Front-end)

**Terminal 1 — Back-end (API REST + Socket.IO na porta `5000`):**
```bash
npm start
```
Saída esperada:
```text
Servidor Blackjack (API + Socket.IO) rodando na porta 5000
Documentação Swagger disponível em http://localhost:5000/api/docs
```

**Terminal 2 — Front-end Next.js (porta `3000`):**
```bash
npm run dev
```
Saída esperada:
```text
▲ Next.js 16.5.1 (Turbopack)
- Local: http://localhost:3000
✓ Ready in ...ms
```

---

### Modo B — Produção (Recomendado para Apresentação à Banca)

O modo produção gera bundles otimizados sem recompilação durante a demonstração:

**Terminal 1 — Back-end (porta `5000`):**
```bash
npm start
```

**Terminal 2 — Build e servidor otimizado do Front-end (porta `3000`):**
```bash
npm run build
npm run start:web
```

### URLs Principais após Subir

| Serviço | Endereço | Descrição |
| :--- | :--- | :--- |
| **Aplicação Web (Front-end)** | `http://localhost:3000` | Landing page, Cadastro, Login, Como Jogar, Lobby, Mesa e Fichas |
| **API REST + Socket.IO** | `http://localhost:5000` | Endpoints `/api/*` e WebSocket multiplayer |
| **Documentação Swagger UI** | `http://localhost:5000/api/docs` | Especificação OpenAPI `2.0.0` interativa |
| **Health Check** | `http://localhost:5000/api/health` | Status operacional do servidor back-end |

---

## 7. Passo 6 — Rodar os 85 Testes Automatizados

A suíte automatizada executa **100% em memória** (`NODE_ENV=test` + [`tests/mockPool.js`](../tests/mockPool.js)) — **não precisa do MySQL rodando** e não altera nenhum registro real nem arquivo em `data/`.

```bash
npm test
```
*(O comando equivalente `npm run test:security` executa exatamente a mesma suíte completa.)*

Saída esperada:
```text
ℹ tests 85
ℹ suites 17
ℹ pass 85
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
```

> Os **85 testes** cobrem segurança REST/JWT/SQLi, integridade financeira/concorrência, máquina de estados do Blackjack, regras de salas (`1..12` jogadores, `1..50` rodadas, expiração 12h), economia de fichas/Moedas 21 e regressão dos 12 problemas E2E (`REG-01`..`REG-17`).

---

## 8. Passo 7 — Checklist de Verificação do Primeiro Acesso

Siga este roteiro de 2 minutos para confirmar que tudo está funcionando perfeitamente:

1. **Verificar API:** abra `http://localhost:5000/api/health` → deve responder `{"status":"online","service":"blackjack-backend"}`.
2. **Verificar Swagger:** abra `http://localhost:5000/api/docs` → deve listar as rotas de `Auth`, `Salas` (incluindo `/api/salas/minhas`) e `Economia`.
3. **Criar primeira conta:** acesse `http://localhost:3000/cadastro`, crie um usuário e faça login. Você será direcionado ao `/lobby` com saldo inicial de **`R$ 1.000,00`** (`1.000 fichas`).
4. **Criar uma sala personalizada:** clique em **"Criar nova sala"**, informe um nome, limite de jogadores (ex.: `4`, máximo `12`) e limite de rodadas (ex.: `3` ou `Ilimitada`).
5. **Jogar uma rodada:** entre na mesa (`/mesa/[id]`), monte uma aposta acumulativa clicando nas fichas (`10`, `25`, `50`, `100`, `500`), clique em **"Confirmar aposta"** e teste **Pedir (`H`)**, **Dobrar (`D`)** ou **Parar (`S`)**.
6. **Testar Economia (`/fichas`):** clique na pílula da carteira no cabeçalho (ou acesse `/fichas`), clique em **"Resgatar +400 fichas"** e verifique o saldo atualizado instantaneamente junto com o cronômetro regressivo de `12h` (`HH:MM:SS`).
7. **Testar Multiplayer (opcional):** abra uma janela anônima em `http://localhost:3000/cadastro`, crie uma segunda conta e entre na mesma mesa pelo **ID da sala** para ver cartas, apostas e turnos sincronizados ao vivo.

---

## 9. Solução de Problemas Comuns (Troubleshooting)

| Erro / Sintoma | Causa Provável | Solução |
| :--- | :--- | :--- |
| **`TypeError: process.loadEnvFile is not a function`** | Versão do Node.js abaixo de `20.12.0`. | Atualize para **Node.js `20.12+` ou `22 LTS`** (`node -v`). |
| **Container Docker MySQL reinicia em loop com erro `MYSQL_USER="root"`** | `.env` configurado com `DB_USER=root` junto ao `docker-compose.yml`. | Use `DB_USER=fipp21` (como no `.env.example`), rode `docker compose down -v` e depois `docker compose up -d`. |
| **`Error: connect ECONNREFUSED 127.0.0.1:3306`** | MySQL não está rodando ou ainda está inicializando. | Rode `docker compose ps` (aguarde `healthy`) ou verifique se o serviço MySQL local está ativo na porta `DB_PORT`. |
| **`ER_ACCESS_DENIED_ERROR` ao iniciar ou cadastrar** | `DB_USER` ou `DB_PASSWORD` no `.env` não conferem com o MySQL. | Confira as credenciais no `.env`. Se estiver usando Docker após mudar a senha, recrie o volume com `docker compose down -v && docker compose up -d`. |
| **`ER_NO_SUCH_TABLE: Table 'blackjack.tb_usuario' doesn't exist`** | O script `banco.sql` ainda não foi importado no schema `DB_NAME`. | No MySQL local, execute `mysql -u <user> -p <DB_NAME> < banco.sql`. No Docker, verifique se o volume foi criado com a montagem de `banco.sql` (`docker compose down -v && docker compose up -d`). |
| **`EADDRINUSE: address already in use :::5000` (ou `3000`)** | Outro processo já está ocupando a porta `5000` ou `3000`. | Encerre o processo anterior (Linux/macOS: `lsof -i :5000`; Windows: `netstat -ano \| findstr :5000`) ou altere `PORT` no `.env` e `NEXT_PUBLIC_API_URL` correspondentes. |
| **Erro de hidratação ou página antiga após atualizar branch** | Cache antigo na pasta `.next`. | Apague a pasta `.next` (`rm -rf .next`), rode `npm run build` (ou `npm run dev`) novamente. |
| **Acesso a partir de outro computador/celular na rede local falha na API** | `NEXT_PUBLIC_API_URL` apontando para `localhost:5000` no dispositivo remoto. | No `.env`, defina `NEXT_PUBLIC_API_URL=http://<IP_DA_MAQUINA>:5000` e `NEXT_PUBLIC_SOCKET_URL=http://<IP_DA_MAQUINA>:5000`, e reinicie o Next.js. |
| **Sem internet durante a apresentação (Deck of Cards API inacessível)** | Sem acesso externo para `deckofcardsapi.com`. | **Nenhuma ação necessária:** o [`services/deckService.js`](../services/deckService.js) ativa automaticamente o fallback local embaralhado com **Fisher-Yates** em `1800ms`. |
