import RodadaRepository from '../repositories/RodadaRepository.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import CartaRepository from '../repositories/CartaRepository.js';
import TurnoRepository from '../repositories/TurnoRepository.js';
import ApostaRepository from '../repositories/ApostaRepository.js';
import Carta from '../entities/Carta.js';
import Aposta from '../entities/Aposta.js';
import DeckService from '../services/deckService.js';

// Estado das salas em memória
const salasEstado = new Map();

export default class BlackjackManager {
    static obterEstadoSala(salId) {
        const id = Number(salId);
        if (isNaN(id) || id <= 0) {
            throw new Error('Identificador de sala inválido.');
        }
        if (!salasEstado.has(id)) {
            salasEstado.set(id, {
                salId: id,
                rodId: null,
                deckId: null,
                fase: 'AGUARDANDO_JOGADORES', // AGUARDANDO_JOGADORES, APOSTAS, DISTRIBUICAO, TURNOS, DEALER, FINALIZADA
                jogadores: [], // lista de participantes da rodada
                jogadorTurnoAtual: null,
                timer: null,
                tempoRestante: 0,
                apostas: new Map(), // parId -> valor
                apostando: new Set(), // parId em processamento concorrente
                cartasDealer: [],
                dealerPontos: 0
            });
        }
        return salasEstado.get(id);
    }

    /**
     * Limpa o estado quando uma sala for esvaziada ou reiniciada
     */
    static resetarEstadoSala(salId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }
        salasEstado.delete(Number(salId));
    }

    /**
     * Acionado quando um novo jogador entra na sala pelo socket
     */
    static async jogadorEntrou(io, salId) {
        const estado = this.obterEstadoSala(salId);
        const partRepo = new ParticipanteRepository();
        const participantes = await partRepo.listarAtivosPorSala(salId);

        // Se estiver aguardando jogadores e houver pelo menos 1 elegível, inicia apostas
        if (estado.fase === 'AGUARDANDO_JOGADORES' && participantes.length > 0) {
            const elegiveis = participantes.filter((p) => Number(p.saldo) >= 10);
            if (elegiveis.length > 0) {
                await this.iniciarFaseApostas(io, salId);
            }
        }
    }

    /**
     * Inicia a fase de apostas da rodada
     */
    static async iniciarFaseApostas(io, salId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.timer) clearTimeout(estado.timer);

        const partRepo = new ParticipanteRepository();
        const rodRepo = new RodadaRepository();

        const participantes = await partRepo.listarAtivosPorSala(salId);
        const elegiveis = participantes.filter((p) => Number(p.saldo) >= 10);

        if (elegiveis.length === 0) {
            estado.fase = 'AGUARDANDO_JOGADORES';
            estado.rodId = null;
            io.to(`sala_${salId}`).emit('estado_jogo', {
                fase: 'AGUARDANDO_JOGADORES',
                mensagem: 'Aguardando jogadores com saldo suficiente (mínimo R$ 10,00)...'
            });
            return;
        }

        // Gera novo baralho para a rodada
        const deckId = await DeckService.gerarNovoBaralho();
        const novaRodada = await rodRepo.criar(salId, deckId);

        estado.rodId = novaRodada.id;
        estado.deckId = deckId;
        estado.fase = 'APOSTAS';
        estado.jogadores = elegiveis;
        estado.apostas.clear();
        estado.cartasDealer = [];
        estado.dealerPontos = 0;
        estado.tempoRestante = 15;

        io.to(`sala_${salId}`).emit('fase_apostas_iniciada', {
            rodId: novaRodada.id,
            tempoSegundos: 15,
            participantesElegiveis: elegiveis.map((p) => ({
                parId: p.id,
                usuId: p.usuId,
                usuNome: p.usuNome,
                saldo: p.saldo,
                ordem: p.ordem
            }))
        });

        // Contagem regressiva de apostas
        estado.timer = setTimeout(async () => {
            await this.finalizarFaseApostas(io, salId);
        }, 15000);
    }

    /**
     * Registra a aposta de um participante
     */
    static async registrarAposta(io, salId, usuId, valor) {
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'APOSTAS') {
            throw new Error('A fase de apostas não está ativa.');
        }

        const partRepo = new ParticipanteRepository();
        const apostaRepo = new ApostaRepository();

        const participante = await partRepo.buscarAtivoPorUsuarioESala(usuId, salId);
        if (!participante) {
            throw new Error('Participante não encontrado nesta sala.');
        }

        // Validação contra apostas duplicadas para o mesmo participante na rodada
        if (estado.apostas.has(participante.id)) {
            throw new Error('Você já realizou sua aposta nesta rodada.');
        }

        // Lock atômico contra requisições concorrentes em trânsito
        if (!estado.apostando) estado.apostando = new Set();
        if (estado.apostando.has(participante.id)) {
            throw new Error('Processamento de aposta já em andamento. Aguarde.');
        }
        estado.apostando.add(participante.id);

        try {
            const valorAposta = Number(valor);
            if (isNaN(valorAposta) || !Number.isFinite(valorAposta) || valorAposta < 10) {
                throw new Error('A aposta mínima é de R$ 10,00.');
            }

            if (Number(participante.saldo) < valorAposta) {
                throw new Error('Saldo insuficiente para esta aposta.');
            }

            // Debita o saldo de forma atômica
            const debitou = await partRepo.debitarSaldo(participante.id, valorAposta);
            if (!debitou) {
                throw new Error('Não foi possível debitar o saldo. Tente novamente.');
            }

            // Grava no banco de dados
            await apostaRepo.gravar(new Aposta(0, valorAposta, participante.id, estado.rodId));
            estado.apostas.set(participante.id, valorAposta);

            const participanteAtualizado = await partRepo.buscarPorId(participante.id);

            io.to(`sala_${salId}`).emit('aposta_registrada', {
                parId: participante.id,
                usuId: participante.usuId,
                usuNome: participante.usuNome,
                valor: valorAposta,
                novoSaldo: participanteAtualizado.saldo
            });

            // Se todos os jogadores elegíveis apostaram, antecipa o início
            const todosApostaram = estado.jogadores.every((j) => estado.apostas.has(j.id));
            if (todosApostaram) {
                if (estado.timer) clearTimeout(estado.timer);
                await this.finalizarFaseApostas(io, salId);
            }
        } finally {
            estado.apostando.delete(participante.id);
        }
    }

    /**
     * Finaliza a fase de apostas e distribui as cartas
     */
    static async finalizarFaseApostas(io, salId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'APOSTAS') return;

        // Filtra apenas jogadores que efetivamente apostaram
        const jogadoresComAposta = estado.jogadores.filter((j) => estado.apostas.has(j.id));

        if (jogadoresComAposta.length === 0) {
            io.to(`sala_${salId}`).emit('mensagem_mesa', {
                tipo: 'alerta',
                texto: 'Nenhum jogador apostou nesta rodada. Reiniciando...'
            });
            setTimeout(() => this.iniciarFaseApostas(io, salId), 3000);
            return;
        }

        estado.jogadores = jogadoresComAposta;
        estado.fase = 'DISTRIBUICAO';

        io.to(`sala_${salId}`).emit('fase_distribuicao_iniciada', {
            mensagem: 'Distribuindo cartas...'
        });

        await this.distribuirCartasIniciais(io, salId);
    }

    /**
     * Distribui 2 cartas para cada jogador e 2 para o dealer (1 oculta)
     */
    static async distribuirCartasIniciais(io, salId) {
        const estado = this.obterEstadoSala(salId);
        const cartaRepo = new CartaRepository();
        const turnoRepo = new TurnoRepository();

        const rodId = estado.rodId;
        const deckId = estado.deckId;

        // Distribui 2 cartas para cada jogador
        for (const jogador of estado.jogadores) {
            const cartas = await DeckService.comprarCartas(deckId, 2);
            for (let i = 0; i < cartas.length; i++) {
                const c = cartas[i];
                await cartaRepo.inserir(new Carta(
                    0,
                    c.codigo,
                    c.imagem,
                    0,
                    'S', // Visível
                    c.valor,
                    c.naipe,
                    jogador.id,
                    rodId
                ));
            }

            const pontuacao = DeckService.calcularPontos(cartas);
            await turnoRepo.iniciarTurno(rodId, jogador.id, pontuacao.soma, 'Jogando');
        }

        // Distribui 2 cartas para o Dealer (1 Visível, 1 Oculta)
        const cartasDealer = await DeckService.comprarCartas(deckId, 2);
        // Primeira carta visível
        await cartaRepo.inserir(new Carta(
            0,
            cartasDealer[0].codigo,
            cartasDealer[0].imagem,
            0,
            'S',
            cartasDealer[0].valor,
            cartasDealer[0].naipe,
            null, // Dealer par_id = null
            rodId
        ));
        // Segunda carta oculta ('N')
        await cartaRepo.inserir(new Carta(
            0,
            cartasDealer[1].codigo,
            cartasDealer[1].imagem,
            0,
            'N',
            cartasDealer[1].valor,
            cartasDealer[1].naipe,
            null, // Dealer par_id = null
            rodId
        ));

        // Turno inicial do dealer com a carta visível
        await turnoRepo.iniciarTurno(rodId, null, cartasDealer[0].valor, 'Jogando');

        // Emite o estado completo atualizado da mesa
        await this.emitirEstadoMesa(io, salId);

        // Inicia o turno do primeiro jogador
        setTimeout(() => {
            this.avancarParaProximoTurno(io, salId, 0);
        }, 1500);
    }

    /**
     * Avança para o turno do jogador no índice indicado
     */
    static async avancarParaProximoTurno(io, salId, indiceJogador) {
        const estado = this.obterEstadoSala(salId);
        if (estado.timer) clearTimeout(estado.timer);

        if (indiceJogador >= estado.jogadores.length) {
            // Todos os jogadores finalizaram, vez do dealer
            await this.iniciarTurnoDealer(io, salId);
            return;
        }

        const jogadorAtual = estado.jogadores[indiceJogador];
        estado.fase = 'TURNOS';
        estado.jogadorTurnoAtual = {
            indice: indiceJogador,
            parId: jogadorAtual.id,
            usuId: jogadorAtual.usuId,
            usuNome: jogadorAtual.usuNome
        };

        const cartaRepo = new CartaRepository();
        const cartasJogador = await cartaRepo.listarPorParticipante(estado.rodId, jogadorAtual.id);
        const pontuacao = DeckService.calcularPontos(cartasJogador);

        // Se já tiver 21 natural (Blackjack inicial), já para automaticamente
        if (pontuacao.blackjack) {
            const turnoRepo = new TurnoRepository();
            await turnoRepo.atualizarPorParticipanteERodada(estado.rodId, jogadorAtual.id, 21, 'Ganhou');

            io.to(`sala_${salId}`).emit('blackjack_natural', {
                parId: jogadorAtual.id,
                usuNome: jogadorAtual.usuNome
            });

            setTimeout(() => {
                this.avancarParaProximoTurno(io, salId, indiceJogador + 1);
            }, 1200);
            return;
        }

        io.to(`sala_${salId}`).emit('turno_jogador_iniciado', {
            parId: jogadorAtual.id,
            usuId: jogadorAtual.usuId,
            usuNome: jogadorAtual.usuNome,
            tempoSegundos: 20
        });

        // Timer de auto-stand após 20 segundos
        estado.timer = setTimeout(async () => {
            io.to(`sala_${salId}`).emit('jogador_autostand', {
                parId: jogadorAtual.id,
                usuNome: jogadorAtual.usuNome
            });
            this.avancarParaProximoTurno(io, salId, indiceJogador + 1);
        }, 20000);
    }

    /**
     * Jogador pede mais uma carta (HIT)
     */
    static async pedirCarta(io, salId, usuId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'TURNOS' || !estado.jogadorTurnoAtual) {
            throw new Error('Não está na fase de turnos de jogadores.');
        }

        if (estado.jogadorTurnoAtual.usuId !== usuId) {
            throw new Error('Não é o seu turno para jogar.');
        }

        if (estado.jogadorTurnoAtual.bloqueado) {
            throw new Error('Ação não permitida: jogador já encerrou ou turno em transição.');
        }

        // Lock para prevenir requisições concorrentes de Hit no mesmo turno
        estado.jogadorTurnoAtual.bloqueado = true;

        try {
            const parId = estado.jogadorTurnoAtual.parId;
            const cartaRepo = new CartaRepository();
            const turnoRepo = new TurnoRepository();

            const [novaCarta] = await DeckService.comprarCartas(estado.deckId, 1);
            await cartaRepo.inserir(new Carta(
                0,
                novaCarta.codigo,
                novaCarta.imagem,
                0,
                'S',
                novaCarta.valor,
                novaCarta.naipe,
                parId,
                estado.rodId
            ));

            const todasCartas = await cartaRepo.listarPorParticipante(estado.rodId, parId);
            const { soma, estourou } = DeckService.calcularPontos(todasCartas);

            let novoStatus = 'Jogando';
            if (estourou) {
                novoStatus = 'Estourou';
            }

            await turnoRepo.atualizarPorParticipanteERodada(estado.rodId, parId, soma, novoStatus);

            io.to(`sala_${salId}`).emit('carta_distribuida', {
                parId,
                carta: {
                    codigo: novaCarta.codigo,
                    imagem: novaCarta.imagem,
                    valor: novaCarta.valor,
                    naipe: novaCarta.naipe,
                    visivel: 'S'
                },
                soma,
                estourou
            });

            if (estourou) {
                if (estado.timer) clearTimeout(estado.timer);
                io.to(`sala_${salId}`).emit('jogador_estourou', {
                    parId,
                    usuNome: estado.jogadorTurnoAtual.usuNome,
                    soma
                });

                const proximoIndice = estado.jogadorTurnoAtual.indice + 1;
                estado.timer = setTimeout(() => {
                    this.avancarParaProximoTurno(io, salId, proximoIndice);
                }, 1500);
            } else if (soma === 21) {
                // Chegou em 21 cravado, faz Stand automaticamente
                if (estado.timer) clearTimeout(estado.timer);
                const proximoIndice = estado.jogadorTurnoAtual.indice + 1;
                estado.timer = setTimeout(() => {
                    this.avancarParaProximoTurno(io, salId, proximoIndice);
                }, 1000);
            } else {
                // Continua jogando, desbloqueia para próxima ação legítima
                estado.jogadorTurnoAtual.bloqueado = false;
            }
        } catch (err) {
            if (estado.jogadorTurnoAtual && !estado.jogadorTurnoAtual.bloqueado) {
                estado.jogadorTurnoAtual.bloqueado = false;
            }
            throw err;
        }
    }

    /**
     * Jogador para na pontuação atual (STAND)
     */
    static async pararTurno(io, salId, usuId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'TURNOS' || !estado.jogadorTurnoAtual) {
            throw new Error('Não está na fase de turnos de jogadores.');
        }

        if (estado.jogadorTurnoAtual.usuId !== usuId) {
            throw new Error('Não é o seu turno para jogar.');
        }

        if (estado.jogadorTurnoAtual.bloqueado) {
            throw new Error('Ação não permitida: jogador já encerrou ou turno em transição.');
        }

        estado.jogadorTurnoAtual.bloqueado = true;

        if (estado.timer) clearTimeout(estado.timer);

        const parId = estado.jogadorTurnoAtual.parId;
        io.to(`sala_${salId}`).emit('jogador_stand', {
            parId,
            usuNome: estado.jogadorTurnoAtual.usuNome
        });

        const proximoIndice = estado.jogadorTurnoAtual.indice + 1;
        this.avancarParaProximoTurno(io, salId, proximoIndice);
    }

    /**
     * Executa o turno automático do dealer (crupiê)
     */
    static async iniciarTurnoDealer(io, salId) {
        const estado = this.obterEstadoSala(salId);
        estado.fase = 'DEALER';
        estado.jogadorTurnoAtual = null;

        const cartaRepo = new CartaRepository();
        const turnoRepo = new TurnoRepository();

        // 1. Revela a carta oculta do dealer
        await cartaRepo.revelarCartaDealer(estado.rodId);
        let cartasDealer = await cartaRepo.listarPorParticipante(estado.rodId, null);

        let { soma, estourou } = DeckService.calcularPontos(cartasDealer);
        await turnoRepo.atualizarPorParticipanteERodada(estado.rodId, null, soma, 'Jogando');

        io.to(`sala_${salId}`).emit('dealer_carta_revelada', {
            cartas: cartasDealer.map((c) => ({
                codigo: c.codigo,
                imagem: c.imagem,
                valor: c.valor,
                visivel: 'S'
            })),
            soma
        });

        // 2. Loop de compra do dealer (regras: compra até atingir 17 ou mais)
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

        while (soma < 17) {
            await delay(1200);

            const [novaCarta] = await DeckService.comprarCartas(estado.deckId, 1);
            await cartaRepo.inserir(new Carta(
                0,
                novaCarta.codigo,
                novaCarta.imagem,
                0,
                'S',
                novaCarta.valor,
                novaCarta.naipe,
                null,
                estado.rodId
            ));

            cartasDealer = await cartaRepo.listarPorParticipante(estado.rodId, null);
            const calc = DeckService.calcularPontos(cartasDealer);
            soma = calc.soma;
            estourou = calc.estourou;

            await turnoRepo.atualizarPorParticipanteERodada(
                estado.rodId,
                null,
                soma,
                estourou ? 'Estourou' : 'Jogando'
            );

            io.to(`sala_${salId}`).emit('dealer_hit', {
                carta: {
                    codigo: novaCarta.codigo,
                    imagem: novaCarta.imagem,
                    valor: novaCarta.valor,
                    visivel: 'S'
                },
                soma,
                estourou
            });
        }

        await delay(1200);
        await this.apurarResultados(io, salId, soma, estourou);
    }

    /**
     * Compara individualmente a pontuação de cada jogador contra o dealer e paga prêmios
     */
    static async apurarResultados(io, salId, somaDealer, dealerEstourou) {
        const estado = this.obterEstadoSala(salId);
        estado.fase = 'FINALIZADA';

        const rodRepo = new RodadaRepository();
        const partRepo = new ParticipanteRepository();
        const turnoRepo = new TurnoRepository();
        const cartaRepo = new CartaRepository();
        const apostaRepo = new ApostaRepository();

        const rodId = estado.rodId;
        const resultados = [];

        // Finaliza a rodada no banco
        await rodRepo.finalizar(rodId);

        for (const jogador of estado.jogadores) {
            const parId = jogador.id;
            const apostaObj = await apostaRepo.buscarPorParticipanteERodada(parId, rodId);
            const valorAposta = apostaObj ? Number(apostaObj.valor) : (estado.apostas.get(parId) || 0);

            const cartasJogador = await cartaRepo.listarPorParticipante(rodId, parId);
            const { soma: somaJogador, estourou: jogadorEstourou, blackjack: jogadorBlackjack } = DeckService.calcularPontos(cartasJogador);

            let statusTurno = 'Perdeu';
            let valorPremio = 0;
            let mensagem = '';

            if (jogadorEstourou) {
                // Jogador estourou: perde a aposta mesmo que dealer estoure
                statusTurno = 'Estourou';
                valorPremio = 0;
                mensagem = 'Estourou (Ultrapassou 21)';
            } else if (jogadorBlackjack) {
                // Natural Blackjack (Ás + 10 nas 2 primeiras cartas)
                if (somaDealer === 21 && !dealerEstourou) {
                    // Push com dealer também em 21
                    statusTurno = 'Ganhou';
                    valorPremio = valorAposta; // Devolve aposta
                    mensagem = 'Empate (Ambos com 21)';
                } else {
                    // Vitória com Blackjack 3:2 (ex: aposta 50 -> recebe 125 total)
                    statusTurno = 'Ganhou';
                    valorPremio = valorAposta * 2.5;
                    mensagem = 'BLACKJACK NATURAL! (Pagamento 3:2)';
                }
            } else if (dealerEstourou) {
                // Dealer estourou e jogador não estourou: vence 1:1
                statusTurno = 'Ganhou';
                valorPremio = valorAposta * 2.0;
                mensagem = 'Dealer estourou! Você venceu (1:1)';
            } else if (somaJogador > somaDealer) {
                // Jogador tem pontuação maior que dealer: vence 1:1
                statusTurno = 'Ganhou';
                valorPremio = valorAposta * 2.0;
                mensagem = `Vitória! (${somaJogador} contra ${somaDealer} do Dealer)`;
            } else if (somaJogador === somaDealer) {
                // Empate (Push): devolve a aposta
                statusTurno = 'Ganhou';
                valorPremio = valorAposta;
                mensagem = `Empate em ${somaJogador}! Aposta devolvida`;
            } else {
                // Jogador tem menos que dealer: perde
                statusTurno = 'Perdeu';
                valorPremio = 0;
                mensagem = `Derrota (${somaJogador} contra ${somaDealer} do Dealer)`;
            }

            // Atualiza status no banco
            await turnoRepo.atualizarPorParticipanteERodada(rodId, parId, somaJogador, statusTurno);

            // Credita prêmio se houver
            if (valorPremio > 0) {
                await partRepo.creditarSaldo(parId, valorPremio);
            }

            const partAtualizado = await partRepo.buscarPorId(parId);

            resultados.push({
                parId,
                usuId: jogador.usuId,
                usuNome: jogador.usuNome,
                aposta: valorAposta,
                soma: somaJogador,
                status: statusTurno,
                premio: valorPremio,
                saldoFinal: partAtualizado ? partAtualizado.saldo : jogador.saldo,
                mensagem
            });
        }

        io.to(`sala_${salId}`).emit('rodada_finalizada', {
            rodId,
            somaDealer,
            dealerEstourou,
            resultados,
            tempoProximaRodada: 10
        });

        // Agenda a próxima rodada após 10 segundos
        setTimeout(async () => {
            const participantes = await partRepo.listarAtivosPorSala(salId);
            const comSaldo = participantes.filter((p) => Number(p.saldo) >= 10);
            if (comSaldo.length > 0) {
                await this.iniciarFaseApostas(io, salId);
            } else {
                estado.fase = 'AGUARDANDO_JOGADORES';
                io.to(`sala_${salId}`).emit('estado_jogo', {
                    fase: 'AGUARDANDO_JOGADORES',
                    mensagem: 'Nenhum jogador na mesa possui saldo maior que R$ 10,00.'
                });
            }
        }, 10000);
    }

    /**
     * Emite o estado consolidado da mesa para sincronização de qualquer cliente
     */
    static async emitirEstadoMesa(io, salId) {
        const estado = this.obterEstadoSala(salId);
        const partRepo = new ParticipanteRepository();
        const cartaRepo = new CartaRepository();
        const turnoRepo = new TurnoRepository();

        const participantes = await partRepo.listarAtivosPorSala(salId);
        const dadosMesa = [];

        for (const p of participantes) {
            const cartas = estado.rodId ? await cartaRepo.listarPorParticipante(estado.rodId, p.id) : [];
            const turno = estado.rodId ? await turnoRepo.buscarPorParticipante(estado.rodId, p.id) : null;
            const aposta = estado.apostas.get(p.id) || 0;

            dadosMesa.push({
                parId: p.id,
                usuId: p.usuId,
                usuNome: p.usuNome,
                saldo: p.saldo,
                ordem: p.ordem,
                aposta,
                cartas: cartas.map((c) => ({
                    codigo: c.codigo,
                    imagem: c.imagem,
                    valor: c.valor,
                    visivel: c.visivel
                })),
                pontuacao: turno ? turno.somaCartas : 0,
                status: turno ? turno.status : 'Aguardando'
            });
        }

        let cartasDealer = [];
        let pontuacaoDealer = 0;

        if (estado.rodId) {
            const cDealer = await cartaRepo.listarPorParticipante(estado.rodId, null);
            cartasDealer = cDealer.map((c) => ({
                codigo: c.visivel === 'S' ? c.codigo : 'CARD_BACK',
                imagem: c.visivel === 'S' ? c.imagem : 'https://deckofcardsapi.com/static/img/back.png',
                valor: c.visivel === 'S' ? c.valor : 0,
                visivel: c.visivel
            }));

            // Soma das cartas visíveis
            const visiveis = cDealer.filter((c) => c.visivel === 'S');
            pontuacaoDealer = DeckService.calcularPontos(visiveis).soma;
        }

        io.to(`sala_${salId}`).emit('sincronizar_mesa', {
            salId: Number(salId),
            rodId: estado.rodId,
            fase: estado.fase,
            dealer: {
                cartas: cartasDealer,
                pontuacao: pontuacaoDealer
            },
            jogadores: dadosMesa,
            jogadorTurnoAtual: estado.jogadorTurnoAtual
        });
    }
}
