# FIPP21 — Blackjack Multiplayer

Plataforma fullstack de **Blackjack (21) multiplayer em tempo real**, construída com **Next.js 16 + React 19** no front-end, **Node.js + Express + Socket.IO v4** no back-end e **MySQL 8** para persistência.

O jogador cria sua conta, acessa o Lobby (com suporte a temas **Claro e Escuro**), pode criar mesas configurando **limite de jogadores (1 a 12)** e **limite de rodadas (Ilimitada ou 1 a 50)**, acompanha quem está jogando em tempo real na aba **`Minhas salas`**, joga partidas com **apostas acumulativas**, **soma automática de cartas (Soft/Hard)** e **Dobrar (`Double Down`)**, além de acumular **Moedas 21** e resgatar **+400 fichas grátis a cada 12 horas** na página **`/fichas`**.

> **Guias e Documentação para Avaliação:**
> - **Apresentação dinâmica (regras de negócio, gráficos e tempo real):** [`apresentação.md`](apresentação.md)
> - **Relatório técnico completo (arquitetura, banco, concorrência, segurança e testes):** [`relatorio_tecnico.md`](relatorio_tecnico.md)
> - **Primeira execução & instalação:** [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md)
> - **Relatório de QA & testes E2E (`85` unitários + `35` E2E ao vivo):** [`docs/RELATORIO_QA_E2E.md`](docs/RELATORIO_QA_E2E.md)
> - **Histórico consolidado de agentes de IA & skills:** [`agents.md`](agents.md)

---

## Sumário

- [Banco de dados](#banco-de-dados)
- [Competências funcionais](#competências-funcionais)
- [Competências tecnológicas](#competências-tecnológicas)
- [Como o jogo e as salas funcionam](#como-o-jogo-e-as-salas-funcionam)
- [Regras oficiais do Blackjack 21](#regras-oficiais-do-blackjack-21)
- [Economia de Fichas, Moedas 21 e Resgate 12h](#economia-de-fichas-moedas-21-e-resgate-12h)
- [Baralho (Deck of Cards API + Fallback Fisher-Yates)](#baralho-deck-of-cards-api--fallback-fisher-yates)
- [API RESTful e Eventos WebSocket](#api-restful-e-eventos-websocket)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Como executar](#como-executar)
- [Testes automatizados e segurança](#testes-automatizados-e-segurança)
- [Roteiro de Apresentação](#roteiro-de-apresentação)

---

## Banco de dados

Todo o sistema opera integralmente sobre o modelo de banco de dados definido em [`banco.sql`](banco.sql) (**MySQL 8**), sem necessidade de `ALTER TABLE`:

| Tabela            | Descrição                                                             |
| ----------------- | --------------------------------------------------------------------- |
| `tb_usuario`      | Usuários cadastrados na plataforma (senha com hash `scrypt` + salt)   |
| `tb_sala`         | Salas de jogo e o usuário que as criou                                |
| `tb_participante` | Participação de um usuário em uma sala (ordem, saldo, entrada/saída)  |
| `tb_rodada`       | Rodadas de uma sala, com o código do baralho utilizado                |
| `tb_aposta`       | Aposta de um participante em uma rodada                               |
| `tb_turno`        | Turno de um participante na rodada (soma das cartas e status)         |
| `tb_carta`        | Cartas compradas em uma rodada                                        |

> As cartas e o turno do **Dealer (crupiê)** são representados com `par_id = NULL` nas tabelas `tb_carta` e `tb_turno`.  
> Metadados complementares de configuração das salas (`maxRodadas`, `maxJogadores`) e carteira de economia (`moedas21`, `ultimoResgateEm`, histórico) são persistidos atomicamente em `data/salas-meta.json` e `data/economia.json` (e 100% em memória durante `NODE_ENV=test`), mantendo o schema oficial de `banco.sql` intacto.

---

## Competências funcionais

A plataforma é dividida em **área pública** e **área restrita**:

### Área pública
- **Landing page (`/`):** apresentação da plataforma com alternância de tema Claro/Escuro.
- **Cadastro (`/cadastro`):** registro de novo usuário com validação e hash seguro de senha (`scrypt`).
- **Autenticação (`/login`):** login com JWT e persistência segura de sessão.
- **Como jogar (`/sobre`):** guia completo e atualizado com valores das cartas, ações (`Hit`, `Stand`, `Dobrar`), tabela de pagamentos, regras de salas e lógica das fichas/Moedas 21.

### Área restrita
- **Lobby (`/lobby`):**
  - Criação de nova sala configurando nome, **limite de rodadas** (`Ilimitada` ou `1` a `50`) e **limite de jogadores** (`1` a `12`).
  - Filtros **`Todas as salas`**, **`Com jogadores`** e nova aba **`Minhas salas`** (mostrando todas as salas criadas/participadas com status de presença em tempo real: `Jogando agora`, `Aguardando`, `Ausente` ou `Saiu`).
  - Entrada rápida em uma sala por **ID numérico** ou diretamente pelos cards (com indicação de `Lotada` quando a capacidade máxima for atingida).
- **Mesa de Blackjack (`/mesa/[id]`):**
  - Mesa `100dvh` em arco responsivo (Claro e Escuro) com sobreposição adaptativa de cartas.
  - **Fichas acumulativas** (`10`, `25`, `50`, `100`, `500`), **campo numérico digitável**, `Desfazer`, `Limpar`, `Repetir`, `2×` e `Máx`.
  - **Badge automático de soma das cartas** (incluindo mãos *Soft* como `7 / 17`, `BJ 21`, `Estourou` e `X + ?` para a carta oculta do Dealer).
  - Ações de turno com atalhos de teclado: **Pedir carta (`H`)**, **Parar (`S`)** e **Dobrar (`D`)**.
  - Painel de resultado não-bloqueante sobre a mesa com contagem regressiva viva e botão **"Nova rodada agora"**.
- **Economia & Loja de Fichas (`/fichas` + Modal rápido no cabeçalho):**
  - Acúmulo de **Moedas 21** a cada 21 completado e troca por pacotes de fichas.
  - **Resgate gratuito de +400 fichas a cada 12 horas** com contador regressivo ao vivo (`HH:MM:SS`).

---

## Competências tecnológicas

### Back-end
- **Node.js (ESM) + Express:** API RESTful modular (`routes/`, `controllers/`, `services/`, `repositories/`, `entities/`).
- **Swagger (`/api/docs`):** documentação interativa da API.
- **Autenticação & Segurança:** JWT (`middlewares/authMiddleware.js`), senhas com `crypto.scrypt` + `crypto.timingSafeEqual` (`utils/security.js`), *prepared statements* em todos os repositórios e débito atômico (`WHERE par_saldo >= ?`).
- **Socket.IO v4 (`sockets/jogoSocket.js` + `sockets/blackjackManager.js`):** máquina de estados determinística por sala com locks síncronos, `roundNonce`/`turnNonce`, *grace period* de `3s` em desconexões e suporte a múltiplas abas.

### Front-end
- **Next.js 16.5 + React 19 (App Router):** páginas públicas e privadas com guarda de sessão.
- **Context API:** `AuthContext`, `SocketContext`, `ThemeContext` (Claro/Escuro persistente em `localStorage`) e `EconomiaContext`.
- **Design System próprio (`app/globals.css`):** tokens CSS em 3 camadas (primitivos → semânticos → componentes) com contraste WCAG AA nos dois temas.
- **Socket.IO Client:** sincronização em tempo real sem vazamento da carta oculta do Dealer.

---

## Como o jogo e as salas funcionam

- **Saldo inicial:** todo usuário começa com **1.000 fichas** (`R$ 1.000,00`), sincronizadas entre a carteira de economia e as mesas.
- **Saldo mínimo:** é necessário ter ao menos **`R$ 10,00`** de saldo para apostar em uma rodada (aposta mínima de `R$ 10,00`). Se zerar, basta resgatar ou comprar fichas em `/fichas` (ou no modal da carteira no topo) para destravar a mesa na hora.
- **Entrada em andamento:** se um jogador entra em uma sala com rodada já em curso, acompanha a mesa e entra automaticamente na próxima rodada.
- **Limite de jogadores (`1` a `12`):** o criador define a capacidade da sala (máximo de **12 jogadores**). Quando lotada, novos entrantes recebem bloqueio (`HTTP 409` na REST e `sala_lotada` no Socket.IO), enquanto participantes já ativos podem reconectar normalmente.
- **Limite de rodadas (`1` a `50` ou Ilimitada):** quando configurado, a mesa exibe o progresso (`Rodada X / Y`) e encerra automaticamente após a apuração da última rodada (`motivo: 'limite_rodadas'`).
- **Expiração automática (12 horas):** `SalaExpirationService` monitora salas sem movimentação real por **12 horas** (varredura no startup, a cada 5 minutos e sob demanda) e fecha/remove salas inativas automaticamente respeitando todas as chaves estrangeiras.

---

## Regras oficiais do Blackjack 21

O objetivo é obter uma pontuação maior que a do **Dealer (crupiê)** **sem ultrapassar 21 pontos**. Cada jogador compete individualmente contra o Dealer, nunca contra os outros jogadores.

### Valores das cartas

| Carta | Valor |
| :--- | :--- |
| `2` a `10` | Valor nominal impresso na carta |
| `Valete (J)`, `Dama (Q)`, `Rei (K)` | `10` pontos |
| `Ás (A)` | `11` ou `1` ponto automaticamente (exibido como mão *Soft*, ex.: `7 / 17`, enquanto puder valer 11 sem estourar) |

### Ciclo da rodada

1. **Fase de Apostas (`15s`):** cada jogador monta sua aposta clicando acumulativamente nas fichas (`10`, `25`, `50`, `100`, `500`) ou digitando no campo numérico (com `Desfazer`, `Limpar`, `Repetir`, `2×` e `Máx`). Se todos os jogadores elegíveis confirmarem, a fase avança imediatamente.
2. **Distribuição Inicial:** cada jogador recebe **2 cartas visíveis**; o Dealer recebe **1 carta visível** e **1 carta oculta** (enviada como `CARD_BACK`, nunca exposta ao cliente antes da hora).
3. **Turno dos Jogadores (`20s` por jogador):**
   - **Pedir carta (`H` / Hit):** compra mais 1 carta. Se ultrapassar 21, **estoura (`Bust`)** imediatamente e perde a aposta; se cravar 21 exato, para automaticamente (`21!`).
   - **Parar (`S` / Stand):** encerra o turno mantendo a pontuação atual.
   - **Dobrar (`D` / Double Down):** disponível nas **2 primeiras cartas** quando `saldo >= aposta`; debita `+1×` a aposta atomicamente, soma em `tb_aposta`, compra exatamente **1 carta** e encerra o turno.
   - **Blackjack Natural (`BJ 21`):** `Ás + carta de valor 10` nas 2 primeiras cartas é marcado automaticamente sem exigir ação manual.
4. **Turno do Dealer:** após os jogadores, o Dealer revela sua carta oculta. Se **todos os jogadores já estouraram**, ele não compra cartas extras; caso contrário, compra obrigatoriamente com **16 ou menos** e para com **17 ou mais**.
5. **Resolução e Pagamentos:**

| Situação | Resultado |
| :--- | :--- |
| **Blackjack Natural** (21 nas 2 primeiras cartas) vs. mão não-Natural do Dealer | **Paga 3:2** (`2,5×` o valor apostado — vence inclusive `21` de 3+ cartas do Dealer) |
| **Vitória comum** (pontuação maior que o Dealer ou Dealer estourou) | **Paga 1:1** (`2×` o valor apostado; ex.: aposta `50` → recebe `100`) |
| **Empate (*Push*)** — mesma pontuação (ou ambos com Blackjack Natural) | **Devolve a aposta** (`1×`, sem lucro nem perda) |
| **Jogador estoura (`> 21`)** | **Perde imediatamente**, mesmo que o Dealer estoure depois |
| **Blackjack Natural do Dealer** vs. `21` em 3+ cartas do jogador | **Vitória da casa** (jogador perde a aposta) |

---

## Economia de Fichas, Moedas 21 e Resgate 12h

Acessível pela página dedicada **`/fichas`** ou pelo botão da carteira no cabeçalho:

- **Moedas 21 (ganho por desempenho):** toda vez que um jogador completa **exatamente 21 pontos** em uma rodada (Blackjack Natural ou `21` com 3+ cartas), ganha automaticamente **`+1 Moeda 21`** (deduplicada por rodada, com notificação na mesa).
- **Troca por pacotes de fichas (`POST /api/economia/comprar`):**

| Pacote | Custo | Fichas recebidas | Observação |
| :--- | :---: | :---: | :--- |
| **Pacote Bronze** (`pack_pequeno`) | `1 Moeda 21` | `+250 fichas` | Troca rápida |
| **Pacote Prata** (`pack_medio`) | `3 Moedas 21` | `+900 fichas` | `+20%` bônus (Destaque) |
| **Pacote Ouro** (`pack_grande`) | `5 Moedas 21` | `+1.800 fichas` | `+44%` bônus |

- **Resgate gratuito a cada 12 horas (`POST /api/economia/resgatar`):**
  - Concede **`+400 fichas`** grátis a cada **12 horas**, acompanhado de um **contador regressivo ao vivo (`HH:MM:SS`)** sincronizado pelo servidor.
  - Se o usuário resgatar ou comprar fichas enquanto estiver sentado em uma mesa (inclusive bloqueado por saldo `< R$ 10`), o valor é creditado na hora na mesa ativa via Socket.IO e libera novas rodadas imediatamente.

---

## Baralho (Deck of Cards API + Fallback Fisher-Yates)

O [`services/deckService.js`](services/deckService.js) integra-se à [Deck of Cards API](https://deckofcardsapi.com/) persistindo o identificador do baralho em `tb_rodada.rod_codigobaralho`:

- Cria um sapato de **6 baralhos embaralhados** (`GET https://deckofcardsapi.com/api/deck/new/shuffle/?deck_count=6`) com timeout curto (`1800ms`).
- Realiza a distribuição inicial em **1 única chamada em lote** (`count = jogadores * 2 + 2`) para máxima fluidez.
- Se a API externa oscilar ou ficar offline, ativa automaticamente o **fallback local embaralhado com Fisher-Yates**, filtrando cartas já sacadas naquela rodada para nunca duplicar cartas e limpando o baralho da memória ao término da mão.

---

## API RESTful e Eventos WebSocket

### Principais endpoints REST (`http://localhost:5000`)

| Método | Rota | Autenticação | Descrição |
| :---: | :--- | :---: | :--- |
| `POST` | `/api/auth/register` | Pública | Cadastra novo usuário |
| `POST` | `/api/auth/login` | Pública | Autentica e retorna JWT |
| `GET` | `/api/auth/me` | JWT | Dados do usuário autenticado |
| `POST` | `/api/salas` | JWT | Cria sala (aceita `nome`, `maxRodadas` `1..50` e `maxJogadores` `1..12`) |
| `GET` | `/api/salas` | JWT | Lista todas as salas abertas com metadados e capacidade |
| `GET` | `/api/salas/minhas` | JWT | Lista salas criadas/participadas pelo usuário com presença em tempo real |
| `GET` | `/api/salas/:id` | JWT | Detalhes da sala e participantes ativos |
| `POST` | `/api/salas/:id/entrar` | JWT | Entra na sala (retorna `409` se lotada para novo participante) |
| `POST` | `/api/salas/:id/sair` | JWT | Sai da sala e atualiza a mesa |
| `GET` | `/api/economia` | JWT | Saldo de fichas, Moedas 21, pacotes, cooldown 12h e histórico |
| `POST` | `/api/economia/resgatar` | JWT | Resgata `+400` fichas grátis (cooldown de 12h) |
| `POST` | `/api/economia/comprar` | JWT | Troca Moedas 21 por pacote de fichas (`pack_pequeno`, `pack_medio`, `pack_grande`) |
| `GET` | `/api/docs` | Pública | Documentação interativa Swagger |
| `GET` | `/api/health` | Pública | Verificação de saúde do servidor |

### Eventos Socket.IO principais
- **Cliente → Servidor:** `entrar_sala`, `apostar`, `pedir_carta`, `parar`, `dobrar`, `proxima_rodada`, `sair_sala`.
- **Servidor → Cliente:** `sincronizar_mesa`, `estado_jogo`, `fase_apostas_iniciada`, `aposta_registrada`, `fase_distribuicao_iniciada`, `turno_jogador_iniciado`, `carta_distribuida`, `blackjack_natural`, `jogador_estourou`, `jogador_stand`, `jogador_autostand`, `dealer_carta_revelada`, `dealer_hit`, `rodada_finalizada`, `mensagem_mesa`, `erro_jogo`, `sala_encerrada`.

---

## Estrutura do projeto

```text
.
├── app/                         # Front-end Next.js 16 (App Router)
│   ├── (public)/                # Rotas públicas: login, cadastro, sobre ("Como jogar")
│   ├── (private)/               # Rotas privadas: lobby, mesa/[id], fichas
│   ├── components/              # AppHeader, AppFooter, BetControls, HandDisplay, PlayingCard, EconomiaModal, ThemeToggle
│   ├── context/                 # AuthContext, SocketContext, ThemeContext, EconomiaContext
│   ├── utils/                   # apiConfig.js, blackjackMath.js
│   ├── globals.css              # Design system (tokens 3 camadas, temas Claro/Escuro)
│   └── layout.jsx               # RootLayout com providers
├── controllers/                 # authController.js, salaController.js, economiaController.js
├── database/                    # db.js (pool MySQL + suporte a MockConnectionPool em testes)
├── docs/                        # Documentação estruturada para instalação e avaliação
│   ├── GUIA_PRIMEIRA_EXECUCAO.md # Passo a passo completo (Node 20.12+, npm, .env, Docker/MySQL)
│   └── RELATORIO_QA_E2E.md      # Relatório consolidado dos 12 defeitos E2E + 85/35 testes
├── entities/                    # Usuario, Sala, Participante, Rodada, Aposta, Turno, Carta
├── middlewares/                 # authMiddleware.js (JWT), errorHandler.js
├── repositories/                # Repositórios MySQL com prepared statements
├── routes/                      # authRoute, salaRoute, economiaRoute, docsRoute (Swagger 2.0.0)
├── services/                    # deckService, economiaService, salaMetaService, salaExpirationService
├── sockets/                     # socket.js, jogoSocket.js, blackjackManager.js
├── tests/                       # 85 testes automatizados em 10 arquivos / 17 suítes (NODE_ENV=test)
├── .env.example                 # Modelo completo de variáveis de ambiente
├── docker-compose.yml           # MySQL 8 com auto-importação de banco.sql e healthcheck
├── banco.sql                    # Script oficial do banco de dados MySQL (7 tabelas intactas)
├── apresentação.md              # Apresentação dinâmica (regras de negócio, gráficos e eventos)
├── relatorio_tecnico.md         # Relatório técnico completo (arquitetura, segurança e 85 testes)
├── agents.md                    # Registro único consolidado de skills e iterações de IA
├── next.config.mjs              # Configuração Next.js
└── server.js                    # Ponto de entrada do servidor Express + Socket.IO
```

---

## Como executar

> Para o passo a passo completo de primeira instalação (bibliotecas, variáveis `.env`, MySQL local/nuvem, Docker e solução de problemas), consulte [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md).

### Pré-requisitos
- **Node.js `20.12+` (recomendado `22 LTS`)** e **npm `10+`** *(necessário por usar `process.loadEnvFile()` nativo em `database/db.js`)*
- **MySQL 8** (via `docker compose up -d` com importação automática de `banco.sql`, ou instância local/nuvem)

### Início rápido

```bash
# 1. Instalar as dependências
npm install

# 2. Copiar o modelo de variáveis de ambiente (.env)
cp .env.example .env

# 3. Subir o MySQL 8 via Docker (já importa banco.sql automaticamente)
docker compose up -d
# (Alternativa sem Docker: importe banco.sql no seu MySQL 8 local/nuvem e ajuste o .env)

# 4. Terminal 1 — Subir o back-end (API + Socket.IO na porta 5000)
npm start

# 5. Terminal 2 — Subir o front-end Next.js (porta 3000)
npm run dev
# Ou em modo produção (recomendado para apresentação):
# npm run build && npm run start:web
```

- **Front-end:** `http://localhost:3000`
- **Back-end API:** `http://localhost:5000`
- **Swagger:** `http://localhost:5000/api/docs`

---

## Testes automatizados e segurança

A suíte utiliza `node:test` rodando **100% em memória** (`NODE_ENV=test` + `tests/mockPool.js`), sem alterar o banco de dados nem criar arquivos em disco:

```bash
npm test
# (Equivalente: npm run test:security)
```

**Cobertura atual (`85` testes em `10` arquivos / `17` suítes):**
- Segurança REST, autenticação JWT (`401`, token forjado, `alg: none`, expirado), `scrypt` + `timingSafeEqual` e resistência a **SQL Injection**.
- Integridade financeira e concorrência (débito atômico `WHERE par_saldo >= ?`, bloqueio de *double-spend*, estorno em corrida de fim de timer e apostas inválidas).
- Máquina de estados do Blackjack (`StrictMode`, proteção da carta oculta, prevenção de loop do Dealer, `Dobrar`, pagamentos `3:2` vs `21` de 3+ cartas, `AGUARDANDO_REINICIO`, desconexão multi-aba com *grace period*).
- Regras de salas (`Minhas salas`, presença em tempo real, `sair_sala` com `ack`, limite de `1..50` rodadas, limite de `1..12` jogadores com bloqueio REST `409`/WebSocket) e economia (`Moedas 21`, pacotes Bronze/Prata/Ouro e cooldown real de `12h` para `+400` fichas).
- Regressão E2E (`REG-01`..`REG-17` em `tests/e2e_fixes_regression.test.js`) cobrindo os 12 defeitos encontrados e resolvidos na auditoria ao vivo (detalhes em [`docs/RELATORIO_QA_E2E.md`](docs/RELATORIO_QA_E2E.md)).

---

## Apresentação, Relatório Técnico e Histórico de IA

- **Apresentação dinâmica (regras de negócio, gráficos e tempo real):** [`apresentação.md`](apresentação.md)
- **Relatório técnico completo (arquitetura, segurança, testes e perguntas da banca):** [`relatorio_tecnico.md`](relatorio_tecnico.md)
- **Agentes de IA e Skills:** consulte o registro consolidado em [`agents.md`](agents.md).
