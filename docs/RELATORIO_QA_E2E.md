# Relatório de Qualidade e Testes End-to-End (E2E) — FIPP21 Blackjack Multiplayer

> **Status Final:** **APROVADO** — Todos os **12 problemas identificados na auditoria E2E ao vivo** + **2 ajustes extras** foram corrigidos, endurecidos por loop multi-agente (`Claude Opus 5.5 High` + `Gemini 4 Neon Extra High`), cobertos por **17 testes permanentes de regressão (`REG-01`..`REG-17`)** e revalidados em navegador real (Desktop, Tablet e Mobile).

> **Links relacionados:** [`README.md`](../README.md) · [`apresentação.md`](../apresentação.md) · [`relatorio_tecnico.md`](../relatorio_tecnico.md) · [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](GUIA_PRIMEIRA_EXECUCAO.md) · [`agents.md`](../agents.md)

---

## 1. Resumo Executivo das Camadas Validadas

| Camada de Validação | Resultado Inicial | Resultado Final | Evidência / Escopo Validado |
| :--- | :---: | :---: | :--- |
| **Testes Automatizados (`npm test`)** | `68 / 68` | **`85 / 85 PASS`** (`10` arquivos / `17` suítes) | Suíte [`tests/e2e_fixes_regression.test.js`](../tests/e2e_fixes_regression.test.js) expandida para **`REG-01`..`REG-17`** em memória (`NODE_ENV=test`, ~1,4s). |
| **Suíte E2E Ao Vivo (API REST + Socket.IO)** | `33 / 34` | **`35 / 35 PASS`** | Fluxos completos contra Express + Socket.IO + MySQL 8: Auth, Swagger `2.0.0`, `sair_sala` com `ack`, limite de jogadores (`409`), limite de rodadas (`404` após encerramento), `Dobrar`, `Moedas 21`, resgate `+400`/12h e zero erros `fk_carta_rodada`. |
| **Build de Produção (`npm run build`)** | PASS | **`PASS` (`0` erros)** | Next.js `16.5.1` (Turbopack) + React `19.3.0` compilando todas as rotas públicas e privadas sem warnings bloqueantes. |
| **Browser Real Desktop (`1440×900` / `1366×768`)** | 12 defeitos | **`100% Verificado`** | `"Confirmar aposta"` em linha única acima da dobra (`y+h = 883 <= 900`), carteira sincronizada em tempo real (`R$ 950,00`), zero flash na troca de tema, `"Falta 1 moeda"`, `EconomiaModal` sem corte, `0 / 4 jogadores` consistente e zero `_rsc` abortados. |
| **Browser Real Tablet (`641–960px`) & Mobile (`375×812`)** | Pendente | **`100% Verificado`** | **`0px` de overflow horizontal** em `/`, `/sobre`, `/lobby` (Claro/Escuro + modal), `/fichas` e `/mesa/[id]` (Claro/Escuro); cabeçalho sem sobreposição em largura intermediária. |

---

## 2. Distribuição de Defeitos Encontrados e Resolvidos

| Severidade | Quantidade | Status | Regressão Automatizada |
| :--- | :---: | :---: | :--- |
| **Crítico** (Perda de fichas / Integridade SQL) | `2` | **100% Resolvido** | `REG-01`, `REG-02`, `REG-06`, `REG-07` |
| **Alto** (UX crítica, sincronização, Swagger, sessão) | `5` | **100% Resolvido** | `REG-03`, `REG-04`, `REG-05`, `REG-08`, `REG-09`, `REG-10`, `REG-11` |
| **Médio** (Posicionamento de toast, FSM UI, tema) | `3` | **100% Resolvido** | `REG-12`, `REG-13`, `REG-14` |
| **Baixo** (Gramática, copy, prefetch de rede) | `2` | **100% Resolvido** | `REG-15`, `REG-16`, `REG-17` |
| **Extras de Reteste** (Encerramento imediato + Tablet) | `2` | **100% Resolvido** | Validados no E2E ao vivo (`35/35`) e Browser QA |
| **Total** | **`14`** | **`14 / 14 Resolvidos`** | **`17` testes dedicados (`REG-01`..`REG-17`)** |

---

## 3. Detalhamento Técnico dos 12 Defeitos E2E + 2 Extras

### Críticos

#### P1 — Perda real de fichas ao confirmar aposta nos milissegundos finais do timer de 15s (Race Condition)
- **Local:** [`sockets/blackjackManager.js`](../sockets/blackjackManager.js) (`registrarAposta` e `finalizarFaseApostas`).
- **Sintoma original:** Ao confirmar uma aposta exatamente na expiração do timer de `15s`, o débito chegava a reduzir o saldo no banco (`R$ 1.000,00 → R$ 950,00`), mas `finalizarFaseApostas` já havia iniciado o fechamento com `jogadoresComAposta = []` e sobrescrevia a fase para `AGUARDANDO_REINICIO`, perdendo a aposta sem estorno.
- **Correção aplicada:**
  1. Transição síncrona de `estado.fase = 'AGUARDANDO_REINICIO'` e `estado.rodId = null` **antes** do `await rodRepo.finalizar()` quando não há apostas.
  2. Checagem de `estado.finalizandoApostas` e `roundNonce` na entrada e novamente **após** o `await partRepo.debitarSaldo()`, com estorno automático (`partRepo.creditarSaldo`) caso a janela tenha encerrado durante o I/O.
- **Testes de regressão:** `REG-01` e `REG-06`.

#### P2 — Race condition em `sair_sala` disparando distribuição de cartas em mesa vazia (`fk_carta_rodada`)
- **Local:** [`sockets/blackjackManager.js`](../sockets/blackjackManager.js) (`jogadorSaiu` e `distribuirCartasIniciais`).
- **Sintoma original:** Em saídas rápidas em sequência de dois jogadores após uma aposta, `distribuirCartasIniciais` continuava gravando cartas em `tb_carta` após todos já terem saído, gerando erro de integridade `fk_carta_rodada`.
- **Correção aplicada:** Revalidação de `estado.jogadores.length > 0`, da existência da sala no mapa e do `roundNonce` antes e depois do `await DeckService.comprarCartas()` e antes de cada persistência em `tb_carta`, abortando e finalizando a rodada com segurança se a sala ficar vazia.
- **Testes de regressão:** `REG-02` e `REG-07`.

---

### Altos

#### P3 — Botão `"Confirmar aposta"` cortado abaixo da dobra em desktop (`1440×900` / notebooks)
- **Local:** [`app/globals.css`](../app/globals.css) (`.bj-table-felt` e `.bet-controls-row`) e [`app/components/BetControls.jsx`](../app/components/BetControls.jsx).
- **Correção aplicada:** Ajuste da altura do feltro (`clamp(290px, calc(100dvh - 300px), 460px)`) e compactação dos controles de aposta em **linha única desktop** (`>= 1180px`), mantendo 100% da mesa e do CTA `"Confirmar aposta"` acima da dobra (`y+h = 883px <= 900px`).
- **Teste de regressão:** `REG-10`.

#### P4 — Contagem contraditória (`1 / 4 jogadores` + `"Ninguém jogando no momento"`) em `"Minhas salas"`
- **Local:** [`controllers/salaController.js`](../controllers/salaController.js), [`sockets/jogoSocket.js`](../sockets/jogoSocket.js) e [`app/(private)/mesa/[id]/page.jsx`](../app/(private)/mesa/[id]/page.jsx).
- **Correção aplicada:** Definida fonte única de verdade `const totalJogadores = participantes.length` em `SalaController.enriquecerSalas` e adicionado callback de confirmação **`ack`** em `sair_sala`, aguardado antes de navegar de volta ao `/lobby`.
- **Testes de regressão:** `REG-03` e `REG-08`.

#### P5 — Documentação Swagger (`/api/docs`) desatualizada em relação à API
- **Local:** [`routes/docsRoute.js`](../routes/docsRoute.js).
- **Correção aplicada:** Especificação OpenAPI promovida para `2.0.0`, documentando integralmente `GET /api/salas/minhas`, `GET /api/economia`, `POST /api/economia/resgatar`, `POST /api/economia/comprar`, os campos `maxRodadas` (`1..50`) e `maxJogadores` (`1..12`) em `POST /api/salas` e a resposta `409 Conflict` em `POST /api/salas/{id}/entrar`.
- **Teste de regressão:** `REG-04` (e `API-SWAGGER-SYNC` verde no E2E ao vivo).

#### P6 — Carteira do cabeçalho dessincronizada durante a rodada e saldo duplicado fora do padrão BRL
- **Local:** [`app/(private)/mesa/[id]/page.jsx`](../app/(private)/mesa/[id]/page.jsx) e [`app/components/AppHeader.jsx`](../app/components/AppHeader.jsx).
- **Correção aplicada:** Sincronização imediata de `fichas` no `EconomiaContext` tanto em `aposta_registrada` quanto em `sincronizar_mesa`, eliminação de duplicidade e formatação padronizada com `formatarMoedaBRL()` (`R$ 950,00`).
- **Teste de regressão:** `REG-09`.

#### P7 — `AuthContext` não validava JWT expirado/inválido ao restaurar sessão do `localStorage`
- **Local:** [`app/context/AuthContext.jsx`](../app/context/AuthContext.jsx), [`app/context/EconomiaContext.jsx`](../app/context/EconomiaContext.jsx) e [`app/context/SocketContext.jsx`](../app/context/SocketContext.jsx).
- **Correção aplicada:** Validação automática contra `GET /api/auth/me` ao hidratar a sessão + callback global `invalidarSessao()` acionado diante de respostas `401/403` ou rejeição de autenticação no Socket.IO, limpando o `localStorage` e evitando cabeçalho semi-autenticado (`— | — M21`).
- **Testes de regressão:** `REG-05` e `REG-11`.

---

### Médios

#### P8 — Toast flutuante da mesa sobrepunha a sub-barra de status
- **Local:** [`app/globals.css`](../app/globals.css) (`.table-toast`).
- **Correção aplicada:** Reposicionamento para `top: 120px` (desktop), `148px` (tablet) e `152px` (mobile), sempre abaixo da sub-barra informativa da mesa.
- **Teste de regressão:** `REG-12`.

#### P9 — Fase `AGUARDANDO_REINICIO` não era emitida ao cliente após timeout sem apostas
- **Local:** [`sockets/blackjackManager.js`](../sockets/blackjackManager.js) e [`app/(private)/mesa/[id]/page.jsx`](../app/(private)/mesa/[id]/page.jsx).
- **Correção aplicada:** Emissão explícita de `estado_jogo` com `{ fase: 'AGUARDANDO_REINICIO', rodId: null }` e bloqueio visual limpo dos controles de aposta durante os `3s` que antecedem o reinício.
- **Teste de regressão:** `REG-13`.

#### P10 — Flash branco-sobre-branco nos botões do cabeçalho durante alternância Claro → Escuro
- **Local:** [`app/context/ThemeContext.jsx`](../app/context/ThemeContext.jsx) e [`app/globals.css`](../app/globals.css).
- **Correção aplicada:** Inclusão da classe transitória `html.theme-switching` durante a mutação de `data-theme` (e transição coerente de `color` + `background-color`), garantindo alternância instantânea e limpa nos botões de carteira e tema.
- **Teste de regressão:** `REG-14`.

---

### Baixos

#### P11 — Concordância `"Faltam 1 moeda"` e rolagem justa no `EconomiaModal`
- **Local:** [`app/components/EconomiaModal.jsx`](../app/components/EconomiaModal.jsx), [`app/(private)/fichas/page.jsx`](../app/(private)/fichas/page.jsx) e [`app/globals.css`](../app/globals.css).
- **Correção aplicada:** Pluralização dinâmica (`"Falta 1 moeda"` vs. `"Faltam N moedas"`) e ajuste de espaçamento vertical de `.modal-card-economy` para caber integralmente em `1440×900` sem barra de rolagem interna.
- **Testes de regressão:** `REG-15` e `REG-16`.

#### P12 — Copy desatualizada na Home (`/`) e ruído de `net::ERR_ABORTED` de prefetch RSC no Lobby
- **Local:** [`app/page.jsx`](../app/page.jsx) e [`app/(private)/lobby/page.jsx`](../app/(private)/lobby/page.jsx).
- **Correção aplicada:** Atualização do texto da Home para incluir **Dobrar (`Double Down`)**, **Moedas 21** e **resgate `+400` fichas / 12h**, além de `prefetch={false}` nos links `<Link href="/mesa/...">` do Lobby para zerar requisições RSC abortadas.
- **Teste de regressão:** `REG-17`.

---

### Ajustes Extras Descobertos no Reteste

1. **Remoção síncrona da sala antes de emitir `sala_encerrada`:** ao atingir o limite de rodadas (`motivo: 'limite_rodadas'`), o servidor remove primeiro os metadados e o registro no MySQL antes de emitir o evento de encerramento, garantindo que o cliente encontre `HTTP 404` imediato caso consulte a sala encerrada.
2. **Quebra do cabeçalho em largura tablet (`641–960px`):** ajuste dos breakpoints de `.app-header` para evitar colisão entre navegação, pílula da carteira e botão de tema em janelas intermediárias.

---

## 4. Como Reproduzir a Validação

```bash
# 1. Executar os 85 testes automatizados (incluindo REG-01..REG-17) — 100% em memória
npm test

# 2. Validar o build de produção do front-end Next.js 16.5.1
npm run build
```

Todos os dados de teste gerados durante a bateria ao vivo (contas temporárias, salas de teste e entradas locais em `data/*.json`) foram removidos ao término da auditoria, deixando o ambiente pronto para apresentação.
