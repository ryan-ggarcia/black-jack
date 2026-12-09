# Registro Consolidado de Agentes de IA, Skills e Iterações — FIPP21 Blackjack Multiplayer

> **Política de limpeza para apresentação:** Todos os scripts temporários de orquestração (`workflows/*.py`), definições auxiliares e arquivos transitórios de automação foram **removidos do repositório**. Este arquivo único (`agents.md`) centraliza o histórico completo de governança, **skills utilizadas**, **papéis e modelos de agentes** e **todas as iterações executadas** ao longo da construção, auditoria e endurecimento do projeto.

---

## Sumário

1. [Governança, Invariantes e Critérios de Aceite](#1-governança-invariantes-e-critérios-de-aceite)
2. [Catálogo Completo de Skills Utilizadas](#2-catálogo-completo-de-skills-utilizadas)
3. [Modelos e Papéis de Agentes Utilizados](#3-modelos-e-papéis-de-agentes-utilizados)
4. [Linha do Tempo de Todas as Iterações Multi-Agente](#4-linha-do-tempo-de-todas-as-iterações-multi-agente)
5. [Evolução Quantitativa da Cobertura de Testes](#5-evolução-quantitativa-da-cobertura-de-testes)
6. [Arquivos-Chave Produzidos e Validados](#6-arquivos-chave-produzidos-e-validados)

---

## 1. Governança, Invariantes e Critérios de Aceite

Todas as iterações executadas por agentes seguiram **cinco invariantes obrigatórias**, verificadas por gates automatizados antes de qualquer commit:

1. **Integridade absoluta de [`banco.sql`](banco.sql):** nenhum agente teve permissão para executar `ALTER TABLE` ou modificar colunas/constraints das 7 tabelas oficiais (`tb_usuario`, `tb_sala`, `tb_participante`, `tb_rodada`, `tb_aposta`, `tb_turno`, `tb_carta`).
2. **Isolamento determinístico de testes (`NODE_ENV=test`):** toda nova regra ou correção deveria ser verificada em memória com [`tests/mockPool.js`](tests/mockPool.js), sem tocar no banco MySQL real e sem gravar arquivos em `data/`.
3. **Propriedade disjunta de arquivos por estágio:** em pipelines multi-agente (como o loop de correção E2E), cada agente atuou sobre um conjunto disjunto de arquivos ou em estágios sequenciais sincronizados, eliminando conflitos de escrita.
4. **Limpeza de dados pós-E2E ao vivo:** todo teste contra servidor/MySQL real removeu integralmente contas temporárias, salas de teste e chaves locais em `data/economia.json` e `data/salas-meta.json` ao final da bateria.
5. **Gates objetivos de aprovação:** uma iteração só era marcada como `APPROVED` após passar simultaneamente em:
   - `npm test` (`100% PASS`, zero falhas/skips);
   - `npm run build` (build de produção Next.js `16.5.1` com zero erros);
   - Testes E2E ao vivo (REST + Socket.IO multiplayer + Browser Playwright Desktop/Mobile quando aplicável).

---

## 2. Catálogo Completo de Skills Utilizadas

As seguintes skills especializadas foram carregadas e aplicadas durante o desenvolvimento, design, orquestração e validação do FIPP21:

| Skill | Domínio / Categoria | Como foi aplicada no projeto |
| :--- | :--- | :--- |
| **`ui-ux-pro-max`** | Design de Produto & UX | Definição da ergonomia da mesa de Blackjack em viewport único (`100dvh`), hierarquia visual da área de apostas, contraste WCAG AA nos modos Escuro e Claro e organização do fluxo Lobby → Mesa → `/fichas`. |
| **`design-system`** | Arquitetura de Design System | Estruturação dos tokens CSS em **3 camadas** em [`app/globals.css`](app/globals.css) (primitivos → semânticos → componentes), paleta **Royal Cobalt**, superfícies de feltro e consistência de tipografia/espaçamento. |
| **`ui-styling`** | Estilização & Responsividade | Refinamento de microinterações, eliminação de flash branco-sobre-branco na troca de tema (`html.theme-switching`), ajuste de breakpoints Desktop (`1440×900` / `1366×768`), Tablet (`641–960px`) e Mobile (`375×812` com `0px` de overflow). |
| **`design`** | Composição Visual & UI | Desenho vetorial das cartas ([`PlayingCard.jsx`](app/components/PlayingCard.jsx)), layout em arco da mesa multiplayer, badges Soft/Hard, modal `EconomiaModal` e tela de autenticação dividida (`AuthSplitShell`). |
| **`run-workflow`** | Orquestração Programática em Python | Execução dos pipelines multi-agente determinísticos com estágios, fan-out paralelo, passagem de contexto estruturada e gates automáticos (`redesign_ui_workflow`, `blackjack_improvements_workflow`, `lobby_economy_workflow` e `e2e_report_fix_loop_workflow` — removidos após consolidação). |
| **`loop-library`** | Feedback Loops Delimitados | Definição dos loops iterativos com `max_iterations=3`, critérios objetivos de parada (`APPROVED` / `NEEDS_REVISION`), reenvio estruturado de pendências e verificação independente ao fim de cada rodada. |
| **`subagent-orchestrator`** | Coordenação de Subagentes | Divisão de tarefas complexas em agentes especializados por camada (Back-end/FSM, Front-end/UX, Testes/Segurança, Verificação E2E) evitando saturação de contexto e sobreposição de edições. |
| **`review-swarm`** | Auditoria Paralela Multi-Perspectiva | Execução de **3 auditores simultâneos** (QA & Fluxo, Motor & Testes, Mesa UX & Design) para mapear gargalos de gameplay, concorrência e usabilidade antes da implementação das melhorias estruturais. |
| **`browser`** (Subagente Webview Playwright) | QA End-to-End em Navegador Real | Navegação real em `http://localhost:3000` (Desktop `1440×900`, Tablet e Mobile `375×812`), captura de console/rede/DOM, testes interativos de apostas, troca de tema, resgate 12h, criação de salas e validação visual pós-correção. |

---

## 3. Modelos e Papéis de Agentes Utilizados

Ao longo dos ciclos, diferentes modelos foram atribuídos conforme a especialidade técnica de cada estágio:

| Modelo / Subagente | Papéis Assumidos | Principais Responsabilidades |
| :--- | :--- | :--- |
| **Claude Opus 5.5 High** | Engenheiro Back-end, Concorrência & Correções Críticas/Altas (`P1`–`P7`) | Hardening de [`sockets/blackjackManager.js`](sockets/blackjackManager.js) (locks síncronos, `roundNonce`/`turnNonce`, rollback atômico de fichas, proteção contra `fk_carta_rodada`), [`services/economiaService.js`](services/economiaService.js), [`services/salaExpirationService.js`](services/salaExpirationService.js), [`controllers/salaController.js`](controllers/salaController.js), Swagger ([`routes/docsRoute.js`](routes/docsRoute.js)) e validação de JWT no `AuthContext`. |
| **Gemini 4 Neon Extra High** | Orquestrador de Workflows, Engenheiro Front-end & Correções Médias/Baixas (`P8`–`P12`) | Orquestração dos pipelines Python, implementação da interface de mesa (`BetControls`, `HandDisplay`, `EconomiaModal`, `/fichas`, `/lobby`, `/sobre`), polimento de toasts/transições de tema, fase `AGUARDANDO_REINICIO`, concordância gramatical e remoção de prefetch `_rsc`. |
| **Gemini 4 Carbon High** | Refatorador de UI/Design System & Auditor de UX | Migração para o tema **Royal Cobalt** (Claro/Escuro), tokens CSS em 3 camadas, auditoria visual da mesa em arco, adaptação responsiva e revisão de ergonomia das fichas acumulativas. |
| **Claude Sonnet 5.5 High** | Engenheiro de QA, Segurança & Suíte de Testes | Criação e expansão das suítes `node:test` em `tests/` (pentest REST/JWT/SQLi, concorrência financeira, máquina de estados, gameplay audit, economia e regressão `REG-01`..`REG-17`) e auditoria de fluxo funcional. |
| **Browser Subagent (Playwright Flash)** | `Live Browser E2E QA Tester` e `E2E Retest & Mobile QA` | Execução de fluxos completos em navegador real (53 passos na descoberta de bugs + 26 passos no reteste Desktop/Mobile `375×812`), inspecionando layout, console, rede, WebSockets e screenshots. |

---

## 4. Linha do Tempo de Todas as Iterações Multi-Agente

### Ciclo 1 — Fundação Fullstack & Pentest Inicial de Segurança
- **Commit de referência:** `5f5c919` (*Implementa plataforma FIPP21 Blackjack Multiplayer fullstack*)
- **Escopo executado:**
  - Estruturação completa Express 4 + Socket.IO v4 + MySQL 8 (`banco.sql` com 7 tabelas) + Next.js App Router.
  - Implementação de autenticação JWT (`authMiddleware.js` + `io.use`), hashing `crypto.scrypt` + `crypto.timingSafeEqual` (`utils/security.js`), *prepared statements* e débito SQL atômico (`WHERE par_saldo >= ?`).
  - Criação da base de testes de segurança em memória (`tests/mockPool.js` + 3 arquivos de pentest: REST/JWT/SQLi, concorrência financeira e máquina de estados/carta oculta).
- **Resultado do gate:** `21/21` testes passando.

---

### Ciclo 2 — Redesign Completo do Design System (Royal Cobalt Dark/Light)
- **Commit de referência:** `00f6994` (*Redesign completo da UI do FIPP21 Blackjack (Royal Cobalt + Dark/Light)*)
- **Orquestração:** `redesign_ui_workflow.py` (3 agentes especializados)
  - *Orquestrador (`Gemini 4 Neon High`)* → plano arquitetural de tokens e componentes.
  - *Refatorador de UI (`Gemini 4 Carbon High`)* → [`app/globals.css`](app/globals.css) em 3 camadas, [`ThemeContext.jsx`](app/context/ThemeContext.jsx), [`ThemeToggle.jsx`](app/components/ThemeToggle.jsx), [`AuthSplitShell.jsx`](app/components/AuthSplitShell.jsx), [`PlayingCard.jsx`](app/components/PlayingCard.jsx) vetorial e reorganização de `/`, `/login`, `/cadastro`, `/sobre`, `/lobby` e `/mesa/[id]`.
  - *Testador/Simulador (`Claude Sonnet 5.5 High`)* → validação de regressão, build e acessibilidade WCAG AA nos dois temas.
- **Skills aplicadas:** `ui-ux-pro-max`, `design-system`, `ui-styling`, `design`, `run-workflow`.
- **Resultado do gate:** Build Next.js limpo + `21/21` testes passando.

---

### Ciclo 3 — Auditoria Paralela em 3 Frentes & Endurecimento do Motor de Blackjack
- **Commit de referência:** `921c53f` (parte 1 — engine, expiração 12h e UX da mesa)
- **Fase 3A — Auditoria Paralela (`review-swarm` com 3 subagentes):**
  1. *Auditor Claude Sonnet High (QA & Fluxo)*: mapeou travamentos de turno, limpeza de salas inativas e fluxo entre rodadas.
  2. *Auditor Neon High (Engine & Tests)*: diagnosticou condições de corrida em `BlackjackManager`, proteção de carta oculta, compra de baralho e lacunas de testes.
  3. *Auditor Carbon High (Table UX & Design)*: auditou ergonomia das apostas, cálculo Soft/Hard em tempo real e responsividade da mesa.
- **Fase 3B — Pipeline de Implementação (`blackjack_improvements_workflow.py` — 5 agentes):**
  - *Orchestrator (`Gemini 4 Neon XHigh`)*, *Back-end (`Claude Opus 5.5 High`)*, *Front-end (`Gemini 4 Neon XHigh`)*, *Testes (`Claude Sonnet High`)* e *QA (`Gemini 4 Carbon High`)*.
  - Entregas:
    - [`services/salaExpirationService.js`](services/salaExpirationService.js) — expiração automática de salas inativas há `12h` (varredura no startup + intervalo de 5 min + sob demanda) respeitando FKs de `banco.sql`.
    - Locks síncronos, `roundNonce`/`turnNonce` e suporte multi-aba com *grace period* de `3s` em [`sockets/blackjackManager.js`](sockets/blackjackManager.js) e [`sockets/jogoSocket.js`](sockets/jogoSocket.js).
    - [`services/deckService.js`](services/deckService.js) — compra inicial em lote único (`jogadores * 2 + 2`) com timeout `1800ms` e fallback **Fisher-Yates**.
    - Mecânicas **Dobrar (`D` / Double Down)**, **`proxima_rodada`** (botão *"Nova rodada agora"*), **BetControls acumulativo**, **HandDisplay Soft/Hard** e módulo puro [`app/utils/blackjackMath.js`](app/utils/blackjackMath.js).
    - Criação de [`tests/blackjack_gameplay_audit.test.js`](tests/blackjack_gameplay_audit.test.js) (`+23` testes).
- **Resultado do gate:** `44/44` testes passando.

---

### Ciclo 4 — Lobby "Minhas Salas", Limite de Rodadas & Economia de Fichas / Moedas 21
- **Commit de referência:** `921c53f` (parte 2 — *Implementa melhorias no Blackjack, Minhas Salas, limite de rodadas e economia de fichas*)
- **Orquestração:** `lobby_economy_workflow.py` (5 agentes em loop de qualidade — **2 iterações** até aprovação)
  - **Iteração 1:** Implementação da aba **`Minhas salas`** com presença ao vivo (`GET /api/salas/minhas`), metadados de limite de rodadas (`1..50` ou ilimitada) em [`services/salaMetaService.js`](services/salaMetaService.js), sistema de **Moedas 21**, pacotes Bronze/Prata/Ouro e resgate gratuito **`+400` fichas / 12h** com timer vivo (`HH:MM:SS`) em [`services/economiaService.js`](services/economiaService.js), [`EconomiaContext.jsx`](app/context/EconomiaContext.jsx), [`EconomiaModal.jsx`](app/components/EconomiaModal.jsx) e [`app/(private)/fichas/page.jsx`](app/(private)/fichas/page.jsx).
  - **Iteração 2 (Revisão QA → Aprovado com notas `9.4–9.6/10`):** Refino de sincronização do saldo entre `/fichas` e mesas ativas (`sincronizarSaldoUsuarioEmSalas`), deduplicação de Moeda 21 por rodada e adição de `20` testes em [`tests/salas_iteracao1.test.js`](tests/salas_iteracao1.test.js), [`tests/economia_iteracao1.test.js`](tests/economia_iteracao1.test.js), [`tests/socket_rodadas_moeda21.test.js`](tests/socket_rodadas_moeda21.test.js) e [`tests/lobby_economy_features.test.js`](tests/lobby_economy_features.test.js).
- **Resultado do gate:** `64/64` testes passando + build Next.js limpo.

---

### Ciclo 5 — Limite de Jogadores (`1..12`), Upgrade Next.js `16.5.1`, Docs & Auditoria E2E Ao Vivo
- **Commits de referência:**
  - `362a1eb` — *Permite limitar jogadores por sala (1 a 12) na criacao* (`+4` testes em [`tests/sala_limite_jogadores.test.js`](tests/sala_limite_jogadores.test.js) → `68/68`).
  - `3613734` — Atualização do Next.js para `16.5.1`.
  - `b8e8b44` — Atualização completa da aba **Como jogar (`/sobre`)** e do **`README.md`** refletindo regras de fichas, Moedas 21, Dobrar, limites de jogadores e rodadas.
  - `ff50110` — *Corrige 12 problemas encontrados nos testes E2E + 2 ajustes extras*.
- **Auditoria E2E Ao Vivo (Descoberta + Reteste):**
  - Execução de **34 verificações automatizadas** REST + Socket.IO contra a aplicação ao vivo + **53 passos interativos** pelo subagente `Live Browser E2E QA Tester` em navegador real.
  - Identificação de **12 defeitos reais** (`2` Críticos, `5` Altos, `3` Médios, `2` Baixos) + **2 ajustes extras** (remoção síncrona da sala antes de emitir `sala_encerrada` e layout do cabeçalho em largura tablet `641–960px`).
  - Correção inicial de todos os 14 pontos, criação de [`tests/e2e_fixes_regression.test.js`](tests/e2e_fixes_regression.test.js) (`REG-01`..`REG-05` → `73/73` testes) e validação visual completa pelo subagente `E2E Retest & Mobile QA` em Desktop (`1440×900`) e Mobile (`375×812`, `0px` overflow horizontal).

---

### Ciclo 6 — Loop Multi-Agente de Hardening E2E (`Claude Opus 5.5 High` + `Gemini 4 Neon Extra High`)
- **Commit de referência:** `a8105ce` (*Endurece correcoes dos 12 problemas E2E (P1-P12) e expande suite de regressao*)
- **Orquestração:** `e2e_report_fix_loop_workflow.py` (pipeline estagiado em loop com até 3 iterações — **aprovado na Iteração 1/3**)
  - **Estágio 1 — `Claude Opus 5.5 High` (Críticos & Altos `P1`–`P7`):**
    - Garantiu rollback automático de fichas em [`sockets/blackjackManager.js`](sockets/blackjackManager.js) caso `registrarAposta` perca a corrida durante `await debitarSaldo`.
    - Blindou `distribuirCartasIniciais` contra saída rápida de todos os jogadores (`fk_carta_rodada`).
    - Fixou `totalJogadores = participantes.length` em [`controllers/salaController.js`](controllers/salaController.js) + confirmação `ack` em `sair_sala`.
    - Sincronizou 100% da especificação OpenAPI `2.0.0` em [`routes/docsRoute.js`](routes/docsRoute.js).
    - Sincronizou carteira BRL em tempo real (`AppHeader` + `mesa/[id]`) e adicionou validação automática de JWT restaurado em [`AuthContext.jsx`](app/context/AuthContext.jsx) com handler global de expiração (`401/403`).
    - Compactou controles de aposta em linha única desktop garantindo `"Confirmar aposta"` sempre acima da dobra.
  - **Estágio 2 — `Gemini 4 Neon Extra High` (Médios & Baixos `P8`–`P12`):**
    - Reposicionou `.table-toast` abaixo da sub-barra em todos os breakpoints (`120px` / `148px` / `152px`).
    - Garantiu emissão e UI dedicada para fase `AGUARDANDO_REINICIO`.
    - Introduziu classe `html.theme-switching` em [`ThemeContext.jsx`](app/context/ThemeContext.jsx) eliminando o flash branco-sobre-branco na troca de tema.
    - Corrigiu concordância singular/plural (`"Falta 1 moeda"` / `"Faltam X moedas"`), ajustou altura do `EconomiaModal`, atualizou copy da Home (`/`) e adicionou `prefetch={false}` nos links de sala em `/lobby`.
  - **Estágio 3 — `Verificador E2E & Gate do Loop`:**
    - Expandiu [`tests/e2e_fixes_regression.test.js`](tests/e2e_fixes_regression.test.js) para **17 testes de regressão** (`REG-01`..`REG-17`).
    - Validou **85/85** testes em memória, build Next.js `16.5.1`, **35/35** testes E2E ao vivo (REST + Socket.IO) e limpeza integral de dados temporários.

---

### Ciclo 7 — Organização Final para Apresentação à Banca
- **Escopo executado:**
  - Remoção definitiva de todos os scripts de workflows e arquivos auxiliares de automação, mantendo este [`agents.md`](agents.md) como registro único.
  - Reorganização documental sob `docs/`: [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md) e [`docs/RELATORIO_QA_E2E.md`](docs/RELATORIO_QA_E2E.md).
  - Separação clara da documentação de banca em [`relatorio_tecnico.md`](relatorio_tecnico.md) (arquitetura, banco, concorrência, contratos REST/WS, segurança e defesa técnica) e [`apresentação.md`](apresentação.md) (apresentação dinâmica orientada a regras de negócio, gráficos visuais e comunicação em tempo real).
  - Polimento de [`package.json`](package.json) (script `npm test`), [`.env.example`](.env.example) e [`docker-compose.yml`](docker-compose.yml) (auto-importação de `banco.sql` + healthcheck MySQL 8 + usuário dedicado `fipp21`) para primeira execução sem atrito.
- **Resultado do gate final:** `85/85` testes (`npm test`) + build de produção `next build` sem erros.

---

## 5. Evolução Quantitativa da Cobertura de Testes

| Marco / Ciclo | Arquivos de Teste | Total de Testes (`node:test`) | Live E2E (REST + WS) | Status |
| :--- | :---: | :---: | :---: | :---: |
| **Ciclo 1** — Fundação + Pentest | 3 | `21` | — | PASS |
| **Ciclo 2** — Redesign Royal Cobalt | 3 | `21` | — | PASS |
| **Ciclo 3** — Engine Hardening + Gameplay | 4 | `44` | — | PASS |
| **Ciclo 4** — Minhas Salas + Economia | 8 | `64` | — | PASS |
| **Ciclo 5A** — Limite de Jogadores (`1..12`) | 9 | `68` | — | PASS |
| **Ciclo 5B** — Correções E2E Iniciais | 10 | `73` | `34 / 34` + Browser Desktop/Mobile | PASS |
| **Ciclo 6** — Loop Opus 5.5 + Neon Extra High | 10 | **`85`** (`REG-01`..`REG-17`) | **`35 / 35`** | **PASS** |
| **Ciclo 7** — Entrega Final para Banca | 10 | **`85`** (`17` suítes) | **`35 / 35`** + Build Prod | **PASS** |

---

## 6. Arquivos-Chave Produzidos e Validados

- **Documentação & Defesa:** [`README.md`](README.md), [`apresentação.md`](apresentação.md), [`relatorio_tecnico.md`](relatorio_tecnico.md), [`agents.md`](agents.md), [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md), [`docs/RELATORIO_QA_E2E.md`](docs/RELATORIO_QA_E2E.md).
- **Infraestrutura & Configuração:** [`package.json`](package.json), [`.env.example`](.env.example), [`docker-compose.yml`](docker-compose.yml), [`banco.sql`](banco.sql) *(preservado intacto)*.
- **Back-end & Tempo Real:** [`server.js`](server.js), [`sockets/blackjackManager.js`](sockets/blackjackManager.js), [`sockets/jogoSocket.js`](sockets/jogoSocket.js), [`services/deckService.js`](services/deckService.js), [`services/economiaService.js`](services/economiaService.js), [`services/salaMetaService.js`](services/salaMetaService.js), [`services/salaExpirationService.js`](services/salaExpirationService.js), [`routes/docsRoute.js`](routes/docsRoute.js).
- **Front-end & Design System:** [`app/globals.css`](app/globals.css), [`app/utils/blackjackMath.js`](app/utils/blackjackMath.js), [`app/context/AuthContext.jsx`](app/context/AuthContext.jsx), [`app/context/ThemeContext.jsx`](app/context/ThemeContext.jsx), [`app/context/EconomiaContext.jsx`](app/context/EconomiaContext.jsx), [`app/(private)/lobby/page.jsx`](app/(private)/lobby/page.jsx), [`app/(private)/mesa/[id]/page.jsx`](app/(private)/mesa/[id]/page.jsx), [`app/(private)/fichas/page.jsx`](app/(private)/fichas/page.jsx), [`app/(public)/sobre/page.jsx`](app/(public)/sobre/page.jsx).
- **Suíte de Testes (`85` testes):** `tests/*.test.js` + [`tests/mockPool.js`](tests/mockPool.js).
