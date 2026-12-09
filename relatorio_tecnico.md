# Relatório Técnico — FIPP21 Blackjack Multiplayer

> **Projeto:** FIPP21 — Plataforma Multiplayer de Blackjack (21) em Tempo Real  
> **Stack:** Next.js `16.5.1` (App Router + Turbopack) · React `19.3.0` · Node.js ESM (`>= 20.12`) · Express `4.22.3` · Socket.IO `4.7.4` · MySQL `8.0` (`mysql2 3.24.5`) · JWT (`jsonwebtoken 9.0.3`) · Deck of Cards API + Fallback Fisher-Yates  
> **Cobertura de Qualidade:** **85 testes automatizados** (`10` arquivos / `17` suítes em `npm test`, 100% em memória) + **35/35 verificações E2E ao vivo** (API REST + Socket.IO multiplayer) + auditoria visual Desktop (`1440×900` / `1366×768`), Tablet (`641–960px`) e Mobile (`375×812`, `0px` de overflow horizontal)  
> **Documentação Complementar:** [`apresentação.md`](apresentação.md) *(Apresentação dinâmica & regras de negócio)* · [`README.md`](README.md) · [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md) · [`docs/RELATORIO_QA_E2E.md`](docs/RELATORIO_QA_E2E.md) · [`agents.md`](agents.md)  
> **Escopo deste documento:** Detalhamento técnico completo de arquitetura, banco de dados, concorrência, contratos REST/WebSocket, segurança, testes e defesa técnica para a banca.

---

## Sumário

1. [Arquitetura Fullstack & Comunicação em Camadas](#1-arquitetura-fullstack--comunicação-em-camadas)
2. [Modelagem de Dados (`banco.sql`) & Persistência Complementar Atômica](#2-modelagem-de-dados-bancosql--persistência-complementar-atômica)
3. [Motor Multiplayer: Máquina de Estados (FSM), Concorrência & Regras do 21](#3-motor-multiplayer-máquina-de-estados-fsm-concorrência--regras-do-21)
4. [Contratos Técnicos: API REST (OpenAPI 3.0) & Protocolo Socket.IO](#4-contratos-técnicos-api-rest-openapi-30--protocolo-socketio)
5. [Segurança Aplicada & Matriz de Mitigação de Ameaças](#5-segurança-aplicada--matriz-de-mitigação-de-ameaças)
6. [Engenharia de Front-end, Design System & Economia de Fichas](#6-engenharia-de-front-end-design-system--economia-de-fichas)
7. [Pirâmide de Testes & Evidências de Qualidade (85 + 35)](#7-pirâmide-de-testes--evidências-de-qualidade-85--35)
8. [Roteiro Técnico de Apresentação em 5 Partes (1 por Integrante)](#8-roteiro-técnico-de-apresentação-em-5-partes-1-por-integrante)
9. [Checklist de Preparação Pré-Banca](#9-checklist-de-preparação-pré-banca)
10. [Banco de Perguntas Técnicas da Banca & Respostas Prontas](#10-banco-de-perguntas-técnicas-da-banca--respostas-prontas)

---

## 1. Arquitetura Fullstack & Comunicação em Camadas

O **FIPP21** adota uma arquitetura desacoplada **cliente-servidor orientada a eventos** com separação clara de responsabilidades:

- **Front-end (Porta `3000`):** Next.js `16.5.1` (App Router com grupos de rotas `(public)` e `(private)`), React `19.3`, quatro provedores globais em Context API (`ThemeProvider`, `AuthProvider`, `EconomiaProvider`, `SocketProvider`) e Design System em CSS puro de 3 camadas (`app/globals.css`).
- **Back-end (Porta `5000`):** Servidor HTTP Node.js ESM hospedando simultaneamente a API RESTful **Express 4** (operações transacionais, autenticação, listagem/criação de salas, economia e Swagger `/api/docs`) e o servidor WebSocket **Socket.IO v4** (estado ao vivo das partidas).
- **Camada de Domínio e Acesso a Dados:** Padrão **Controller → Service / Manager → Repository → Entity**, garantindo isolamento entre regras de jogo, persistência SQL parametrizada e transporte HTTP/WS.

```mermaid
flowchart LR
    subgraph Client["Front-end · Next.js 16.5.1 + React 19.3 (Porta 3000)"]
        PUB["Rotas Públicas: /, /login, /cadastro, /sobre"]
        PRIV["Rotas Privadas: /lobby, /mesa/[id], /fichas"]
        CTX["Context API: Auth · Socket · Theme · Economia"]
        MATH["blackjackMath.js (Soft/Hard + BRL)"]
    end

    subgraph Server["Back-end · Node.js ESM + Express 4 + Socket.IO 4.7 (Porta 5000)"]
        MW["authMiddleware (JWT) + errorHandler"]
        REST["Controllers: Auth · Sala · Economia · Swagger (/api/docs)"]
        WS["jogoSocket.js (Auth Handshake + Grace Period 3s)"]
        FSM["BlackjackManager (FSM Determinística + Locks/Nonces)"]
        SVC["Services: DeckService · EconomiaService · SalaMetaService · SalaExpirationService"]
        REPO["Repositories (Prepared Statements) + Entities"]
    end

    subgraph Storage["Persistência & Integrações Externas"]
        MYSQL["MySQL 8.0 (banco.sql — 7 tabelas InnoDB)"]
        JSON["Armazenamento Atômico (data/economia.json · data/salas-meta.json)"]
        APIEXT["Deck of Cards API (6 baralhos, timeout 1800ms + Fallback Fisher-Yates)"]
    end

    PUB --> CTX
    PRIV --> CTX
    PRIV --> MATH
    CTX -- "HTTP/JSON + Bearer JWT" --> MW
    CTX -- "WebSocket + JWT Handshake" --> WS
    MW --> REST
    REST --> SVC
    REST --> REPO
    WS --> FSM
    FSM --> SVC
    FSM --> REPO
    REPO --> MYSQL
    SVC --> JSON
    SVC --> APIEXT
```

### Decisões Arquiteturais Relevantes para a Banca
1. **Separação de tráfego REST vs. WebSocket:** Ações de ciclo de vida da conta, consulta de lobby, criação de sala e economia trafegam via **REST** (idempotentes, fáceis de documentar no Swagger e testar via HTTP); eventos de baixa latência da mesa (`apostar`, `pedir_carta`, `parar`, `dobrar`, `proxima_rodada`, `sair_sala`) trafegam via **Socket.IO** agrupados por *rooms* (`sala_<id>`).
2. **Fonte única de verdade no servidor (*Server-Authoritative*):** Todo cálculo financeiro, sorteio de cartas, ocultação da carta do Dealer, validação de turnos, timeouts e apuração de pagamentos ocorre exclusivamente no back-end; o front-end apenas projeta o estado recebido e utiliza `app/utils/blackjackMath.js` para exibição responsiva sem nunca decidir saldos.
3. **Resiliência a falhas externas:** A integração com a `Deck of Cards API` usa timeout curto (`1800ms`) e compra em lote único na distribuição inicial; em qualquer falha ou latência externa, `services/deckService.js` alterna instantaneamente para um baralho local embaralhado via **Fisher-Yates** filtrando cartas já sacadas na rodada.

---

## 2. Modelagem de Dados (`banco.sql`) & Persistência Complementar Atômica

### 2.1 Modelo Entidade-Relacionamento (`banco.sql` — Intocado)

Todo o núcleo relacional opera sobre as **7 tabelas oficiais** em `InnoDB / utf8mb4` sem nenhuma instrução `ALTER TABLE`:

```mermaid
erDiagram
    tb_usuario ||--o{ tb_sala : "cria (usu_id)"
    tb_usuario ||--o{ tb_participante : "participa (usu_id)"
    tb_sala ||--o{ tb_participante : "contem (sal_id)"
    tb_sala ||--o{ tb_rodada : "executa (sal_id)"
    tb_rodada ||--o{ tb_aposta : "registra (rod_id)"
    tb_participante ||--o{ tb_aposta : "realiza (par_id)"
    tb_rodada ||--o{ tb_turno : "controla (rod_id)"
    tb_participante ||--o{ tb_turno : "joga (par_id | NULL=Dealer)"
    tb_rodada ||--o{ tb_carta : "distribui (rod_id)"
    tb_participante ||--o{ tb_carta : "recebe (par_id | NULL=Dealer)"
```

| Tabela | Colunas Principais | Papel Técnico no Sistema |
| :--- | :--- | :--- |
| `tb_usuario` | `usu_id`, `usu_nome`, `usu_email`, `usu_senha` | Credenciais com hash `scrypt` (`salt:chave_hex` de 161 chars em `VARCHAR(200)`) |
| `tb_sala` | `sal_id`, `sal_nome`, `usu_id` | Mesas abertas e referência ao criador (base da aba `"Minhas salas"`) |
| `tb_participante` | `par_id`, `par_dtentrada`, `par_dtsaida`, `par_ordem`, `par_saldo`, `sal_id`, `usu_id` | Assento ativo (`par_dtsaida IS NULL`), ordem dos turnos e saldo `DECIMAL(10,2)` |
| `tb_rodada` | `rod_id`, `rod_codigobaralho`, `rod_dtinicio`, `rod_dtfim`, `sal_id` | Vínculo com o baralho da API/fallback e timestamps de abertura/encerramento |
| `tb_aposta` | `apo_id`, `apo_valor`, `par_id`, `rod_id` | Valor apostado (atualizado por soma atômica ao executar `Dobrar`) |
| `tb_turno` | `tur_id`, `tur_somacartas`, `tur_status`, `par_id`, `rod_id` | Status (`Jogando`, `Estourou`, `Ganhou`, `Perdeu`); `par_id = NULL` representa o **Dealer** |
| `tb_carta` | `car_id`, `car_codigo`, `car_imagem`, `car_ordem`, `car_visivel`, `car_valor`, `car_naipe`, `par_id`, `rod_id` | Histórico de cartas; `car_visivel = 'N'` marca a *hole card* oculta do Dealer |

### 2.2 Integridade Referencial na Remoção de Salas (`SalaRepository.fecharERemover`)
Como as chaves estrangeiras em `banco.sql` possuem `ON DELETE NO ACTION`, ao encerrar uma sala (por inatividade de 12h ou por atingir `maxRodadas`), `SalaRepository.fecharERemover(salId)` remove os registros na ordem topológica exata:
`tb_carta` → `tb_turno` → `tb_aposta` → `tb_rodada` → `tb_participante` → `tb_sala`.

### 2.3 Estratégia Zero-`ALTER TABLE` para Metadados & Economia
Para implementar **limite de jogadores (`1..12`)**, **limite de rodadas (`1..50`)** e **Economia (`Moedas 21`, histórico e cooldown de `12h`)** sem alterar o banco compartilhado da disciplina:
- **`services/salaMetaService.js`** persiste em `data/salas-meta.json`.
- **`services/economiaService.js`** persiste em `data/economia.json` com fila de *locks* por usuário (`userLocks`) e histórico limitado (`HISTORICO_MAX = 30`).
- **Escrita atômica em disco:** ambos gravam primeiro em arquivo temporário (`*.tmp`) e concluem com `fs.renameSync` (evitando arquivos JSON corrompidos em quedas abruptas).
- **Isolamento em testes:** quando `process.env.NODE_ENV === 'test'`, ambos operam 100% em `Map`s de memória (zero I/O em disco).
- **Expiração 12h sem colunas extras (`SalaExpirationService`):** calcula a última movimentação real diretamente via SQL (`GREATEST` sobre `par_dtentrada`, `par_dtsaida`, `rod_dtinicio` e `rod_dtfim` de rodadas com aposta em `tb_aposta`), cruzada com o timestamp em memória `BlackjackManager.obterUltimaMovimentacao(salId)`.

---

## 3. Motor Multiplayer: Máquina de Estados (FSM), Concorrência & Regras do 21

### 3.1 Diagrama da Máquina de Estados (`sockets/blackjackManager.js`)

```mermaid
stateDiagram-v2
    [*] --> AGUARDANDO_JOGADORES
    AGUARDANDO_JOGADORES --> APOSTAS : Jogador elegível (saldo >= 10) entra
    APOSTAS --> AGUARDANDO_REINICIO : Timer 15s expira com 0 apostas (emite estado_jogo)
    AGUARDANDO_REINICIO --> APOSTAS : Após 3s com clientes conectados
    AGUARDANDO_REINICIO --> AGUARDANDO_JOGADORES : Sala vazia
    APOSTAS --> DISTRIBUICAO : Todos apostaram ou timer 15s com >= 1 aposta
    DISTRIBUICAO --> AGUARDANDO_JOGADORES : Último jogador sai (_abortarRodadaAbandonada)
    DISTRIBUICAO --> TURNOS : Lote distribuído (600ms)
    TURNOS --> TURNOS : Pedir (H) < 21 / Próximo jogador (20s timeout ou Stand/Dobrar/Bust/21)
    TURNOS --> DEALER : Último jogador conclui turno
    DEALER --> FINALIZADA : Dealer revela oculta, compra até 16 / para 17+ (pula se todos estouraram)
    FINALIZADA --> APOSTAS : 5s ou todos clicam "Nova rodada agora" (proxima_rodada)
    FINALIZADA --> [*] : maxRodadas atingido (fecharERemover -> emite sala_encerrada)
```

### 3.2 Engenharia de Concorrência & Prevenção de *Race Conditions*

| Problema Clássico de Sistemas Concorrentes | Solução Implementada no FIPP21 | Onde Mostrar no Código |
| :--- | :--- | :--- |
| **Entrada dupla (`React StrictMode` / F5)** criando 2 rodadas simultâneas | Lock síncrono `estado.iniciandoApostas` checado antes e após `await` | `sockets/blackjackManager.js` (`iniciarFaseApostas`) |
| **Aposta nos milissegundos finais do timer de 15s** perdendo fichas sem dar cartas | `finalizarFaseApostas` define `finalizandoApostas = true` e muda `fase`/`rodId` **sincronamente antes** do `await rodRepo.finalizar`; `registrarAposta` revalida após `debitarSaldo`, faz reserva síncrona em `estado.apostas` e executa estorno (`creditarSaldo`) em qualquer corrida ou falha | `sockets/blackjackManager.js` (`registrarAposta`, `finalizarFaseApostas`) |
| **Double-spend / saldo negativo** em apostas simultâneas | Lock atômico `estado.apostando` (por `parId`) + SQL condicional `UPDATE tb_participante SET par_saldo = par_saldo - ? WHERE par_id = ? AND par_saldo >= ?` | `sockets/blackjackManager.js` + `repositories/ParticipanteRepository.js` |
| **Corrida entre `Dobrar (D)` e timeout de 20s** (auto-stand concorrente) | Cancelamento imediato do timer + incremento de `turnNonce` + lock `turnoAtual.bloqueado = true` antes do débito e rollback financeiro completo em caso de erro | `sockets/blackjackManager.js` (`dobrarAposta`) |
| **Saída de todos os jogadores durante `DISTRIBUICAO`** gerando erro de FK (`fk_carta_rodada`) | `_abortarRodadaAbandonada` incrementa `roundNonce`, libera baralho e finaliza rodada; `distribuirCartasIniciais` valida `rodadaAindaValida()` antes/depois da compra e antes de cada `INSERT` | `sockets/blackjackManager.js` (`jogadorSaiu`, `distribuirCartasIniciais`) |
| **Pagamento duplicado ou loop infinito do Dealer** | Lock `estado.processandoDealer`, validação de `roundNonce`, proteção `rodId === null` e teto de segurança (`cartasDealer.length < 15`) | `sockets/blackjackManager.js` (`iniciarTurnoDealer`, `apurarResultados`) |
| **Sala fantasma listada após `limite_rodadas`** | Execução de `resetarEstadoSala`, `SalaMetaService.removerSala` e `await salaRepo.fecharERemover(salId)` **antes** de emitir `sala_encerrada` | `sockets/blackjackManager.js` (`apurarResultados`) |
| **F5 rápido ou fechamento de aba secundária derrubando turno** | `io.in(roomName).fetchSockets()` verifica se há outra aba do mesmo `usuId`; se não houver, aplica *grace period* de `3s` antes do auto-stand | `sockets/jogoSocket.js` (`disconnect`) |
| **Contagem contraditória (`1/4` com lista vazia) ao sair da mesa** | Callback `ack` em `sair_sala` aguardado via `sairSalaConfirmado` antes do `router.push('/lobby')` + `totalJogadores = participantes.length` como fonte única em `enriquecerSalas` | `sockets/jogoSocket.js`, `controllers/salaController.js`, `app/context/SocketContext.jsx` |

### 3.3 Regras Oficiais de Pontuação e Pagamento
- **Cálculo de Ás (*Soft* / *Hard*):** `DeckService.calcularPontos` e `app/utils/blackjackMath.js` contam cada Ás inicialmente como `11` e reduzem para `1` em laço enquanto `soma > 21`. Enquanto houver um Ás ativo valendo `11` sem estourar, `isSoft = true` e o badge mostra `somaMinima / soma` (ex.: `A + 6` → **`7 / 17`**).
- **Tabela de Resolução (`apurarResultados`):**
  - **Estourou (`> 21`):** derrota imediata (mesmo que o Dealer estoure depois).
  - **Blackjack Natural do jogador (`21` em 2 cartas) vs. mão não-Natural do Dealer (mesmo `21` em 3+ cartas):** paga **3:2** (`2,5×` a aposta).
  - **Blackjack Natural do Dealer vs. `21` em 3+ cartas do jogador:** vitória da casa.
  - **Vitória comum (pontuação maior ou Dealer estourou):** paga **1:1** (`2×` a aposta).
  - **Empate (*Push*) — mesma soma ou ambos com Blackjack Natural:** devolve `1×` a aposta.
  - **Bônus de Moeda 21:** qualquer mão encerrada com `soma === 21` concede **`+1 Moeda 21`** deduplicada por `(usuId, rodId)`.

---

## 4. Contratos Técnicos: API REST (OpenAPI 3.0) & Protocolo Socket.IO

### 4.1 API RESTful (`http://localhost:5000` · Swagger em `/api/docs` e `/api/docs/json`)

| Método | Endpoint | Auth | Payload / Parâmetros | Códigos HTTP |
| :---: | :--- | :---: | :--- | :--- |
| `GET` | `/api/health` | Pública | — | `200` |
| `GET` | `/api/docs` · `/api/docs/json` | Pública | Spec OpenAPI `3.0.0` (v`2.0.0`) | `200` |
| `POST` | `/api/auth/register` | Pública | `{ nome, email, senha }` | `201`, `400`, `409` |
| `POST` | `/api/auth/login` | Pública | `{ email, senha }` | `200`, `400`, `401` |
| `GET` | `/api/auth/me` | JWT | Header `Authorization: Bearer <token>` | `200`, `401`, `404` |
| `GET` | `/api/salas` | JWT | Lista todas as salas com `participantes`, `fase`, `maxJogadores`, `maxRodadas`, `lotada` | `200`, `401` |
| `POST` | `/api/salas` | JWT | `{ nome, maxJogadores (1..12), maxRodadas (1..50 \| null) }` | `201`, `400`, `401` |
| `GET` | `/api/salas/minhas` | JWT | Salas criadas ou participadas pelo usuário com `statusPresenca` ao vivo | `200`, `401` |
| `GET` | `/api/salas/:id` | JWT | Detalhes da sala e participantes ativos | `200`, `400`, `404` |
| `POST` | `/api/salas/:id/entrar` | JWT | Registra assento com saldo da carteira | `200`, `400`, `404`, `409` (lotada) |
| `POST` | `/api/salas/:id/sair` | JWT | Encerra participação (`par_dtsaida = NOW()`) | `200`, `400` |
| `GET` | `/api/economia` | JWT | Fichas, Moedas 21, `total21s`, cooldown 12h, pacotes e histórico | `200`, `401` |
| `POST` | `/api/economia/resgatar` | JWT | Resgata `+400` fichas e sincroniza mesas ativas | `200`, `401`, `429` (cooldown) |
| `POST` | `/api/economia/comprar` | JWT | `{ pacoteId: "pack_pequeno" \| "pack_medio" \| "pack_grande" }` | `200`, `400`, `401` |

### 4.2 Protocolo WebSocket (`sockets/jogoSocket.js`)

| Direção | Eventos | Comportamento Técnico |
| :--- | :--- | :--- |
| **Handshake** | `io.use(...)` | Valida JWT via `socket.handshake.auth.token` (ou `query.token`) antes de aceitar a conexão |
| **Cliente → Servidor** | `entrar_sala`, `apostar`, `pedir_carta`, `parar`, `dobrar`, `proxima_rodada`, `sair_sala` (com `ack`) | Valida sala, limites (`sala_lotada`), fase atual, posse de turno e integridade numérica |
| **Servidor → Sala (`sala_<id>`)** | `sincronizar_mesa`, `estado_jogo`, `fase_apostas_iniciada`, `aposta_registrada`, `fase_distribuicao_iniciada`, `turno_jogador_iniciado`, `carta_distribuida`, `blackjack_natural`, `jogador_estourou`, `jogador_stand`, `jogador_autostand`, `dealer_carta_revelada`, `dealer_hit`, `rodada_finalizada`, `mensagem_mesa`, `erro_jogo`, `sala_encerrada` | Inclui `rodId` e `deadlineMs` (timestamp absoluto em ms) para sincronização sem drift e descarte de eventos fora de ordem no cliente |

---

## 5. Segurança Aplicada & Matriz de Mitigação de Ameaças

| Vetor de Ataque | Mitigação Implementada | Arquivo-Chave | Prova Automatizada |
| :--- | :--- | :--- | :--- |
| **Quebra de senhas / Timing Attack** | `crypto.scrypt` (salt aleatório de 16 bytes, chave derivada de 64 bytes) + comparação em tempo constante `crypto.timingSafeEqual` | `utils/security.js` | `REST-06` |
| **Forja / Expiração / `alg: none` em JWT** | Verificação estrita `jwt.verify` em REST e WebSocket; validação ativa de sessão em `GET /api/auth/me` ao abrir o app + `invalidarSessao()` automático em `401/403` | `middlewares/authMiddleware.js`, `sockets/jogoSocket.js`, `app/context/AuthContext.jsx` | `REST-01..05`, `REG-12` |
| **SQL Injection (SQLi)** | 100% das queries em todos os 7 repositórios utilizam *prepared statements* parametrizados (`?`), inclusive listas `IN (?, ?, ...)` geradas dinamicamente por contagem | `repositories/*.js` | `SQLI-01..05`, `SALA-05` |
| **Inspeção da carta oculta pelo DevTools** | No `emitirEstadoMesa`, cartas com `car_visivel === 'N'` têm `codigo`, `imagem`, `valor` e `naipe` substituídos por `CARD_BACK` / `0` no servidor antes da serialização | `sockets/blackjackManager.js` | `TURN-04`, `MATH-01` |
| **Manipulação financeira / Double-Spend** | Arredondamento `round2`, validação finita (`>= 10`), lock `estado.apostando`, débito SQL atômico `WHERE par_saldo >= ?` e estorno automático em corridas | `sockets/blackjackManager.js`, `repositories/ParticipanteRepository.js` | `FIN-01..05`, `REG-01`, `REG-06`, `REG-07` |
| **Ações fora de turno / Post-Bust Hit** | Verificação de fase (`TURNOS`), `usuId`, lock síncrono `bloqueado`, incremento imediato de `turnNonce` e desativação de controles em `AGUARDANDO_REINICIO` | `sockets/blackjackManager.js`, `app/(private)/mesa/[id]/page.jsx` | `TURN-01..08`, `REG-14` |
| **Bypass de lotação de sala** | Checagem de `maxJogadores` (`1..12`) duplicada na camada REST (`HTTP 409`) e na entrada via Socket.IO (`sala_encerrada` com `motivo: 'sala_lotada'`) | `controllers/salaController.js`, `sockets/jogoSocket.js` | `JOG-01..04` |

---

## 6. Engenharia de Front-end, Design System & Economia de Fichas

### 6.1 Design System em 3 Camadas (`app/globals.css`)
- **Camada 1 (Primitivos):** paleta **Royal Cobalt** (`#2546F0`..`#13245E`), neutros Obsidian/Slate, cores de status e escala de espaçamento `4/8px`.
- **Camada 2 (Semânticos):** tokens redefinidos em `[data-theme="dark"]` e `[data-theme="light"]` com contraste mínimo **WCAG AA (`>= 4.5:1`)** em superfícies, textos, cartas e badges.
- **Camada 3 (Componentes & Zero Flash):** troca de tema em `app/context/ThemeContext.jsx` aplica temporariamente `html.theme-switching` (`transition: none !important` por 2 *animation frames*), eliminando qualquer flash transitório branco-sobre-branco na alternância Claro ↔ Escuro.

### 6.2 Experiência da Mesa (`/mesa/[id]`)
- **Acima da dobra em Desktop (`1440×900` e `1366×768`):** feltro adaptativo (`min-height: clamp(280px, calc(100dvh - 300px), 460px)`) e `BetControls` em linha única (`flex-wrap: nowrap` em `>= 1120px`), mantendo `"Confirmar aposta"` 100% visível sem rolagem.
- **Responsividade validada (`375×812` e Tablet `641–960px`):** `0px` de overflow horizontal em todas as rotas, quebra limpa do cabeçalho, e `.table-toast` ancorado abaixo do header + sub-barra (`120px` desktop · `148px` tablet · `152px` mobile).
- **Timers determinísticos sem drift:** baseados em `deadlineMs` emitido pelo servidor com polling visual de `250ms`.
- **Atalhos de teclado na jogada:** `H` (Pedir carta), `S` (Parar) e `D` (Dobrar), com bloqueio automático quando o foco está em inputs.
- **Sincronização em tempo real da carteira:** apostas, `Dobrar`, prêmios, resgate `+400` e compras na Loja 21 atualizam simultaneamente a pílula da carteira no `AppHeader` e o saldo da mesa em formato brasileiro (`formatarMoedaBRL`, ex.: `R$ 1.050,00`), com `prefetch={false}` nos links dinâmicos de mesa para zerar requisições `_rsc` abortadas.

### 6.3 Sistema de Economia (`/fichas` & `EconomiaModal`)
- **Saldo inicial:** `R$ 1.000,00` (`SALDO_INICIAL_FICHAS = 1000`).
- **Moedas 21:** `+1 Moeda 21` automática a cada `21` exato (deduplicada por `(usuId, rodId)`).
- **Loja 21 (`POST /api/economia/comprar`):**
  - **Pacote Bronze** (`pack_pequeno`): `1 Moeda 21` → **`+250 fichas`**
  - **Pacote Prata** (`pack_medio`, Destaque): `3 Moedas 21` → **`+900 fichas`** (`+20%` bônus)
  - **Pacote Ouro** (`pack_grande`): `5 Moedas 21` → **`+1.800 fichas`** (`+44%` bônus)
- **Resgate gratuito 12h (`POST /api/economia/resgatar`):** `+400 fichas` a cada 12h (`HTTP 429` durante cooldown) com contador regressivo ao vivo `HH:MM:SS` e crédito imediato nas mesas ativas (`BlackjackManager.sincronizarSaldoUsuarioEmSalas`), destravando automaticamente mesas paradas por saldo `< R$ 10,00`.

---

## 7. Pirâmide de Testes & Evidências de Qualidade (`85 + 35`)

Toda a suíte automatizada roda com o test runner nativo do Node.js (`node --test`) em **~1,4 segundo**, **100% em memória** (`NODE_ENV=test` + `tests/mockPool.js`), sem alterar o banco de dados nem criar arquivos em disco:

| Arquivo de Teste (`tests/`) | Casos | O que Valida Tecnicamente |
| :--- | :---: | :--- |
| `blackjack_gameplay_audit.test.js` | **23** | FSM (StrictMode, timeout 0 apostas, entrante tardio), bust `5+9+2+K=26`, `Dobrar`, proteção anti-loop do Dealer, tabela completa de pagamentos 3:2/1:1/Push, multi-aba e matemática compartilhada |
| `e2e_fixes_regression.test.js` | **17** | Regressões `REG-01`..`REG-17` cobrindo todos os 12 problemas encontrados nos testes E2E ao vivo (corrida de aposta no fim do timer, `dobrarAposta` vs 20s, saída em `DISTRIBUICAO`/`TURNOS`, `sair_sala` ack, TOCTOU em `Minhas salas`, Swagger v2.0, BRL/carteira, `401/403`, toast, `AGUARDANDO_REINICIO`, tema sem flash, `"Falta 1 moeda"` e `prefetch={false}`) |
| `pentest_rest_jwt_sqli.test.js` | **11** | Bloqueio `401`, JWT forjado, `alg: none`, token expirado, `scrypt` + `timingSafeEqual` e resistência a SQLi em todos os repositórios |
| `economia_iteracao1.test.js` | **7** | Saldo inicial, ganho/deduplicação de Moeda 21, resgate `+400` + bloqueio `429` + liberação após 12h, compra Bronze/Prata/Ouro e sincronização em mesas ativas |
| `socket_rodadas_moeda21.test.js` | **6** | Eventos `maxRodadas`/`rodadasRealizadas`, Moeda 21 em BJ Natural e 3+ cartas, encerramento por `limite_rodadas`, inatividade 12h e destravamento pós-resgate |
| `pentest_financial_concurrency.test.js` | **5** | Apostas negativas/NaN/acima do saldo, concorrência de débito atômico e bloqueio de aposta duplicada |
| `pentest_state_machine_turns.test.js` | **5** | Bloqueio de `Hit`/`Stand` fora de turno ou fase, mascaramento da carta oculta e post-bust lock |
| `salas_iteracao1.test.js` | **5** | Validação `maxRodadas` (`1..50` / `null`), roteamento `/api/salas/minhas` antes de `/:id`, classificação `jogando`/`aguardando`/`ausente` e SQLi |
| `sala_limite_jogadores.test.js` | **4** | Validação `maxJogadores` (`1..12`), `HTTP 409` na REST, bloqueio `sala_lotada` no WebSocket e permissão de reentrada de ativo |
| `lobby_economy_features.test.js` | **2** | Integração fim-a-fim dos fluxos de Lobby + Economia |
| **Total (`npm test` / `npm run test:security`)** | **85** | **85/85 PASS · 17 suítes · 0 falhas** |

Complementarmente, a aplicação foi validada com **35/35 testes E2E ao vivo** contra os servidores reais (`localhost:3000` + `localhost:5000` + MySQL) e inspeção visual no navegador em Desktop (`1440×900`) e Mobile (`375×812`). Consulte detalhes em [`docs/RELATORIO_QA_E2E.md`](docs/RELATORIO_QA_E2E.md).

---

## 8. Roteiro Técnico de Apresentação em 5 Partes (1 por Integrante)

> **Setup recomendado antes de começar:** deixe **2 janelas do navegador** (1 normal + 1 anônima com 2 usuários logados), 1 aba aberta no **Swagger** (`http://localhost:5000/api/docs`) e 1 terminal posicionado na raiz do projeto pronto para `npm test`.

---

### Parte 1 — Integrante 1: Visão Geral, Arquitetura, Banco de Dados & Segurança
**Duração:** ~3,5 minutos

#### Pontos técnicos a apresentar
1. **Arquitetura desacoplada:** Next.js `16.5.1` + React `19.3` (porta `3000`) separado do back-end Node.js ESM + Express + Socket.IO (porta `5000`); uso de REST para operações CRUD/economia e WebSocket para estado em tempo real.
2. **Banco de Dados (`banco.sql`):** mostrar as **7 tabelas InnoDB**, explicar `par_id = NULL` para o Dealer em `tb_carta`/`tb_turno`, e destacar a decisão de **zero `ALTER TABLE`** usando persistência atômica (`data/*.json`) para metadados extras e economia.
3. **Segurança na base:** explicar `scrypt` + salt aleatório + `timingSafeEqual` (`utils/security.js`), JWT no `authMiddleware.js` e no handshake do Socket.IO, validação ativa via `/api/auth/me` ao restaurar sessão (deslogando automaticamente em `401/403`) e 100% *prepared statements*.
4. **Documentação Viva:** mostrar a especificação OpenAPI 3.0 completa no Swagger (`/api/docs`).

#### Arquivos para apontar rapidamente se a banca pedir código
- `server.js`, `banco.sql`, `utils/security.js`, `middlewares/authMiddleware.js`, `routes/docsRoute.js`.

#### Demonstração ao vivo (~1 min)
- Abrir `http://localhost:3000`, destacar a Landing Page e alternar **Claro / Escuro** sem flash.
- Realizar login em `/login` (redirecionamento para `/lobby`) e mostrar brevemente `http://localhost:5000/api/docs`.

#### Passagem de bastão
> *"Com o usuário autenticado e a arquitetura base apresentada, o [Integrante 2] vai detalhar a gestão de salas no Lobby, a aba 'Minhas salas' com presença em tempo real, os limites de jogadores e rodadas e a expiração automática de 12 horas."*

---

### Parte 2 — Integrante 2: Gestão de Salas, `"Minhas salas"`, Limites & Expiração 12h
**Duração:** ~3,5 minutos

#### Pontos técnicos a apresentar
1. **Lobby & Filtros (`app/(private)/lobby/page.jsx`):** abas `Todas as salas`, `Com jogadores`, **`Minhas salas`** e entrada rápida por ID; uso de `prefetch={false}` nos links dinâmicos para evitar requisições `_rsc` abortadas.
2. **Presença em tempo real em `"Minhas salas"` (`GET /api/salas/minhas`):** explicar como `SalaController.listarMinhas` cruza os participantes ativos no MySQL com os sockets vivos em `io.in('sala_X').fetchSockets()` e `BlackjackManager.obterPresencaParticipante` para classificar `Jogando agora`, `Aguardando` e `Ausente`, usando `participantes.length` como fonte única de verdade (zero divergência TOCTOU).
3. **Limites configuráveis (`services/salaMetaService.js`):** capacidade de **`1` a `12` jogadores** (bloqueio duplo: `HTTP 409` na REST e `sala_encerrada` com `motivo: 'sala_lotada'` no WebSocket, mantendo reentrada de quem já participa) e limite de **`1` a `50` rodadas** (ou ilimitadas), com remoção da sala no banco **antes** de emitir `sala_encerrada` ao fim da última rodada.
4. **Expiração automática após 12h (`services/salaExpirationService.js`):** varredura no startup, a cada 5 minutos e sob demanda via query `SalaRepository.listarInativas` + timestamp em memória, com remoção respeitando toda a cadeia de chaves estrangeiras (`fecharERemover`).

#### Arquivos para apontar rapidamente
- `controllers/salaController.js`, `services/salaMetaService.js`, `services/salaExpirationService.js`, `repositories/SalaRepository.js`.

#### Demonstração ao vivo (~1 min)
- Clicar em **"Criar nova sala"**, configurar `nome`, **`4` jogadores** (mostrar validação para `> 12`) e **`3` rodadas**.
- Mostrar a sala na aba **`Minhas salas`** exibindo `Rodadas: 0 / 3`, badge `Criador` e status de presença ao vivo ao entrar/sair com `sair_sala` confirmado por `ack`.

#### Passagem de bastão
> *"Com a mesa criada e seus limites ativos, o [Integrante 3] vai mostrar o núcleo multiplayer no Socket.IO, a máquina de estados determinística, a prevenção de race conditions e jogar uma partida ao vivo."*

---

### Parte 3 — Integrante 3: Motor Multiplayer (Socket.IO), FSM, Concorrência & Regras do 21
**Duração:** ~4 minutos

#### Pontos técnicos a apresentar
1. **FSM Determinística (`sockets/blackjackManager.js`):** explicar o ciclo de 7 estados (`AGUARDANDO_JOGADORES` → `APOSTAS` → `AGUARDANDO_REINICIO` / `DISTRIBUICAO` → `TURNOS` → `DEALER` → `FINALIZADA`).
2. **Controle de Concorrência:** explicar como locks síncronos (`iniciandoApostas`, `finalizandoApostas`, `estado.apostando`, `processandoDealer`, `turnoAtual.bloqueado`) + `roundNonce`/`turnNonce` + débito SQL atômico (`WHERE par_saldo >= ?`) impedem perda de fichas no fim do timer de 15s, *double-spend*, corrida em `Dobrar (D)` e inserções órfãs de cartas (`fk_carta_rodada`).
3. **Baralho & Resiliência (`services/deckService.js`):** 6 baralhos via `Deck of Cards API` com distribuição inicial em **lote único** (`count = jogadores * 2 + 2`), timeout de `1800ms` e fallback automático **Fisher-Yates** em memória.
4. **Regras oficiais & Multi-aba (`sockets/jogoSocket.js`):** proteção server-side da carta oculta do Dealer (`CARD_BACK`), ações `Hit (H)`, `Stand (S)` e `Dobrar (D)`, Blackjack Natural `3:2` vencendo `21` de 3+ cartas, Dealer pulando compras extras se todos estouraram, e *grace period* de `3s` em desconexões.

#### Arquivos para apontar rapidamente
- `sockets/blackjackManager.js`, `sockets/jogoSocket.js`, `services/deckService.js`.

#### Demonstração ao vivo (~1,5 min)
- Com **2 usuários** na mesma sala:
  1. Confirmar apostas (antecipação imediata da fase).
  2. Demonstrar **Pedir (`H`)**, **Dobrar (`D`)** e **Parar (`S`)** usando atalhos de teclado.
  3. Mostrar a revelação da carta oculta do Dealer, a apuração automática e o botão **"Nova rodada agora"** (`proxima_rodada`).

#### Passagem de bastão
> *"Agora que vimos toda a sincronização e regras do motor em tempo real, o [Integrante 4] vai apresentar a arquitetura visual do Design System, a usabilidade da mesa e o módulo de economia de fichas e Moedas 21."*

---

### Parte 4 — Integrante 4: Design System, UX da Mesa & Economia de Fichas (`/fichas`)
**Duração:** ~4 minutos

#### Pontos técnicos a apresentar
1. **Design System em 3 Camadas (`app/globals.css`, `ThemeContext.jsx`):** paleta Royal Cobalt, suporte integral a **Tema Escuro e Claro** (WCAG AA), persistência em `localStorage` e classe `html.theme-switching` eliminando qualquer flash visual na alternância.
2. **Engenharia de UX na Mesa (`mesa/[id]/page.jsx`, `BetControls.jsx`, `HandDisplay.jsx`, `blackjackMath.js`):**
   - Layout `100dvh` em linha única desktop (`1440×900` e `1366×768`) mantendo `"Confirmar aposta"` sempre acima da dobra, e responsivo até `375×812` (`0px` de overflow horizontal).
   - **Apostas acumulativas** (`+10`, `+25`, `+50`, `+100`, `+500`) integradas a input numérico em `R$` + `Desfazer`, `Limpar`, `Repetir`, `2×` e `Máx`.
   - **Badge automático de pontuação** (*Soft* `7 / 17`, `BJ 21`, `Estourou`, `10 + ?`) e sobreposição adaptativa de cartas.
   - **Toast não-bloqueante** abaixo da sub-barra (`top: 120px/148px/152px`) e bloqueio limpo da UI durante `AGUARDANDO_REINICIO`.
3. **Economia de Fichas (`EconomiaService`, `EconomiaContext`, `/fichas`, `EconomiaModal`):**
   - **Moedas 21** ganhas a cada `21` completado (deduplicadas por rodada) e trocadas por pacotes **Bronze (`+250`)**, **Prata (`+900`)** e **Ouro (`+1.800`)**.
   - **Resgate gratuito de `+400` fichas a cada 12h** com contador regressivo ao vivo `HH:MM:SS` e sincronização instantânea da carteira no cabeçalho e nas mesas ativas (`sincronizarSaldoUsuarioEmSalas`).

#### Arquivos para apontar rapidamente
- `app/globals.css`, `app/context/ThemeContext.jsx`, `app/context/EconomiaContext.jsx`, `app/components/BetControls.jsx`, `app/(private)/fichas/page.jsx`, `services/economiaService.js`.

#### Demonstração ao vivo (~1,5 min)
- Na mesa, montar aposta acumulativa (`+10 +25 +50`), usar `Desfazer`/`2×`, mostrar o saldo da carteira no cabeçalho sincronizando na hora em formato `R$ X,XX` e alternar Tema Claro/Escuro.
- Abrir `/fichas` (ou o modal da carteira), mostrar os pacotes e clicar em **"Resgatar +400 fichas"**, exibindo o saldo atualizado e o cronômetro `11:59:59` rodando ao vivo.

#### Passagem de bastão
> *"Para fechar nossa apresentação, o [Integrante 5] vai demonstrar nossa bateria de 85 testes automatizados, os testes E2E reais executados na aplicação e como validamos a segurança e estabilidade do projeto."*

---

### Parte 5 — Integrante 5: Testes Automatizados (`85/85`), Auditoria E2E & Encerramento
**Duração:** ~3,5 minutos

#### Pontos técnicos a apresentar
1. **Arquitetura de Testes Isolados (`NODE_ENV=test` + `tests/mockPool.js`):** 85 testes executando em ~1,4s sem depender de banco externo nem sujar dados reais.
2. **Cobertura nos 4 pilares:**
   - **Segurança & Pentest (21 testes):** JWT, `scrypt` + `timingSafeEqual`, SQLi, débito atômico, carta oculta e post-bust lock.
   - **Motor de Gameplay & Matemática (23 testes):** FSM, `Dobrar`, Dealer anti-loop, tabela 3:2/1:1/Push e multi-aba.
   - **Salas, Limites & Economia (24 testes):** `Minhas salas`, limites `1..12` jogadores e `1..50` rodadas, expiração 12h, Moedas 21 e resgate `+400`/12h.
   - **Regressão E2E (17 testes — `REG-01`..`REG-17`):** cada um dos 12 defeitos encontrados nos testes E2E ao vivo recebeu teste automatizado permanente para impedir regressões.
3. **Validação E2E real e documentação:** mencionar os **35/35 testes E2E ao vivo** (REST + Socket.IO multiplayer), a auditoria Desktop/Mobile (`375×812`, `0px` overflow) e a organização final do repositório (`docs/GUIA_PRIMEIRA_EXECUCAO.md`, `agents.md`).

#### Demonstração ao vivo (~1 min)
```bash
npm test
```
Mostrar a saída `tests 85 · suites 17 · pass 85 · fail 0` em ~1,4s e abrir para perguntas da banca.

---

## 9. Checklist de Preparação Pré-Banca

1. **Ambiente configurado:** `.env` na raiz com credenciais válidas do MySQL 8 (detalhes completos em [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md)).
2. **Testes verdes antes de subir:** rodar `npm test` → confirmar `85/85 PASS`.
3. **Servidores rodando (2 terminais):**
   - Terminal 1 (Back-end na porta `5000`): `npm start`
   - Terminal 2 (Front-end em build de produção na porta `3000`): `npm run build && npm run start:web`
4. **Smoke-check rápido:**
   - `http://localhost:5000/api/health` → `{"status":"online",...}`
   - `http://localhost:5000/api/docs` → Swagger UI v`2.0.0` carregando
   - `http://localhost:3000` → Home renderizando em Dark/Light
5. **Duas contas prontas** (janela normal + janela anônima) para demonstrar o multiplayer sem atraso.
6. **Plano B para internet instável:** o baralho continua 100% funcional via fallback **Fisher-Yates** em `services/deckService.js`.

---

## 10. Banco de Perguntas Técnicas da Banca & Respostas Prontas

1. **P: Como vocês adicionaram limite de jogadores, limite de rodadas, expiração de 12h e Moedas 21 sem alterar o `banco.sql` fornecido?**  
   **R:** Preservamos intactas todas as 7 tabelas e constraints de `banco.sql`. A expiração de 12h calcula inatividade diretamente sobre `par_dtentrada`, `par_dtsaida`, `rod_dtinicio` e `rod_dtfim` (filtrando rodadas com aposta real em `tb_aposta`). Já os metadados de capacidade/rodadas e a carteira de Moedas 21/cooldown 12h usam persistência atômica (`write tmp` + `rename`) em `data/salas-meta.json` e `data/economia.json`, com operação 100% em memória sob `NODE_ENV=test`.

2. **P: Como vocês evitam perda de fichas ou saldo negativo quando um jogador clica em apostar no exato milissegundo em que o timer de 15s acaba ou envia duas requisições simultâneas?**  
   **R:** Combinamos três barreiras: (1) lock por participante `estado.apostando` contra requisições concorrentes; (2) débito SQL atômico `UPDATE tb_participante SET par_saldo = par_saldo - ? WHERE par_id = ? AND par_saldo >= ?`; e (3) em `finalizarFaseApostas`, a transição de `estado.fase` e `estado.rodId = null` ocorre sincronamente antes de qualquer `await`, enquanto `registrarAposta` revalida `finalizandoApostas`/`roundNonce` após o débito e executa rollback automático (`creditarSaldo`) caso a fase tenha encerrado durante o I/O. Isso está provado pelos testes `REG-01`, `REG-06` e `FIN-01..05`.

3. **P: Um usuário mal-intencionado consegue ver a carta oculta do Dealer abrindo a aba Network/WebSocket no DevTools?**  
   **R:** Não. Em `BlackjackManager.emitirEstadoMesa`, qualquer carta com `car_visivel === 'N'` tem código, imagem, valor e naipe substituídos por `CARD_BACK` e `0` no servidor antes de emitir `sincronizar_mesa`. A pontuação do Dealer também ignora cartas ocultas até a fase `DEALER`. Esse comportamento é testado continuamente em `TURN-04` e `MATH-01`.

4. **P: Por que vocês usaram `roundNonce` e `turnNonce` nos timers da sala?**  
   **R:** Em Node.js assíncrono, um `setTimeout` antigo ou uma operação de banco lenta pode resolver depois que a rodada já avançou ou reiniciou. Cada `agendarTimer` captura `expectedRoundNonce` e `expectedTurnNonce`; se o contador mudou quando o callback acorda, a execução é descartada imediatamente, impedindo auto-stands atrasados, pagamentos duplicados ou corrupção de fase.

5. **P: Como vocês evitam que a mesa trave se o jogador da vez fechar o navegador ou der F5?**  
   **R:** No evento `disconnect` (`sockets/jogoSocket.js`), verificamos via `io.in(roomName).fetchSockets()` se o usuário possui outra aba aberta na mesma sala. Se não tiver, aguardamos um *grace period* de `3 segundos` (permitindo um F5 sem perder a vez); se não reconectar, o servidor executa `pararTurno(..., 'desconexao')` e avança a fila automaticamente. Já em `sair_sala` explícito, o turno ou a fase de apostas destravam imediatamente com confirmação `ack`.

6. **P: O que acontece se a API externa `Deck of Cards API` cair durante a apresentação?**  
   **R:** `DeckService` impõe timeout de `1800ms`, faz a compra inicial em 1 requisição em lote e, em qualquer falha de rede/HTTP, ativa o fallback local embaralhado com algoritmo **Fisher-Yates**, filtrando cartas já sacadas naquela rodada para garantir ausência de duplicatas.

7. **P: Como a autenticação protege tanto as rotas REST quanto o WebSocket e o que ocorre se o token JWT expirar?**  
   **R:** O mesmo segredo JWT é validado no `authMiddleware.js` (REST) e no middleware `io.use` do handshake do Socket.IO. No front-end, `AuthContext` valida o token restaurado do `localStorage` contra `GET /api/auth/me` ao iniciar, e qualquer resposta `401/403` em `EconomiaContext`, `SocketContext` ou páginas privadas dispara `invalidarSessao()`, impedindo estados semi-autenticados.

8. **P: Por que a suíte de 85 testes não precisa de um servidor MySQL rodando?**  
   **R:** Em `database/db.js`, quando `NODE_ENV=test`, o construtor substitui o pool `mysql2` pelo `tests/mockPool.js`, que permite injetar um banco relacional em memória com suporte a `INSERT`, `UPDATE` condicional, `DELETE` e `SELECT`. Assim, os 85 testes validam controllers, repositórios, SQL parametrizado, FSM e sockets em ~1,4s em qualquer máquina ou pipeline CI.

9. **P: Como o sistema garante que um jogador não ganhe Moedas 21 infinitas na mesma rodada ou burle o cooldown de 12 horas do resgate gratuito?**  
   **R:** Ambas as regras são enforçadas no servidor (`EconomiaService`): o ganho de Moeda 21 é deduplicado pela chave `(usuId, rodId)` com lock por usuário, e o resgate gratuito grava `ultimoResgateEm` em timestamp UTC no servidor, rejeitando novas tentativas dentro da janela de 12h com `HTTP 429` + `restanteMs` real (o cronômetro `HH:MM:SS` no front-end é apenas reflexo visual do servidor).

10. **P: Como foi organizado o uso de agentes de IA durante o desenvolvimento?**  
    **R:** Todo o histórico de skills, papéis de agentes, iterações de workflows e gates de validação foi consolidado em um único documento transparente na raiz do projeto ([`agents.md`](agents.md)), enquanto todos os scripts temporários de orquestração foram removidos para entregar um repositório limpo e focado na aplicação.
