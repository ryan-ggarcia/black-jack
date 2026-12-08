# Guia Completo do Projeto & Roteiro de Apresentação (5 Integrantes) — FIPP21 Blackjack Multiplayer

> **Projeto:** FIPP21 — Plataforma Multiplayer de Blackjack (21) em Tempo Real  
> **Stack:** Next.js 16 + React 19 (Front-end) · Node.js + Express + Socket.IO v4 (Back-end) · MySQL 8 (Banco de Dados) · Deck of Cards API + Fallback Fisher-Yates  
> **Qualidade:** 68 testes automatizados aprovados em 16 suítes (`npm run test:security`, 100% em memória)  
> **Tempo total sugerido de apresentação:** 15 a 20 minutos (~3 a 4 minutos por integrante)

---

## Sumário

1. [Visão Geral & Arquitetura do Sistema](#1-visão-geral--arquitetura-do-sistema)
2. [Catálogo Completo das Regras de Negócio](#2-catálogo-completo-das-regras-de-negócio)
3. [Divisão da Apresentação em 5 Partes (1 por Integrante)](#3-divisão-da-apresentação-em-5-partes-1-por-integrante)
   - [Parte 1 — Visão Geral, Arquitetura, Banco de Dados & Segurança (Auth/JWT)](#parte-1--integrante-1-visão-geral-arquitetura-banco-de-dados--segurança)
   - [Parte 2 — Gestão de Salas, Aba "Minhas salas", Limite de Rodadas & Expiração 12h](#parte-2--integrante-2-gestão-de-salas-aba-minhas-salas-limite-de-rodadas--expiração-12h)
   - [Parte 3 — Motor Multiplayer (Socket.IO), Máquina de Estados & Regras do 21](#parte-3--integrante-3-motor-multiplayer-socketio-máquina-de-estados--regras-do-21)
   - [Parte 4 — Design System, Nova Mesa de Jogo & Economia de Fichas (/fichas)](#parte-4--integrante-4-design-system-nova-mesa-de-jogo--economia-de-fichas-fichas)
   - [Parte 5 — Testes Automatizados (68/68), Auditoria de Segurança & Fechamento](#parte-5--integrante-5-testes-automatizados-6868-auditoria-de-segurança--fechamento)
4. [Checklist de Preparação antes de Apresentar](#4-checklist-de-preparação-antes-de-apresentar)
5. [Perguntas Frequentes da Banca & Respostas Prontas](#5-perguntas-frequentes-da-banca--respostas-prontas)

---

## 1. Visão Geral & Arquitetura do Sistema

O **FIPP21** é uma aplicação web fullstack de **Blackjack (21) multiplayer em tempo real**, na qual cada jogador cria sua conta, abre ou entra em mesas compartilhadas e compete individualmente contra o Dealer seguindo regras autênticas de cassino.

```mermaid
flowchart LR
    subgraph Frontend["Front-end · Next.js 16 + React 19 (Porta 3000)"]
        UI["Páginas: /, /login, /cadastro, /sobre, /lobby, /mesa/[id], /fichas"]
        CTX["Context API: AuthContext · SocketContext · ThemeContext · EconomiaContext"]
    end

    subgraph Backend["Back-end · Node.js + Express + Socket.IO (Porta 5000)"]
        REST["API RESTful: /api/auth · /api/salas · /api/economia · /api/docs (Swagger)"]
        WS["Socket.IO: jogoSocket.js + BlackjackManager (FSM Determinística)"]
        SVC["Serviços: DeckService · SalaExpirationService · SalaMetaService · EconomiaService"]
    end

    subgraph Persistence["Persistência & Externos"]
        DB["MySQL 8 (banco.sql — 7 tabelas)"]
        META["JSON Atômico (data/salas-meta.json · data/economia.json)"]
        DECK["Deck of Cards API (6 baralhos + fallback Fisher-Yates)"]
    end

    UI --> CTX
    CTX -- "HTTP + JWT Bearer" --> REST
    CTX -- "WebSocket + JWT Auth" --> WS
    REST --> SVC
    WS --> SVC
    REST --> DB
    WS --> DB
    SVC --> META
    SVC --> DECK
```

### Mapa de Rotas da Aplicação

| Tipo | Rota | Finalidade |
| :--- | :--- | :--- |
| **Front-end (Público)** | `/` · `/login` · `/cadastro` · `/sobre` | Landing page, autenticação, cadastro e regras do jogo |
| **Front-end (Privado)** | `/lobby` · `/mesa/[id]` · `/fichas` | Listagem/criação de salas, aba `"Minhas salas"`, mesa ao vivo e loja/resgate de fichas |
| **API Auth** | `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me` | Registro, login com JWT e recuperação da sessão |
| **API Salas** | `POST /api/salas` · `GET /api/salas` · `GET /api/salas/minhas` · `GET /api/salas/:id` · `POST /api/salas/:id/entrar` · `POST /api/salas/:id/sair` | CRUD/entrada de mesas, limite de rodadas e acompanhamento de presença em `"Minhas salas"` |
| **API Economia** | `GET /api/economia` · `POST /api/economia/resgatar` · `POST /api/economia/comprar` | Consulta de Moedas 21 / cooldown 12h, resgate de `+400` fichas e compra de pacotes |
| **Documentação & Saúde** | `GET /api/docs` · `GET /api/health` | Documentação Swagger interativa e health check |

---

## 2. Catálogo Completo das Regras de Negócio

### 2.1 Autenticação e Segurança
- **Senhas:** armazenadas com `crypto.scrypt` + salt aleatório de 16 bytes e validação resistente a *timing attack* (`crypto.timingSafeEqual`) em `utils/security.js`.
- **Sessão:** autenticação via **JWT (`Bearer token`)** validado tanto nas rotas REST (`middlewares/authMiddleware.js`) quanto no handshake do WebSocket (`sockets/jogoSocket.js`).
- **SQL Injection:** 100% das queries nos repositórios usam *prepared statements* parametrizados (`?`).

### 2.2 Salas, Presença, Limite de Rodadas e Expiração (12h)
- **Compatibilidade total com `banco.sql`:** o sistema utiliza integralmente as 7 tabelas oficiais (`tb_usuario`, `tb_sala`, `tb_participante`, `tb_rodada`, `tb_aposta`, `tb_turno`, `tb_carta`), sem exigir `ALTER TABLE` no banco compartilhado. Metadados complementares (`maxRodadas` e economia) são persistidos atomicamente em `data/salas-meta.json` e `data/economia.json`.
- **Saldo inicial na sala:** todo participante começa com **`R$ 1.000,00`** (ou mais, caso tenha fichas acumuladas na carteira/economia).
- **Aba `"Minhas salas"` (`GET /api/salas/minhas`):** permite ao criador ver exclusivamente as salas abertas por ele, acompanhando em tempo real quem está **`Jogando agora`** (ativo e conectado via Socket.IO), **`Ausente`** (ativo no banco mas sem socket conectado) ou **`Saiu`** (`par_dtsaida` preenchido), além do progresso de rodadas.
- **Limite de rodadas e de jogadores na criação da sala (`SalaMetaService`):** ao criar uma mesa, o usuário pode deixar **Ilimitada** (`null`) ou definir um limite inteiro entre **`1` e `50`** rodadas, e também delimitar a capacidade da sala entre **`1` e `12` jogadores** (padrão máximo de `12`). Salas lotadas bloqueiam novos entrantes tanto na API REST (`HTTP 409`) quanto no WebSocket (`motivo: 'sala_lotada'`), exibindo o indicador `Lotada` no Lobby (mantendo reentrada liberada para quem já está ativo na mesa). Ao encerrar a última rodada configurada, a mesa exibe o resumo final com aviso de limite atingido, emite `sala_encerrada` (`motivo: 'limite_rodadas'`) após 5 segundos e fecha a sala automaticamente.
- **Expiração automática por inatividade (`SalaExpirationService`):** uma sala pode ficar aberta por no máximo **12 horas sem movimentação** (entrada/saída, apostas, jogadas ou rodadas com aposta). Uma varredura roda na inicialização do servidor, periodicamente a cada 5 minutos e sob demanda ao listar/acessar salas; salas inativas `>= 12h` emitem `sala_encerrada`, limpam timers em memória e são removidas respeitando todas as chaves estrangeiras.

### 2.3 Regras do Jogo 21 (Blackjack Multiplayer)
- **Objetivo:** superar a pontuação do Dealer sem ultrapassar **21 pontos**. Cada jogador compete individualmente contra o Dealer.
- **Valores das cartas (`DeckService.calcularPontos`):**
  - `2` a `10`: valor nominal.
  - `J`, `Q`, `K`: `10` pontos.
  - `Ás (A)`: vale **`11`** ou **`1`** automaticamente (mão *Soft* exibida como `7 / 17` até o Ás colapsar para `1` ou o turno encerrar).
- **Entrada em andamento:** se um jogador entra durante uma rodada já iniciada, ele acompanha a mesa e passa a jogar a partir da próxima rodada (sem risco de debitar saldo fora da rodada).
- **Saldo mínimo para jogar:** **`R$ 10,00`** (aposta mínima de `R$ 10,00`, arredondada em 2 casas decimais e debitada atomicamente com `WHERE par_saldo >= ?` para impedir saldo negativo mesmo sob concorrência).
- **Fases da Máquina de Estados (`BlackjackManager`):**
  1. `AGUARDANDO_JOGADORES` → inicia automaticamente quando há ao menos 1 jogador elegível conectado.
  2. `APOSTAS` (`15s`, antecipada instantaneamente assim que todos os elegíveis apostam) → fichas acumulativas (`10`, `25`, `50`, `100`, `500`), campo numérico digitável, `Desfazer`, `Limpar`, `Repetir`, `2×` e `Máx`.
  3. `DISTRIBUICAO` → compra em lote (`Deck of Cards API` com 6 baralhos ou fallback Fisher-Yates sem repetição): 2 cartas visíveis para cada jogador; 2 cartas para o Dealer (1 visível + 1 oculta com `car_visivel = 'N'`, nunca vazada no `sincronizar_mesa`).
  4. `TURNOS` (`20s` por jogador, com auto-stand no timeout e *grace period* de `3s` em desconexão para suportar F5 e múltiplas abas):
     - **Pedir carta (`H` / Hit):** compra 1 carta; se `> 21`, **Estourou** imediatamente; se `=== 21`, para automaticamente (`21!`).
     - **Parar (`S` / Stand):** encerra o turno mantendo a pontuação atual.
     - **Dobrar (`D` / Double Down):** disponível nas **2 primeiras cartas** quando `saldo >= aposta`; debita `+1×` a aposta, soma em `tb_aposta`, compra exatamente **1 carta** e encerra o turno.
     - **Blackjack Natural (`21` nas 2 primeiras cartas):** marcado como `Blackjack!` e avança automaticamente sem precisar clicar.
  5. `DEALER` → revela a carta oculta. Se **todos os jogadores estouraram**, pula compras extras e finaliza direto. Caso contrário, compra obrigatoriamente com **`16` ou menos** e para com **`17` ou mais** (com teto de segurança de cartas e cancelamento por `roundNonce`).
  6. `FINALIZADA` (`5s` com contagem regressiva viva e botão **"Nova rodada agora"** para avançar imediatamente):
     - **Estourou (`> 21`):** perde a aposta (mesmo se o Dealer estourar).
     - **Blackjack Natural do jogador (2 cartas) vs. não-Natural do Dealer (mesmo 21 em 3+ cartas):** paga **3:2** (`2,5×` o valor apostado).
     - **Blackjack Natural do Dealer vs. 21 em 3+ cartas do jogador:** vitória da casa (derrota do jogador).
     - **Vitória comum (maior pontuação ou Dealer estourou):** paga **1:1** (`2×` o valor apostado).
     - **Empate (*Push*):** devolve `1×` a aposta (exibido em destaque neutro/âmbar como devolução, sem confundir com lucro).

### 2.4 Economia de Fichas, Moedas 21 e Resgate de 12 Horas (`/fichas`)
- **Ganho de Moeda 21:** sempre que o jogador termina uma mão com **exatamente 21 pontos** (Blackjack Natural ou 21 com 3+ cartas), ganha automaticamente **`+1 Moeda 21`** (deduplicada por `(usuId, rodId)` para evitar crédito duplo na mesma rodada), com notificação celebrativa na mesa.
- **Pacotes de troca com Moedas 21 (`POST /api/economia/comprar`):**
  | Pacote | Custo | Fichas recebidas | Destaque |
  | :--- | :---: | :---: | :--- |
  | **Pacote Bronze** (`pack_pequeno`) | `1` Moeda 21 | `+250` fichas | Entrada rápida |
  | **Pacote Prata** (`pack_medio`) | `3` Moedas 21 | `+900` fichas | `+20%` bônus (Destaque) |
  | **Pacote Ouro** (`pack_grande`) | `5` Moedas 21 | `+1.800` fichas | `+44%` bônus |
- **Resgate gratuito a cada 12 horas (`POST /api/economia/resgatar`):** qualquer usuário autenticado pode resgatar **`+400 fichas`** gratuitamente a cada **12 horas**, acompanhado por um **contador regressivo ao vivo (`HH:MM:SS`)** sincronizado com o servidor.
- **Integração imediata com a mesa:** se o usuário resgatar ou comprar fichas enquanto estiver sentado em uma sala (inclusive se tiver ficado sem saldo `< R$ 10`), o saldo é creditado na hora na mesa ativa via Socket.IO e destrava imediatamente a próxima rodada; se estiver fora de mesa, fica acumulado em sua carteira e é aplicado automaticamente ao entrar em uma sala.

---

## 3. Divisão da Apresentação em 5 Partes (1 por Integrante)

> **Dica de ouro para o grupo:** deixem **2 abas do navegador** abertas (ou 1 normal + 1 anônima) com dois usuários diferentes logados para demonstrar o multiplayer real na Parte 3, além de 1 aba no Swagger (`http://localhost:5000/api/docs`) e 1 terminal pronto para rodar os testes na Parte 5.

---

### Parte 1 — Integrante 1: Visão Geral, Arquitetura, Banco de Dados & Segurança
**Duração sugerida:** ~3 minutos  
**Foco:** Contextualizar o sistema, arquitetura fullstack, modelagem do banco e segurança de autenticação.

#### O que explicar
1. **Apresentação do FIPP21:** plataforma multiplayer de Blackjack em tempo real separada em **área pública** (`/`, `/login`, `/cadastro`, `/sobre`) e **área restrita** (`/lobby`, `/mesa/[id]`, `/fichas`).
2. **Arquitetura em camadas:** Front-end em Next.js 16 + React 19 (Context API para Auth, Socket, Tema e Economia) se comunicando via **REST + JWT** para operações CRUD e **Socket.IO** para eventos de partida em tempo real.
3. **Banco de Dados (`banco.sql`):** mostrar rapidamente as **7 tabelas** (`tb_usuario`, `tb_sala`, `tb_participante`, `tb_rodada`, `tb_aposta`, `tb_turno`, `tb_carta`), destacando que o Dealer é representado por `par_id = NULL` em `tb_carta` e `tb_turno`, e que todas as novas funcionalidades respeitam 100% o schema oficial sem `ALTER TABLE`.
4. **Segurança na base:** senhas com `scrypt` + salt aleatório (`utils/security.js`), JWT assinado (`middlewares/authMiddleware.js`) e documentação automática no **Swagger** (`http://localhost:5000/api/docs`).

#### Demonstração ao vivo (1 min)
- Abrir `http://localhost:3000`, mostrar a landing page e alternar o **Tema Claro / Escuro** no cabeçalho.
- Fazer cadastro ou login em `/login` (mostrando validação e redirecionamento seguro ao `/lobby`).
- Mostrar rapidamente `http://localhost:5000/api/docs` (Swagger).

#### Passagem de bastão
> *"Agora que o usuário está autenticado e dentro do Lobby, o [Nome do Integrante 2] vai mostrar como funciona a gestão das salas, a nova aba 'Minhas salas', o limite de rodadas e o fechamento automático por inatividade."*

---

### Parte 2 — Integrante 2: Gestão de Salas, Aba "Minhas salas", Limite de Rodadas & Expiração 12h
**Duração sugerida:** ~3 minutos  
**Foco:** Ciclo de vida das salas no Lobby e no back-end.

#### O que explicar
1. **Filtros e navegação no Lobby (`app/(private)/lobby/page.jsx`):** abas `Todas as salas`, `Com jogadores` e a nova aba **`Minhas salas`**, além de entrada rápida por ID da mesa.
2. **Aba `"Minhas salas"` (`GET /api/salas/minhas`):** explicar como `SalaController.listarMinhas` consulta as salas criadas pelo usuário no MySQL e cruza com as conexões vivas do Socket.IO (`io.in('sala_X').fetchSockets()`) para exibir quem está **`Jogando agora`**, **`Ausente`** ou **`Saiu`**.
3. **Limite configurável de rodadas e jogadores (`services/salaMetaService.js`):** explicar que durante a criação da mesa o criador define o limite de rodadas (**Ilimitada** ou **`1` a `50`**) e o limite de jogadores (**`1` a `12`**, máximo de 12 por sala), tudo persistido atomicamente em `data/salas-meta.json` sem mexer em `banco.sql`. Ao atingir a lotação máxima, novos jogadores recebem bloqueio `HTTP 409`/WebSocket; ao concluir a última rodada, a sala encerra automaticamente (`motivo: 'limite_rodadas'`).
4. **Expiração automática em 12 horas (`services/salaExpirationService.js` + `SalaRepository.listarInativas`):** explicar que salas sem movimentação real por 12 horas são fechadas e removidas automaticamente (varredura no startup, a cada 5 minutos e sob demanda), evitando salas abandonadas acumulando no banco.

#### Demonstração ao vivo (1 min)
- No `/lobby`, clicar em **"Criar nova sala"**, dar um nome (ex.: `"Mesa Apresentação"`), escolher um limite de rodadas (ex.: `5`) e um limite de jogadores (ex.: `4` de até `12`) e criar.
- Voltar ao `/lobby` em outra aba, clicar na aba **`Minhas salas`** e mostrar o card exibindo o limite de rodadas (`0 / 5`), o criador e a lista de participantes com status **`Jogando agora`** vs **`Ausente`**.

#### Passagem de bastão
> *"Com a sala aberta e configurada, o [Nome do Integrante 3] vai entrar na mesa para explicar o motor multiplayer em Socket.IO, a máquina de estados e jogar uma rodada completa ao vivo."*

---

### Parte 3 — Integrante 3: Motor Multiplayer (Socket.IO), Máquina de Estados & Regras do 21
**Duração sugerida:** ~4 minutos  
**Foco:** Coração do jogo — `BlackjackManager`, `jogoSocket.js`, `DeckService` e regras do Blackjack.

#### O que explicar
1. **Máquina de Estados Determinística (`sockets/blackjackManager.js`):** explicar o fluxo das 6 fases (`AGUARDANDO_JOGADORES` → `APOSTAS` → `DISTRIBUICAO` → `TURNOS` → `DEALER` → `FINALIZADA`) protegido por **locks síncronos**, **`roundNonce`/`turnNonce`** e timer único cancelável — eliminando race conditions (como entrada dupla, pagamento duplicado ou loop do dealer).
2. **Baralho & Performance (`services/deckService.js`):** integração com a **Deck of Cards API** (`deck_count=6`) comprando a distribuição inicial em **1 única requisição em lote**, com fallback automático Fisher-Yates em memória (sem repetir cartas já distribuídas na rodada) caso a API externa oscile.
3. **Regras oficiais implementadas:**
   - Cálculo inteligente do Ás (`1` ou `11` — mãos *Soft* e *Hard*).
   - Ações do jogador: **Pedir carta (`H`)**, **Parar (`S`)** e **Dobrar (`D` / Double Down)** nas 2 primeiras cartas com débito atômico em `tb_participante` e soma em `tb_aposta`.
   - Carta oculta do Dealer protegida no back-end (nunca enviada no payload antes da revelação).
   - Regra fixa do Dealer (compra até 16, para em 17+; se todos estouraram, pula compras extras) e tabela completa de pagamentos (**3:2** para Blackjack Natural, **1:1** vitória comum, **Push** devolução, Natural vencendo 21 de 3+ cartas).
4. **Resiliência multiplayer (`sockets/jogoSocket.js`):** reconexão com *grace period* de `3s` (não derruba o turno em F5 rápido nem ao fechar uma segunda aba do mesmo usuário) e saída limpa (`sair_sala`) destravando apostas e turnos imediatamente.

#### Demonstração ao vivo (1,5 min)
- Com **2 usuários** na mesma sala (ou 1 jogador demonstrando rápido):
  1. Confirmar aposta e mostrar a antecipação automática da fase de apostas.
  2. Demonstrar **Pedir carta (`H`)**, **Dobrar (`D`)** ou **Parar (`S`)** (atalhos de teclado funcionando!).
  3. Mostrar a revelação da carta do Dealer, a apuração automática e o botão **"Nova rodada agora"** no painel de resultado não-bloqueante.

#### Passagem de bastão
> *"Vocês viram o jogo fluindo na mesa; agora o [Nome do Integrante 4] vai detalhar as melhorias de interface/UX que construímos na mesa e o sistema de economia com Moedas 21 e resgate de fichas."*

---

### Parte 4 — Integrante 4: Design System, Nova Mesa de Jogo & Economia de Fichas (`/fichas`)
**Duração sugerida:** ~4 minutos  
**Foco:** Experiência visual da mesa, acessibilidade/temas e o sistema de recompensas e fichas.

#### O que explicar
1. **Design System & Dual-Theme (`app/globals.css`, `ThemeContext.jsx`, `ThemeToggle.jsx`):**
   - Arquitetura de **tokens CSS em 3 camadas** (primitivos → semânticos → componentes), paleta moderna em **Azul Royal**, suporte completo a **Tema Escuro e Tema Claro** persistente em `localStorage` e contraste acessível (WCAG AA).
2. **Redesign da Mesa de Jogo (`mesa/[id]/page.jsx`, `BetControls.jsx`, `HandDisplay.jsx`, `blackjackMath.js`):**
   - **Mesa `100dvh` em arco** sem scroll em notebooks e responsiva no mobile (`375px`).
   - **Apostas acumulativas + Input numérico:** clicar nas fichas (`10, 25, 50, 100, 500`) vai **somando** o valor, sincronizado com campo digitável em `R$` + ações rápidas **`Desfazer`**, **`Limpar`**, **`Repetir`**, **`2×`** e **`Máx`**.
   - **Badge automático de soma das cartas:** exibido em tempo real para todos os jogadores e para o Dealer, diferenciando mãos **Soft (`7 / 17`)**, **Blackjack (`BJ 21`)**, **Estourou** e carta oculta (**`10 + ?`**), com sobreposição adaptativa para nunca vazar cartas para fora do feltro.
   - **Resultado não-bloqueante:** cartas permanecem visíveis sobre o feltro ao fim da mão, com distinção visual clara entre Vitória, Blackjack 3:2, Empate (devolução) e Derrota.
3. **Economia de Fichas (`/fichas`, `EconomiaService`, `EconomiaContext`):**
   - **Moedas 21:** cada vez que o jogador completa **21** na mesa, ganha automaticamente **`+1 Moeda 21`** (com toast celebrativo na mesa e histórico persistente).
   - **Troca por pacotes de fichas:** **Bronze** (`1 → 250`), **Prata** (`3 → 900`, +20% bônus) e **Ouro** (`5 → 1.800`, +44% bônus).
   - **Resgate gratuito de 400 fichas a cada 12h:** com **contador regressivo ao vivo (`HH:MM:SS`)** sincronizado pelo servidor. Se o jogador estiver sentado em uma mesa sem fichas (`< R$ 10`), o resgate credita direto na mesa e destrava imediatamente uma nova rodada.

#### Demonstração ao vivo (1,5 min)
- Na mesa, mostrar o clique **acumulativo nas fichas** (`10 + 25 + 50 = 85`), digitar um valor no campo numérico, usar `Desfazer`/`2×` e apontar o **badge automático de soma das cartas** (alternando Tema Claro/Escuro na própria mesa).
- Clicar em **`Fichas`** no cabeçalho (`/fichas`), mostrar o saldo de **Moedas 21**, os 3 pacotes (Bronze/Prata/Ouro) e clicar em **"Resgatar +400 fichas"** para ver o saldo atualizar na hora e o **contador de 12h (`11:59:59`)** começar a rodar ao vivo.

#### Passagem de bastão
> *"Para encerrar, o [Nome do Integrante 5] vai mostrar como garantimos a confiabilidade e a segurança de todas essas regras com nossa suíte de 64 testes automatizados."*

---

### Parte 5 — Integrante 5: Testes Automatizados (`68/68`), Auditoria de Segurança & Fechamento
**Duração sugerida:** ~3 minutos  
**Foco:** Provar solidez de engenharia, rodar testes ao vivo e conduzir o encerramento / perguntas da banca.

#### O que explicar
1. **Estratégia de Testes (`NODE_ENV=test` + `tests/mockPool.js`):**
   - Toda a suíte roda **100% em memória** em menos de 1 segundo, sem depender nem sujar o banco MySQL de produção.
2. **Os 4 pilares cobertos pelos 68 testes (16 suítes em `tests/*.test.js`):**
   - **Segurança REST & Auth (`pentest_rest_jwt_sqli.test.js`):** bloqueio sem token, JWT forjado, `alg: none`, token expirado, `scrypt` + `timingSafeEqual` e resistência a **SQL Injection** em todos os repositórios.
   - **Integridade Financeira & Concorrência (`pentest_financial_concurrency.test.js`):** rejeição de apostas inválidas/negativas/acima do saldo, prevenção de saldo negativo sob concorrência (`WHERE par_saldo >= ?`) e bloqueio de aposta duplicada (*double-spend*).
   - **Motor de Jogo, Turnos & Regras (`pentest_state_machine_turns.test.js`, `blackjack_gameplay_audit.test.js`):** proteção da carta oculta do Dealer, bloqueio de ações fora do turno, correção de entrada dupla StrictMode, teto anti-loop do Dealer, `Dobrar (Double Down)`, pagamentos 3:2 vs 21 de 3+ cartas e desconexão multi-aba.
   - **Novas Regras de Negócio (`lobby_economy_features.test.js`, `salas_iteracao1.test.js`, `sala_limite_jogadores.test.js`, `economia_iteracao1.test.js`, `socket_rodadas_moeda21.test.js`):** aba `"Minhas salas"`, limite de rodadas (`1..50`) com encerramento automático, limite de jogadores por sala (`1..12` com bloqueio REST 409 e Socket.IO), ganho de Moeda 21 deduplicado, compra de pacotes e cooldown real de 12h para resgate de `+400` fichas.
3. **Encerramento:** resumir o diferencial do grupo — um sistema completo que cumpre 100% das competências funcionais e tecnológicas (Next/React, Node/Express, MySQL, JWT, Swagger, WebSocket) somadas a uma UX moderna com temas Claro/Escuro, economia gamificada e cobertura automatizada de segurança.

#### Demonstração ao vivo (1 min)
- No terminal, executar ao vivo:
  ```bash
  npm run test:security
  ```
- Mostrar o resultado final (`tests 68 · suites 16 · pass 68 · fail 0`) em ~1 segundo e abrir para perguntas da banca.

---

## 4. Checklist de Preparação antes de Apresentar

1. **Verificar o `.env` na raiz do projeto:** confirmar `DB_HOST`, `DB_PORT=3306`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `PORT=5000` e `JWT_SECRET`.
2. **Subir os dois servidores (em 2 terminais):**
   - Terminal 1 (Back-end na porta `5000`):
     ```bash
     npm start
     ```
   - Terminal 2 (Front-end na porta `3000`):
     ```bash
     npm run build && npm run start:web
     ```
     *(ou `npm run dev` se quiser hot-reload).*
3. **Testar saúde rápida antes de projetar a tela:**
   - Back-end: `http://localhost:5000/api/health` → `{"status":"online",...}`
   - Swagger: `http://localhost:5000/api/docs`
   - Front-end: `http://localhost:3000`
4. **Preparar 2 contas prontas** (ex.: 1 janela normal + 1 janela anônima) para testar o multiplayer e a presença em `"Minhas salas"` sem perder tempo digitando cadastro duas vezes.
5. **Se a internet da sala oscilar:** o baralho continua funcionando normalmente graças ao **fallback local Fisher-Yates** em `services/deckService.js`.

---

## 5. Perguntas Frequentes da Banca & Respostas Prontas

- **P: Vocês precisaram alterar o `banco.sql` fornecido para criar limite de rodadas, expiração de 12h e Moedas 21?**  
  **R:** *Não.* Mantivemos 100% da compatibilidade com as 7 tabelas originais de `banco.sql`. A expiração de 12h calcula a última movimentação diretamente pelas colunas existentes (`par_dtentrada`, `par_dtsaida`, `rod_dtinicio`, `rod_dtfim` com aposta em `tb_aposta`). Já o limite de rodadas e a economia de Moedas 21/resgate 12h usam persistência atômica complementar em `data/*.json` (e em memória nos testes), preservando o banco compartilhado intacto.

- **P: Como vocês evitam que um jogador trapaceie mandando 2 apostas ao mesmo tempo ou tentando ver a carta oculta do Dealer pelo DevTools?**  
  **R:** *Em duas camadas.* Para concorrência financeira, combinamos um lock em memória (`estado.apostando`) com débito atômico no MySQL (`UPDATE tb_participante SET par_saldo = par_saldo - ? WHERE par_id = ? AND par_saldo >= ?`). Para a carta oculta do Dealer, o back-end substitui código, valor e imagem por `CARD_BACK` antes de emitir `sincronizar_mesa`, garantindo que o valor real só saia do servidor quando chega a fase `DEALER`.

- **P: O que acontece se um jogador fechar a aba no meio do turno ou der F5?**  
  **R:** *O servidor verifica via `fetchSockets()` se o usuário tem outra aba aberta na mesma sala; se não tiver, aguarda um grace period de 3 segundos (permitindo um F5 sem perder a vez) antes de executar auto-stand, evitando que a mesa trave para os demais jogadores.*

- **P: E se a API externa `Deck of Cards API` cair ou ficar lenta durante a partida?**  
  **R:** *`DeckService` usa timeout curto (`1800ms`), faz a distribuição inicial em uma única chamada em lote e, em qualquer falha, assume instantaneamente um baralho local embaralhado com algoritmo Fisher-Yates filtrando cartas já sacadas naquela rodada para nunca duplicar cartas.*
