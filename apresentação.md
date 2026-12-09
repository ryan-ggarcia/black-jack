# Apresentação — FIPP21 Blackjack Multiplayer

> **Foco desta apresentação:** Visão dinâmica do produto, **regras de negócio**, **fluxos visuais com gráficos**, funcionamento das partidas, economia de fichas e explicação da **comunicação em tempo real orientada a eventos** *(WebSocket / lógica de Webhook)*.  
> **Detalhes técnicos de arquitetura, código, segurança e testes:** consulte o [`relatorio_tecnico.md`](relatorio_tecnico.md).  
> **Guia passo a passo para rodar o projeto:** consulte [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md).

---

## Sumário Rápido

1. [O que é o FIPP21 e como o jogador usa o sistema](#1-o-que-é-o-fipp21-e-como-o-jogador-usa-o-sistema)
2. [Regras de Negócio das Salas e Presença ao Vivo](#2-regras-de-negócio-das-salas-e-presença-ao-vivo)
3. [Como Funciona uma Rodada de Blackjack (Fluxo Completo)](#3-como-funciona-uma-rodada-de-blackjack-fluxo-completo)
4. [Regras de Pontuação, Decisões e Gráfico de Pagamentos](#4-regras-de-pontuação-decisões-e-gráfico-de-pagamentos)
5. [Economia de Fichas, Moedas 21 e Resgate de 12 Horas](#5-economia-de-fichas-moedas-21-e-resgate-de-12-horas)
6. [Comunicação em Tempo Real: Eventos, Webhook vs. WebSocket](#6-comunicação-em-tempo-real-eventos-webhook-vs-websocket)
7. [Roteiro Dinâmico para Apresentar ao Vivo](#7-roteiro-dinâmico-para-apresentar-ao-vivo)

---

## 1. O que é o FIPP21 e como o jogador usa o sistema

O **FIPP21** é uma plataforma online de **Blackjack (21) multiplayer em tempo real**, pensada para que vários jogadores possam criar mesas personalizadas, convidar amigos pelo número da sala, apostar fichas, jogar juntos contra o **Dealer (crupiê)** e evoluir sua carteira de fichas sem nunca ficarem travados sem saldo.

### Jornada do Jogador do Início ao Fim

```mermaid
flowchart LR
    A["1. Acesso Público — Home, Como Jogar e Temas"] --> B["2. Conta — Cadastro/Login com 1.000 fichas"]
    B --> C["3. Lobby — Todas, Com jogadores, Minhas salas e ID"]
    C --> D["4. Nova Mesa — 1 a 12 jogadores · 1 a 50 rodadas"]
    D --> E["5. Mesa ao Vivo — Apostas, Cartas, Hit, Stand e Dobrar"]
    E --> F["6. Carteira — Moedas 21, Pacotes e Resgate +400 / 12h"]
    F -. "Saldo atualiza na hora na mesa" .-> E
```

### Divisão da Experiência em 2 Áreas

| Área | Telas Disponíveis | Objetivo para o Usuário |
| :--- | :--- | :--- |
| **Área Aberta (Pública)** | **Início (`/`)**, **Como Jogar (`/sobre`)**, **Cadastro (`/cadastro`)** e **Login (`/login`)** | Entender todas as regras do 21 e da economia antes mesmo de criar conta, com opção de tema Claro ou Escuro. |
| **Área Logada (Privada)** | **Lobby (`/lobby`)**, **Mesa (`/mesa/[id]`)** e **Loja de Fichas (`/fichas`)** | Gerenciar mesas, jogar partidas multiplayer em tempo real e acompanhar saldo, Moedas 21 e histórico. |

---

## 2. Regras de Negócio das Salas e Presença ao Vivo

Ao criar uma sala no Lobby, o criador define as regras que vão governar aquela mesa:

- **Nome da mesa:** identificação amigável exibida no Lobby.
- **Limite de jogadores (`1` a `12`):** impede superlotação. Quando a sala atinge o limite, novos jogadores são bloqueados (`Sala lotada`), mas quem já faz parte da mesa consegue reconectar normalmente se fechar a aba sem querer.
- **Limite de rodadas (`1` a `50` ou `Ilimitada`):** permite criar tanto partidas rápidas (ex.: "melhor de 5 rodadas") quanto mesas contínuas. Quando a última rodada termina, a mesa exibe o resultado final e se encerra automaticamente.
- **Expiração por inatividade (`12 horas`):** se uma sala ficar 12 horas sem nenhuma jogada real, ela é encerrada automaticamente para manter o Lobby sempre limpo e sem mesas abandonadas.

### Fluxo de Entrada, Lotação e Ciclo de Vida da Sala

```mermaid
flowchart TD
    INICIO(["Jogador tenta entrar na sala"]) --> EXISTE{"A sala existe e está ativa?"}
    EXISTE -- "Não (encerrada ou expirou 12h)" --> BLOCK1["Aviso de sala encerrada e retorno ao Lobby"]
    EXISTE -- "Sim" --> JA_DENTRO{"Jogador já estava ativo nesta mesa?"}
    JA_DENTRO -- "Sim (reconexão)" --> ENTRA["Acessa a mesa imediatamente"]
    JA_DENTRO -- "Não (novo jogador)" --> LOTADA{"Total de ativos atingiu o limite (1..12)?"}
    LOTADA -- "Sim" --> BLOCK2["Entrada bloqueada: Sala lotada"]
    LOTADA -- "Não" --> EM_CURSO{"Há uma rodada já em andamento?"}
    EM_CURSO -- "Sim" --> ESPECTADOR["Assiste a mão atual e joga na próxima rodada"]
    EM_CURSO -- "Não" --> ENTRA
```

### Controle de Presença na Aba **"Minhas Salas"**

No Lobby, a aba **`Minhas salas`** mostra todas as salas que o usuário criou ou participou, exibindo em tempo real o que cada participante está fazendo:

| Status Exibido | Significado na Regra de Negócio |
| :--- | :--- |
| **`Jogando agora`** | O participante está conectado na mesa com rodada ativa em curso. |
| **`Aguardando`** | O participante está conectado na mesa esperando apostas ou a próxima mão. |
| **`Ausente`** | O participante ainda pertence à sala, mas fechou a aba ou perdeu conexão temporariamente. |
| **`Saiu`** | O participante saiu explicitamente da sala e não ocupa mais vaga no limite de jogadores. |

---

## 3. Como Funciona uma Rodada de Blackjack (Fluxo Completo)

No Blackjack, **cada jogador compete individualmente contra o Dealer** — nunca contra os outros jogadores da mesa. Todos podem ganhar (ou perder) na mesma rodada!

### Ciclo de Estados de Cada Rodada

```mermaid
stateDiagram-v2
    [*] --> AguardandoJogadores: Mesa criada ou vazia
    AguardandoJogadores --> FaseApostas: Jogador com saldo >= R$ 10 entra
    FaseApostas --> ReinicioLimpo: 15s sem nenhuma aposta
    ReinicioLimpo --> FaseApostas: Nova tentativa após 3s
    FaseApostas --> Distribuicao: Todos apostaram OU 15s encerrados
    Distribuicao --> TurnosJogadores: 2 cartas por jogador + 1 aberta e 1 oculta p/ Dealer
    TurnosJogadores --> VezDoDealer: Todos pararam, estouraram ou fizeram 21
    VezDoDealer --> ResultadoFinal: Dealer revela carta oculta e completa jogada
    ResultadoFinal --> FaseApostas: 5s automáticos OU botão "Nova rodada agora"
    ResultadoFinal --> SalaEncerrada: Atingiu o limite de rodadas configurado
    SalaEncerrada --> [*]
```

### Passo a Passo do que Acontece na Tela

1. **Fase de Apostas (`15 segundos`):**
   - Cada jogador precisa de pelo menos **`R$ 10,00`** de saldo para participar.
   - As apostas são montadas de forma **acumulativa** clicando nas fichas (`10`, `25`, `50`, `100`, `500`) ou digitando o valor exato, com botões rápidos de **`Desfazer`**, **`Limpar`**, **`Repetir`**, **`2×`** e **`Máx`**.
   - **Regra de agilidade:** se todos os jogadores elegíveis da mesa confirmarem antes do tempo acabar, a rodada avança **imediatamente** (sem precisar esperar os 15 segundos).
   - **Regra de proteção:** se ninguém confirmar aposta no prazo, ninguém perde fichas — a mesa entra em pausa limpa de 3 segundos e inicia uma nova janela de apostas.
2. **Distribuição Inicial:**
   - Cada apostador recebe **2 cartas abertas**.
   - O Dealer recebe **1 carta aberta** e **1 carta virada para baixo** (oculta até a vez dele, impedindo qualquer vantagem indevida).
   - Se algum jogador já sair com **Ás + carta de valor 10** (`21` nas 2 primeiras cartas), o sistema reconhece automaticamente **Blackjack Natural (`BJ 21`)**.
3. **Turno Individual dos Jogadores (`20 segundos` por jogador):**
   - Na sua vez, o jogador escolhe entre:
     - **Pedir carta (`Hit` / tecla `H`):** compra +1 carta. Passou de 21 → **estoura imediatamente**; cravou 21 → **para automaticamente**.
     - **Parar (`Stand` / tecla `S`):** mantém a pontuação atual e passa a vez.
     - **Dobrar (`Double Down` / tecla `D`):** disponível apenas nas **2 cartas iniciais** e com saldo suficiente; dobra a aposta, compra **exatamente 1 carta final** e encerra o turno.
   - **Proteção contra mesa travada:** se o tempo de `20s` acabar, o sistema para automaticamente pela pessoa; se ela cair da internet ou der F5, a mesa espera `3 segundos` antes de passar a vez; se tiver duas abas abertas na mesma mesa, fechar uma delas **não interrompe** o turno.
4. **Vez do Dealer (Regras Rígidas da Casa):**
   - O Dealer vira sua carta oculta.
   - **Regra inteligente:** se **todos os jogadores já estouraram**, o Dealer **não compra cartas extras** — encerra direto.
   - Caso contrário, ele é obrigado a **comprar cartas enquanto tiver `16` ou menos** e **parar obrigatoriamente ao atingir `17` ou mais**.
5. **Resultado e Próxima Rodada:**
   - O painel mostra o resultado individual de cada jogador (`Blackjack!`, `Vitória`, `Empate` ou `Derrota`), credita os prêmios e concede **Moeda 21** para quem cravou `21`.
   - Uma nova rodada começa automaticamente em `5 segundos`, ou na hora se o jogador clicar em **"Nova rodada agora"**.

---

## 4. Regras de Pontuação, Decisões e Gráfico de Pagamentos

### Valor das Cartas e a Regra Inteligente do Ás

| Carta | Pontuação | Comportamento na Mesa |
| :--- | :---: | :--- |
| **`2` a `10`** | Valor da carta | Soma direta. |
| **`J`, `Q`, `K`** | **`10` pontos** | Todas as figuras valem `10`. |
| **`Ás (A)`** | **`11` ou `1`** | Vale **`11`** sempre que não estourar `21` (a mesa exibe mão *Soft*, ex.: **`7 / 17`**). Se uma nova carta fizesse passar de `21`, o Ás cai automaticamente para **`1`**. |

### Árvore de Decisão da Apuração (Quem Ganha?)

```mermaid
flowchart TD
    S(["Fim dos turnos + Dealer finalizado"]) --> P_BUST{"Jogador passou de 21 (Estourou)?"}
    P_BUST -- "Sim" --> L1["DERROTA — Perde a aposta (mesmo se o Dealer estourar)"]
    P_BUST -- "Não" --> P_BJ{"Jogador tem Blackjack Natural?"}
    P_BJ -- "Sim" --> D_BJ1{"Dealer também tem Blackjack Natural?"}
    D_BJ1 -- "Sim" --> PUSH1["EMPATE (Push) — Devolve 1x a aposta"]
    D_BJ1 -- "Não" --> WIN_BJ["BLACKJACK NATURAL — Paga 3:2 (2,5x) + 1 Moeda 21"]
    P_BJ -- "Não" --> D_BJ2{"Dealer tem Blackjack Natural?"}
    D_BJ2 -- "Sim" --> L2["DERROTA — BJ Natural do Dealer vence 21 de 3+ cartas"]
    D_BJ2 -- "Não" --> CMP{"Dealer estourou OU Jogador > Dealer?"}
    CMP -- "Sim" --> WIN["VITÓRIA COMUM — Paga 1:1 (2x) (+1 Moeda 21 se fez 21)"]
    CMP -- "Não" --> EQ{"Pontuação igual à do Dealer?"}
    EQ -- "Sim" --> PUSH2["EMPATE (Push) — Devolve 1x a aposta"]
    EQ -- "Não" --> L3["DERROTA — Perde a aposta"]
```

### Gráfico Comparativo de Retorno (Exemplo: Aposta de `R$ 100,00`)

```mermaid
xychart-beta
    title "Quanto volta para o jogador em uma aposta de 100 fichas"
    x-axis ["Derrota / Estouro", "Empate (Push)", "Vitória 1:1", "Blackjack Natural 3:2"]
    y-axis "Fichas recebidas de volta" 0 --> 280
    bar [0, 100, 200, 250]
```

| Desfecho | Multiplicador | Exemplo (aposta `R$ 100,00`) | Saldo Líquido da Mão |
| :--- | :---: | :---: | :---: |
| **Blackjack Natural (3:2)** | `2,5×` | Recebe **`R$ 250,00`** | **`+R$ 150,00`** *(+1 Moeda 21)* |
| **Vitória comum (1:1)** | `2,0×` | Recebe **`R$ 200,00`** | **`+R$ 100,00`** *(+1 Moeda 21 se fez 21)* |
| **Empate (*Push*)** | `1,0×` | Recebe **`R$ 100,00`** | **`R$ 0,00`** *(devolvido)* |
| **Derrota ou Estouro** | `0×` | Recebe **`R$ 0,00`** | **`-R$ 100,00`** |

---

## 5. Economia de Fichas, Moedas 21 e Resgate de 12 Horas

Para tornar o jogo recompensador e impedir que um jogador com azar fique bloqueado sem fichas, o FIPP21 possui um **ciclo econômico completo** integrado em tempo real às mesas (acessível no topo da tela ou na página **`/fichas`**):

```mermaid
flowchart LR
    INIT["Conta Nova — 1.000 fichas iniciais"] --> JOGO["Joga nas Mesas (aposta mínima: 10 fichas)"]
    JOGO -- "Crava 21 (Natural ou 3+ cartas)" --> M21["Ganha +1 Moeda 21 por rodada"]
    M21 --> LOJA["Loja de Pacotes — Bronze, Prata e Ouro"]
    LOJA -- "Troca Moedas 21 por fichas" --> CARTEIRA["Saldo Unificado em Todas as Mesas"]
    ZERO["Saldo abaixo de 10 fichas ou reforço"] --> RESGATE["Resgate Gratuito — +400 fichas a cada 12h"]
    RESGATE --> CARTEIRA
    CARTEIRA -- "Destrava a mesa na hora" --> JOGO
```

### Gráfico de Progressão dos Pacotes de Troca (Bônus por Volume)

Quanto maior o pacote trocado com **Moedas 21**, maior é o rendimento de fichas por moeda acumulada:

```mermaid
xychart-beta
    title "Rendimento por Moeda 21 nos Pacotes da Loja"
    x-axis ["Bronze (1 M21 = 250)", "Prata (3 M21 = 900)", "Ouro (5 M21 = 1800)"]
    y-axis "Fichas ganhas por cada Moeda 21" 0 --> 400
    bar [250, 300, 360]
    line [250, 300, 360]
```

| Pacote | Custo em Moedas 21 | Fichas Recebidas | Rendimento por Moeda | Bônus |
| :--- | :---: | :---: | :---: | :---: |
| **Pacote Bronze** | `1 Moeda 21` | **`+250 fichas`** | `250 fichas / M21` | Padrão |
| **Pacote Prata** *(Destaque)* | `3 Moedas 21` | **`+900 fichas`** | `300 fichas / M21` | **`+20%`** |
| **Pacote Ouro** | `5 Moedas 21` | **`+1.800 fichas`** | `360 fichas / M21` | **`+44%`** |

### Regras Importantes da Carteira

- **Carteira unificada:** o saldo mostrado no cabeçalho é sempre o mesmo saldo da mesa e da página `/fichas`, atualizado no exato instante da aposta, do prêmio, da compra de pacote ou do resgate.
- **Resgate gratuito (`+400 fichas / 12h`):** depois de resgatar, um cronômetro regressivo ao vivo (`11:59:59`, `11:59:58`...) mostra exatamente quanto falta para o próximo resgate.
- **Destravamento imediato:** se o jogador zerar o saldo dentro de uma mesa, basta abrir a carteira no topo, resgatar `+400` fichas (ou trocar Moedas 21) e a mesa **volta a liberar apostas instantaneamente** sem precisar sair da sala.
- **Anti-duplicação:** mesmo em jogadas rápidas, cada rodada concede no máximo `+1 Moeda 21` por jogador que cravou `21`.

---

## 6. Comunicação em Tempo Real: Eventos, Webhook vs. WebSocket

Esta é a **única parte conceitual de comunicação** que vale destacar na apresentação, pois é o que dá "vida" à mesa multiplayer.

### Como a mesa atualiza sozinha para todo mundo sem apertar F5?

Em sistemas tradicionais, o usuário precisa clicar em "Atualizar" para perguntar ao servidor se algo mudou. Em arquiteturas orientadas a eventos (como a lógica de **Webhooks**), o modelo inverte: **assim que um evento acontece, o servidor dispara automaticamente uma notificação para os interessados**.

> **Nota importante para a fala na banca — Webhook vs. WebSocket:**
> - **Webhook (modelo clássico):** é um aviso **unidirecional** de servidor para servidor via requisição pontual (*"aconteceu um evento X, estou te avisando nessa URL"* — muito comum em confirmação de pagamento).
> - **WebSocket (o que o FIPP21 utiliza na prática):** evolui essa mesma ideia de disparo automático de eventos para um **canal aberto bidirecional em tempo real** entre o servidor do jogo e o navegador de cada jogador. Assim, tanto o jogador envia ações instantâneas (`apostar`, `pedir carta`, `parar`, `dobrar`) quanto o servidor "empurra" (*push*) cada atualização para **todos daquela sala no mesmo milissegundo**.

| Característica | Webhook Tradicional | WebSocket (Usado no FIPP21) |
| :--- | :--- | :--- |
| **Direção** | Unidirecional (servidor → receptor) | **Bidirecional** (jogador ↔ servidor ↔ todos na sala) |
| **Conexão** | Abre e fecha a cada notificação | **Canal contínuo aberto** durante toda a partida |
| **Uso ideal** | Notificações pontuais (ex.: pagamento aprovado) | **Jogos multiplayer ao vivo**, cronômetros, cartas e turnos simultâneos |

### Fluxo de Eventos em Tempo Real Durante uma Partida

```mermaid
sequenceDiagram
    actor J1 as Jogador 1
    participant S as Servidor da Mesa (Canal de Eventos)
    actor J2 as Jogador 2

    J1->>S: Evento: "Entrei na sala"
    J2->>S: Evento: "Entrei na sala"
    S-->>J1: Disparo simultâneo: Fase de apostas iniciada (15s)
    S-->>J2: Disparo simultâneo: Fase de apostas iniciada (15s)

    J1->>S: Evento: "Aposto 50 fichas"
    S-->>J1: Aposta confirmada + saldo atualizado
    S-->>J2: Aviso ao vivo: Jogador 1 apostou 50

    J2->>S: Evento: "Aposto 100 fichas"
    Note over S: Todos apostaram! Antecipa a distribuição na hora

    S-->>J1: Cartas distribuídas (carta 2 do Dealer = OCULTA)
    S-->>J2: Cartas distribuídas (carta 2 do Dealer = OCULTA)

    S-->>J1: É a sua vez! (cronômetro 20s)
    S-->>J2: Aguardando turno do Jogador 1
    J1->>S: Evento: "Pedir carta" / "Dobrar" / "Parar"
    S-->>J1: Nova carta + soma atualizada
    S-->>J2: Vê a jogada do Jogador 1 acontecendo ao vivo

    Note over S: Turnos finalizados -> Dealer joga automaticamente
    S-->>J1: Dealer revela carta oculta + paga prêmios + Moeda 21
    S-->>J2: Dealer revela carta oculta + paga prêmios + Moeda 21
```

### Três Garantias que Esse Modelo Entrega ao Negócio

1. **Segurança da carta oculta:** o servidor nunca envia o valor real da segunda carta do Dealer antes da hora — todos os navegadores recebem apenas o "verso da carta" até os turnos terminarem.
2. **Isolamento por sala:** os disparos de eventos da **Mesa #1** só chegam para quem está na **Mesa #1**, nunca interferindo em outras mesas abertas no Lobby.
3. **Resiliência do baralho:** o embaralhamento busca cartas em um serviço externo de baralho e, caso a internet do local oscile durante a partida, o próprio servidor assume com embaralhamento interno automático para que o jogo **nunca trave**.

---

## 7. Roteiro Dinâmico para Apresentar ao Vivo

Sugestão de condução fluida (**~12 a 15 minutos**, fácil de dividir entre 2 a 5 integrantes):

| Bloco | Tempo | O que Mostrar na Tela | Mensagem-Chave para a Banca |
| :--- | :---: | :--- | :--- |
| **1. Abertura & Proposta** | `2 min` | Home (`/`) alternando **Claro/Escuro** + guia **Como Jogar (`/sobre`)** | Apresentar o objetivo do FIPP21: um Blackjack multiplayer fiel às regras reais de cassino, acessível e transparente para quem nunca jogou. |
| **2. Salas & Gestão no Lobby** | `2,5 min` | Lobby (`/lobby`): criar mesa com **limite de jogadores (`1..12`)** e **limite de rodadas (`3`)** + aba **`Minhas salas`** | Mostrar como o criador controla capacidade e duração da partida, como a presença ao vivo acompanha cada jogador e como mesas abandonadas expiram em `12h`. |
| **3. Partida Multiplayer ao Vivo** | `4 min` | **2 janelas lado a lado** na mesma mesa (`/mesa/[id]`) | Fazer apostas acumulativas (`+10`, `+25`, `+50`), demonstrar antecipação dos 15s, carta oculta do Dealer, **Pedir (`H`)**, **Dobrar (`D`)**, **Parar (`S`)**, regra do Dealer (`16/17`) e pagamentos `1:1` / `3:2`. |
| **4. Economia & Moedas 21** | `2,5 min` | Carteira no cabeçalho + página **`/fichas`** | Mostrar o ganho de **Moedas 21**, a progressão de bônus dos pacotes (**Bronze / Prata / Ouro**) e clicar em **"Resgatar +400 fichas"** com o contador `12h` rodando ao vivo e atualizando o saldo na hora. |
| **5. Tempo Real (Eventos)** | `2 min` | Diagrama da Seção 6 + ação simultânea entre as 2 janelas | Explicar de forma direta a comunicação por eventos em tempo real (alinhando o conceito de **Webhook vs. WebSocket**) — como um clique em uma tela atualiza instantaneamente a mesa, a carta oculta e a carteira de todos. |
| **6. Fechamento & Perguntas** | `2 min` | Encerramento automático da sala ao completar a `3ª` rodada | Mostrar o ciclo completo fechado com limpeza da sala e abrir espaço para dúvidas (se perguntarem detalhes técnicos de código, arquitetura ou segurança, usar o [`relatorio_tecnico.md`](relatorio_tecnico.md)). |

---

### Checklist Rápido 5 Minutos Antes de Começar

- [ ] Sistema rodando em `http://localhost:3000` (passo a passo em [`docs/GUIA_PRIMEIRA_EXECUCAO.md`](docs/GUIA_PRIMEIRA_EXECUCAO.md)).
- [ ] **Duas janelas abertas lado a lado** (uma normal e uma anônima) com dois jogadores diferentes para a demonstração multiplayer ao vivo.
- [ ] Este [`apresentação.md`](apresentação.md) aberto como guia visual dos gráficos e o [`relatorio_tecnico.md`](relatorio_tecnico.md) à mão caso algum professor peça detalhes de arquitetura, banco de dados ou testes.
