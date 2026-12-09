import RodadaRepository from '../repositories/RodadaRepository.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import CartaRepository from '../repositories/CartaRepository.js';
import TurnoRepository from '../repositories/TurnoRepository.js';
import ApostaRepository from '../repositories/ApostaRepository.js';
import SalaRepository from '../repositories/SalaRepository.js';
import Carta from '../entities/Carta.js';
import Aposta from '../entities/Aposta.js';
import DeckService from '../services/deckService.js';
import EconomiaService from '../services/economiaService.js';
import SalaMetaService from '../services/salaMetaService.js';

// Estado das salas em memória
const salasEstado = new Map();
const ultimaMovimentacaoPorSala = new Map();
const conexoesPorSala = new Map();
const FASES_RODADA_ATIVA = new Set(['APOSTAS', 'DISTRIBUICAO', 'TURNOS', 'DEALER', 'FINALIZADA']);

const round2 = (valor) => Math.round(Number(valor) * 100) / 100;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default class BlackjackManager {
    static registrarMovimentacao(salId) {
        const id = Number(salId);
        if (Number.isInteger(id) && id > 0) {
            ultimaMovimentacaoPorSala.set(id, Date.now());
        }
    }

    static obterUltimaMovimentacao(salId) {
        return ultimaMovimentacaoPorSala.get(Number(salId)) || null;
    }

    static obterFaseSala(salId) {
        const id = Number(salId);
        if (!Number.isInteger(id) || id <= 0) return 'AGUARDANDO_JOGADORES';
        return salasEstado.get(id)?.fase || 'AGUARDANDO_JOGADORES';
    }

    static possuiEstadoSala(salId) {
        const id = Number(salId);
        return Number.isInteger(id) && id > 0 && salasEstado.has(id);
    }

    static registrarConexaoSala(salId, usuId, socketId) {
        const sId = Number(salId);
        const uId = Number(usuId);
        if (!Number.isInteger(sId) || sId <= 0 || !Number.isInteger(uId) || uId <= 0 || !socketId) {
            return;
        }
        if (!conexoesPorSala.has(sId)) {
            conexoesPorSala.set(sId, new Map());
        }
        const salaMap = conexoesPorSala.get(sId);
        if (!salaMap.has(uId)) {
            salaMap.set(uId, new Set());
        }
        salaMap.get(uId).add(String(socketId));
    }

    static removerConexaoSala(salId, usuId, socketId = null) {
        const sId = Number(salId);
        const uId = Number(usuId);
        if (!Number.isInteger(sId) || sId <= 0 || !Number.isInteger(uId) || uId <= 0) {
            return;
        }
        const salaMap = conexoesPorSala.get(sId);
        if (!salaMap) return;

        if (socketId === null || socketId === undefined) {
            salaMap.delete(uId);
        } else {
            const sockSet = salaMap.get(uId);
            if (sockSet) {
                sockSet.delete(String(socketId));
                if (sockSet.size === 0) {
                    salaMap.delete(uId);
                }
            }
        }

        if (salaMap.size === 0) {
            conexoesPorSala.delete(sId);
        }
    }

    static obterPresencaParticipante(salId, participanteOuUsuId, socketsConectadosSet = null) {
        const sId = Number(salId);
        const usuId = Number(
            participanteOuUsuId && typeof participanteOuUsuId === 'object'
                ? participanteOuUsuId.usuId
                : participanteOuUsuId
        );
        const parId = participanteOuUsuId && typeof participanteOuUsuId === 'object'
            ? Number(participanteOuUsuId.id ?? participanteOuUsuId.parId ?? 0)
            : 0;

        const conectadoMem = Boolean(conexoesPorSala.get(sId)?.get(usuId)?.size > 0);
        const conectadoSocket = Boolean(socketsConectadosSet && socketsConectadosSet.has(usuId));
        const conectado = conectadoMem || conectadoSocket;

        if (!conectado) {
            return {
                jogandoAgora: false,
                statusPresenca: 'ausente'
            };
        }

        const estado = salasEstado.get(sId);
        const fase = estado?.fase || 'AGUARDANDO_JOGADORES';
        const emRodadaAtiva = FASES_RODADA_ATIVA.has(fase);
        const naRodadaAtual = Boolean(
            emRodadaAtiva &&
            Array.isArray(estado?.jogadores) &&
            estado.jogadores.some((j) => (parId > 0 ? Number(j.id) === parId : Number(j.usuId) === usuId))
        );

        if (naRodadaAtual) {
            return {
                jogandoAgora: true,
                statusPresenca: 'jogando'
            };
        }

        return {
            jogandoAgora: false,
            statusPresenca: 'aguardando'
        };
    }

    static async sincronizarSaldoUsuarioEmSalas(io, usuId, valorDelta = 0) {
        const idUsuario = Number(usuId);
        if (!Number.isInteger(idUsuario) || idUsuario <= 0) return;

        const salIds = new Set();

        for (const [sId, estado] of salasEstado.entries()) {
            const naMesa = Array.isArray(estado.jogadores)
                && estado.jogadores.some((j) => Number(j.usuId) === idUsuario);
            const conectado = conexoesPorSala.get(sId)?.has(idUsuario);
            if (naMesa || conectado) {
                salIds.add(sId);
            }
        }

        try {
            const partRepo = new ParticipanteRepository();
            const salasDb = await partRepo.listarSalasAtivasPorUsuario(idUsuario);
            for (const sId of salasDb) {
                salIds.add(sId);
            }
        } catch {
            // Ignora em mocks parciais sem suporte à query
        }

        const delta = round2(Number(valorDelta || 0));

        for (const sId of salIds) {
            const estado = salasEstado.get(sId);
            if (estado && Array.isArray(estado.jogadores) && delta !== 0) {
                for (const j of estado.jogadores) {
                    if (Number(j.usuId) === idUsuario) {
                        j.saldo = round2(Number(j.saldo || 0) + delta);
                    }
                }
            }
            if (io) {
                await this.emitirEstadoMesa(io, sId);

                const estadoAtual = salasEstado.get(sId);
                if (
                    estadoAtual &&
                    estadoAtual.fase === 'AGUARDANDO_JOGADORES' &&
                    !estadoAtual.iniciandoApostas &&
                    !SalaMetaService.obterMetaSala(sId).limiteRodadasAtingido
                ) {
                    await this.jogadorEntrou(io, sId);
                }
            }
        }
    }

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
                fase: 'AGUARDANDO_JOGADORES', // AGUARDANDO_JOGADORES | APOSTAS | AGUARDANDO_REINICIO | DISTRIBUICAO | TURNOS | DEALER | FINALIZADA
                jogadores: [],
                jogadorTurnoAtual: null,
                timer: null,
                tempoRestante: 0,
                faseExpiraEm: null,
                roundNonce: 0,
                turnNonce: 0,
                apostas: new Map(), // parId -> valor
                apostando: new Set(), // parId em processamento concorrente
                statusJogadores: new Map(), // parId -> status rico para UI
                prontosProximaRodada: new Set(), // usuId dos prontos para antecipar próxima rodada
                ultimoResultado: null,
                iniciandoApostas: false,
                finalizandoApostas: false,
                processandoDealer: false,
                cartasDealer: [],
                dealerPontos: 0
            });
        }
        return salasEstado.get(id);
    }

    /**
     * Agenda um timer único por sala validando nonces contra disparos atrasados/obsoletos
     */
    static agendarTimer(estado, delayMs, cb, { expectedRoundNonce, expectedTurnNonce } = {}) {
        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }

        const roundRef = expectedRoundNonce;
        const turnRef = expectedTurnNonce;

        estado.timer = setTimeout(async () => {
            estado.timer = null;
            if (salasEstado.get(estado.salId) !== estado) return;
            if (roundRef !== undefined && estado.roundNonce !== roundRef) return;
            if (turnRef !== undefined && estado.turnNonce !== turnRef) return;

            try {
                await cb();
            } catch (err) {
                console.error(`[BlackjackManager] Erro no timer da sala ${estado.salId}:`, err.message);
            }
        }, delayMs);

        return estado.timer;
    }

    static async _abortarRodadaAbandonada(io, estado) {
        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }
        const rodIdAbandonada = estado.rodId;
        const deckIdAbandonado = estado.deckId;
        estado.roundNonce += 1;
        estado.turnNonce += 1;
        estado.rodId = null;
        estado.deckId = null;
        estado.jogadorTurnoAtual = null;
        estado.faseExpiraEm = null;
        estado.tempoRestante = 0;
        estado.fase = 'AGUARDANDO_JOGADORES';
        if (deckIdAbandonado) {
            DeckService.liberarBaralho(deckIdAbandonado);
        }
        if (rodIdAbandonada) {
            try {
                const rodRepo = new RodadaRepository();
                await rodRepo.finalizar(rodIdAbandonada);
            } catch {
                // Ignora se a sala/rodada já tiver sido removida concorrentemente
            }
        }
        if (io) {
            await this.emitirEstadoMesa(io, estado.salId);
        }
    }

    static _agendarAutoStand(io, estado, {
        rodId,
        parId,
        usuNome,
        proximoIndice,
        roundNonce,
        turnNonce,
        delayMs = 20000
    }) {
        return this.agendarTimer(
            estado,
            delayMs,
            async () => {
                if (
                    estado.fase !== 'TURNOS' ||
                    !estado.jogadorTurnoAtual ||
                    estado.jogadorTurnoAtual.parId !== parId ||
                    estado.jogadorTurnoAtual.bloqueado
                ) {
                    return;
                }

                estado.jogadorTurnoAtual.bloqueado = true;
                estado.faseExpiraEm = null;
                estado.tempoRestante = 0;

                const statusAnterior = estado.statusJogadores.get(parId);
                if (statusAnterior !== 'Estourou' && statusAnterior !== 'Blackjack!') {
                    estado.statusJogadores.set(parId, 'Parou');
                }

                io.to(`sala_${estado.salId}`).emit('jogador_autostand', {
                    rodId,
                    parId,
                    usuNome,
                    motivo: 'timeout'
                });

                await this.avancarParaProximoTurno(io, estado.salId, proximoIndice);
            },
            { expectedRoundNonce: roundNonce, expectedTurnNonce: turnNonce }
        );
    }

    /**
     * Limpa o estado quando uma sala for esvaziada ou reiniciada
     */
    static resetarEstadoSala(salId) {
        const id = Number(salId);
        if (salasEstado.has(id)) {
            const estado = salasEstado.get(id);
            if (estado.timer) {
                clearTimeout(estado.timer);
                estado.timer = null;
            }
            estado.roundNonce += 1;
            estado.turnNonce += 1;
            estado.faseExpiraEm = null;
            if (estado.deckId) {
                DeckService.liberarBaralho(estado.deckId);
                estado.deckId = null;
            }
            salasEstado.delete(id);
        }
        ultimaMovimentacaoPorSala.delete(id);
        conexoesPorSala.delete(id);
    }

    /**
     * Acionado quando um novo jogador entra na sala pelo socket
     */
    static async jogadorEntrou(io, salId) {
        this.registrarMovimentacao(salId);
        if (SalaMetaService.obterMetaSala(salId).limiteRodadasAtingido) {
            return;
        }
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'AGUARDANDO_JOGADORES' || estado.iniciandoApostas) {
            return;
        }

        const partRepo = new ParticipanteRepository();
        const participantes = await partRepo.listarAtivosPorSala(salId);

        if (estado.fase !== 'AGUARDANDO_JOGADORES' || estado.iniciandoApostas) {
            return;
        }

        // Se estiver aguardando jogadores e houver pelo menos 1 elegível, inicia apostas
        if (participantes.length > 0) {
            const elegiveis = participantes.filter((p) => Number(p.saldo) >= 10);
            if (elegiveis.length > 0) {
                await this.iniciarFaseApostas(io, salId);
            }
        }
    }

    /**
     * Acionado quando um jogador sai explicitamente da sala
     */
    static async jogadorSaiu(io, salId, usuId) {
        const id = Number(salId);
        if (!Number.isInteger(id) || id <= 0) return;
        if (!salasEstado.has(id)) {
            return;
        }

        this.registrarMovimentacao(id);
        const estado = this.obterEstadoSala(id);
        estado.prontosProximaRodada.delete(usuId);

        const idx = estado.jogadores.findIndex((j) => Number(j.usuId) === Number(usuId));
        if (idx !== -1) {
            if (estado.fase === 'APOSTAS') {
                estado.jogadores.splice(idx, 1);

                if (estado.jogadores.length === 0) {
                    if (estado.timer) {
                        clearTimeout(estado.timer);
                        estado.timer = null;
                    }
                    await this.finalizarFaseApostas(io, id);
                    if (io) await this.emitirEstadoMesa(io, id);
                    return;
                }

                const todosApostaram = estado.jogadores.every((j) => estado.apostas.has(j.id));
                if (todosApostaram) {
                    if (estado.timer) {
                        clearTimeout(estado.timer);
                        estado.timer = null;
                    }
                    await this.finalizarFaseApostas(io, id);
                    return;
                }
            } else if (estado.fase === 'TURNOS') {
                const turnoAtual = estado.jogadorTurnoAtual;
                if (turnoAtual && Number(turnoAtual.usuId) === Number(usuId)) {
                    if (estado.timer) {
                        clearTimeout(estado.timer);
                        estado.timer = null;
                    }
                    estado.turnNonce += 1;
                    turnoAtual.bloqueado = true;
                    estado.faseExpiraEm = null;
                    estado.tempoRestante = 0;

                    const statusAnterior = estado.statusJogadores.get(turnoAtual.parId);
                    if (statusAnterior !== 'Estourou' && statusAnterior !== 'Blackjack!') {
                        estado.statusJogadores.set(turnoAtual.parId, 'Parou');
                    }

                    if (io) {
                        io.to(`sala_${id}`).emit('jogador_stand', {
                            rodId: estado.rodId,
                            parId: turnoAtual.parId,
                            usuNome: turnoAtual.usuNome,
                            motivo: 'saida'
                        });
                    }

                    estado.jogadores.splice(idx, 1);
                    if (estado.jogadores.length === 0) {
                        await this._abortarRodadaAbandonada(io, estado);
                        return;
                    }
                    if (io) {
                        await this.emitirEstadoMesa(io, id);
                        await this.avancarParaProximoTurno(io, id, idx);
                    }
                    return;
                } else {
                    estado.jogadores.splice(idx, 1);
                    if (estado.jogadores.length === 0) {
                        await this._abortarRodadaAbandonada(io, estado);
                        return;
                    }
                    if (turnoAtual && idx < turnoAtual.indice) {
                        turnoAtual.indice = Math.max(0, turnoAtual.indice - 1);
                    }
                }
            } else if (estado.fase === 'DISTRIBUICAO') {
                estado.jogadores.splice(idx, 1);
                if (estado.jogadores.length === 0) {
                    await this._abortarRodadaAbandonada(io, estado);
                    return;
                }
            } else if (estado.fase !== 'DEALER') {
                estado.jogadores.splice(idx, 1);
            }
        }

        if (estado.fase === 'FINALIZADA' && io) {
            if (SalaMetaService.obterMetaSala(id).limiteRodadasAtingido) {
                await this.emitirEstadoMesa(io, id);
                return;
            }
            const partRepo = new ParticipanteRepository();
            const participantes = await partRepo.listarAtivosPorSala(id);
            if (estado.fase === 'FINALIZADA') {
                const elegiveis = participantes.filter((p) => Number(p.saldo) >= 10);
                if (elegiveis.length > 0 && elegiveis.every((p) => estado.prontosProximaRodada.has(p.usuId))) {
                    if (estado.timer) {
                        clearTimeout(estado.timer);
                        estado.timer = null;
                    }
                    await this.iniciarFaseApostas(io, id);
                    return;
                }
            }
        }

        if (io) {
            await this.emitirEstadoMesa(io, id);
        }
    }

    /**
     * Inicia a fase de apostas da rodada (lock síncrono single-writer)
     */
    static async iniciarFaseApostas(io, salId) {
        if (SalaMetaService.obterMetaSala(salId).limiteRodadasAtingido) {
            return;
        }
        const estado = this.obterEstadoSala(salId);
        if (estado.iniciandoApostas || estado.fase === 'APOSTAS') {
            return;
        }
        estado.iniciandoApostas = true;

        try {
            if (estado.timer) {
                clearTimeout(estado.timer);
                estado.timer = null;
            }
            if (estado.deckId) {
                DeckService.liberarBaralho(estado.deckId);
                estado.deckId = null;
            }

            estado.roundNonce += 1;
            estado.turnNonce += 1;
            const roundNonceAtual = estado.roundNonce;

            estado.statusJogadores.clear();
            estado.prontosProximaRodada.clear();
            estado.ultimoResultado = null;
            estado.apostas.clear();
            estado.apostando.clear();
            estado.jogadorTurnoAtual = null;
            estado.cartasDealer = [];
            estado.dealerPontos = 0;

            const partRepo = new ParticipanteRepository();
            const rodRepo = new RodadaRepository();

            const participantes = await partRepo.listarAtivosPorSala(salId);
            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== roundNonceAtual) {
                return;
            }

            const elegiveis = participantes.filter((p) => Number(p.saldo) >= 10);

            if (elegiveis.length === 0) {
                estado.fase = 'AGUARDANDO_JOGADORES';
                estado.rodId = null;
                estado.faseExpiraEm = null;
                estado.tempoRestante = 0;
                estado.jogadores = [];
                io.to(`sala_${salId}`).emit('estado_jogo', {
                    fase: 'AGUARDANDO_JOGADORES',
                    mensagem: 'Aguardando jogadores com saldo suficiente (mínimo R$ 10,00)...',
                    rodId: null
                });
                return;
            }

            // Gera novo baralho para a rodada
            const deckId = await DeckService.gerarNovoBaralho();
            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== roundNonceAtual) {
                DeckService.liberarBaralho(deckId);
                return;
            }

            const novaRodada = await rodRepo.criar(salId, deckId);
            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== roundNonceAtual) {
                DeckService.liberarBaralho(deckId);
                return;
            }

            estado.rodId = novaRodada.id;
            estado.deckId = deckId;
            estado.fase = 'APOSTAS';
            estado.jogadores = elegiveis;
            for (const j of elegiveis) {
                estado.statusJogadores.set(j.id, 'Aguardando');
            }
            estado.tempoRestante = 15;
            estado.faseExpiraEm = Date.now() + 15000;

            const metaSala = SalaMetaService.obterMetaSala(salId);
            io.to(`sala_${salId}`).emit('fase_apostas_iniciada', {
                rodId: novaRodada.id,
                tempoSegundos: 15,
                deadlineMs: estado.faseExpiraEm,
                maxRodadas: metaSala.maxRodadas,
                rodadasRealizadas: metaSala.rodadasRealizadas,
                limiteRodadasAtingido: metaSala.limiteRodadasAtingido,
                participantesElegiveis: elegiveis.map((p) => ({
                    parId: p.id,
                    usuId: p.usuId,
                    usuNome: p.usuNome,
                    saldo: Number(p.saldo),
                    ordem: p.ordem
                }))
            });

            // Contagem regressiva de apostas
            this.agendarTimer(
                estado,
                15000,
                () => this.finalizarFaseApostas(io, salId),
                { expectedRoundNonce: roundNonceAtual }
            );
        } finally {
            estado.iniciandoApostas = false;
        }
    }

    /**
     * Registra a aposta de um participante
     */
    static async registrarAposta(io, salId, usuId, valor) {
        const estado = this.obterEstadoSala(salId);
        const rodIdInicial = estado.rodId;
        const roundNonceInicial = estado.roundNonce;
        if (estado.fase !== 'APOSTAS' || rodIdInicial === null || estado.finalizandoApostas) {
            throw new Error('A fase de apostas não está ativa.');
        }

        const partRepo = new ParticipanteRepository();
        const apostaRepo = new ApostaRepository();

        const participante = await partRepo.buscarAtivoPorUsuarioESala(usuId, salId);
        if (
            salasEstado.get(estado.salId) !== estado ||
            estado.fase !== 'APOSTAS' ||
            estado.rodId === null ||
            estado.finalizandoApostas ||
            estado.rodId !== rodIdInicial ||
            estado.roundNonce !== roundNonceInicial
        ) {
            throw new Error('A fase de apostas não está ativa.');
        }
        if (!participante) {
            throw new Error('Participante não encontrado nesta sala.');
        }

        // Impede que entrante tardio perca saldo sem receber cartas na rodada já em andamento
        const estaNaRodada = estado.jogadores.some((j) => j.id === participante.id);
        if (!estaNaRodada) {
            throw new Error('Rodada de apostas já iniciada. Você participará automaticamente na próxima rodada.');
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
            const rodId = estado.rodId;
            const roundNonceAtual = estado.roundNonce;

            if (estado.fase !== 'APOSTAS' || rodId === null || estado.finalizandoApostas) {
                throw new Error('A fase de apostas não está ativa.');
            }

            const valorBruto = Number(valor);
            if (isNaN(valorBruto) || !Number.isFinite(valorBruto)) {
                throw new Error('A aposta mínima é de R$ 10,00.');
            }

            const valorAposta = round2(valorBruto);
            if (valorBruto < 10 || valorAposta < 10) {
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

            // Garante consistência síncrona caso a fase de apostas tenha iniciado encerramento ou jogador tenha saído durante o await
            if (
                estado.fase !== 'APOSTAS' ||
                estado.finalizandoApostas ||
                estado.rodId !== rodId ||
                estado.roundNonce !== roundNonceAtual ||
                !estado.jogadores.some((j) => j.id === participante.id)
            ) {
                await partRepo.creditarSaldo(participante.id, valorAposta);
                throw new Error('A fase de apostas já foi encerrada.');
            }

            // Reserva síncrona em memória ANTES do await de gravação para que finalizarFaseApostas
            // nunca descarte esta aposta se o timer disparar durante apostaRepo.gravar()
            estado.apostas.set(participante.id, valorAposta);
            estado.statusJogadores.set(participante.id, 'Apostou');

            try {
                await apostaRepo.gravar(new Aposta(0, valorAposta, participante.id, rodId));
            } catch (errGravacao) {
                estado.apostas.delete(participante.id);
                estado.statusJogadores.set(participante.id, 'Aguardando');
                if (estado.fase !== 'APOSTAS') {
                    const idxAbort = estado.jogadores.findIndex((j) => j.id === participante.id);
                    if (idxAbort !== -1) {
                        estado.jogadores.splice(idxAbort, 1);
                    }
                }
                await partRepo.creditarSaldo(participante.id, valorAposta);
                throw errGravacao;
            }

            this.registrarMovimentacao(salId);

            const participanteAtualizado = await partRepo.buscarPorId(participante.id);
            const novoSaldo = participanteAtualizado
                ? Number(participanteAtualizado.saldo)
                : round2(Number(participante.saldo) - valorAposta);

            const jogadorNaLista = estado.jogadores.find((j) => j.id === participante.id);
            if (jogadorNaLista) {
                jogadorNaLista.saldo = novoSaldo;
            }
            if (participante.usuId != null && Number.isFinite(novoSaldo)) {
                EconomiaService.definirFichas(participante.usuId, novoSaldo);
            }

            io.to(`sala_${salId}`).emit('aposta_registrada', {
                rodId,
                parId: participante.id,
                usuId: participante.usuId,
                usuNome: participante.usuNome,
                valor: valorAposta,
                novoSaldo,
                dobrada: false
            });

            // Se todos os jogadores elegíveis apostaram, antecipa o início
            const todosApostaram = estado.jogadores.length > 0 && estado.jogadores.every((j) => estado.apostas.has(j.id));
            if (todosApostaram) {
                if (estado.timer) {
                    clearTimeout(estado.timer);
                    estado.timer = null;
                }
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
        if (estado.finalizandoApostas || estado.fase !== 'APOSTAS') {
            return;
        }
        estado.finalizandoApostas = true;

        try {
            if (estado.timer) {
                clearTimeout(estado.timer);
                estado.timer = null;
            }
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;

            const roundNonceAtual = estado.roundNonce;
            const rodIdAtual = estado.rodId;
            const deckIdAtual = estado.deckId;

            // Filtra apenas jogadores que efetivamente apostaram
            const jogadoresComAposta = estado.jogadores.filter((j) => estado.apostas.has(j.id));

            if (jogadoresComAposta.length === 0) {
                const clientesConectados = io?.sockets?.adapter?.rooms?.get(`sala_${salId}`)?.size ?? 0;

                // Transição síncrona ANTES de qualquer await para impedir race condition com registrarAposta
                estado.rodId = null;
                estado.deckId = null;
                estado.jogadores = [];
                estado.fase = clientesConectados === 0 ? 'AGUARDANDO_JOGADORES' : 'AGUARDANDO_REINICIO';

                if (deckIdAtual) {
                    DeckService.liberarBaralho(deckIdAtual);
                }
                if (rodIdAtual) {
                    const rodRepo = new RodadaRepository();
                    await rodRepo.finalizar(rodIdAtual);
                }

                if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== roundNonceAtual) {
                    return;
                }

                const clientesConectadosAgora = io?.sockets?.adapter?.rooms?.get(`sala_${salId}`)?.size ?? 0;
                if (clientesConectados === 0 || clientesConectadosAgora === 0) {
                    estado.fase = 'AGUARDANDO_JOGADORES';
                    return;
                }

                io.to(`sala_${salId}`).emit('estado_jogo', {
                    fase: 'AGUARDANDO_REINICIO',
                    mensagem: 'Nenhum jogador apostou nesta rodada. Reiniciando...',
                    rodId: null
                });

                io.to(`sala_${salId}`).emit('mensagem_mesa', {
                    tipo: 'alerta',
                    texto: 'Nenhum jogador apostou nesta rodada. Reiniciando...',
                    rodId: null
                });

                this.agendarTimer(
                    estado,
                    3000,
                    () => this.iniciarFaseApostas(io, salId),
                    { expectedRoundNonce: roundNonceAtual }
                );
                return;
            }

            estado.jogadores = jogadoresComAposta;
            estado.fase = 'DISTRIBUICAO';

            io.to(`sala_${salId}`).emit('fase_distribuicao_iniciada', {
                rodId: rodIdAtual,
                mensagem: 'Distribuindo cartas...'
            });

            await this.distribuirCartasIniciais(io, salId);
        } finally {
            estado.finalizandoApostas = false;
        }
    }

    /**
     * Distribui 2 cartas para cada jogador e 2 para o dealer (1 oculta) em lote único
     */
    static async distribuirCartasIniciais(io, salId) {
        const estado = this.obterEstadoSala(salId);
        const cartaRepo = new CartaRepository();
        const turnoRepo = new TurnoRepository();

        const rodId = estado.rodId;
        const deckId = estado.deckId;
        const roundNonceAtual = estado.roundNonce;

        const rodadaAindaValida = () => (
            salasEstado.get(estado.salId) === estado &&
            estado.roundNonce === roundNonceAtual &&
            estado.rodId === rodId &&
            estado.fase === 'DISTRIBUICAO' &&
            estado.jogadores.length > 0
        );

        if (!rodId || !rodadaAindaValida()) return;

        const jogadoresSnapshot = [...estado.jogadores];
        const totalCartas = jogadoresSnapshot.length * 2 + 2;
        const lote = await DeckService.comprarCartas(deckId, totalCartas);

        if (!rodadaAindaValida()) {
            return;
        }

        let cursor = 0;

        // Distribui 2 cartas para cada jogador
        for (const jogador of jogadoresSnapshot) {
            if (!rodadaAindaValida()) return;

            const cartas = lote.slice(cursor, cursor + 2);
            cursor += 2;

            if (!estado.jogadores.some((j) => j.id === jogador.id)) {
                continue;
            }

            for (const c of cartas) {
                if (!rodadaAindaValida()) return;
                await cartaRepo.inserir(new Carta(
                    0,
                    c.codigo,
                    c.imagem,
                    0,
                    'S',
                    c.valor,
                    c.naipe,
                    jogador.id,
                    rodId
                ));
            }

            if (!rodadaAindaValida() || !estado.jogadores.some((j) => j.id === jogador.id)) continue;

            const pontuacao = DeckService.calcularPontos(cartas);
            estado.statusJogadores.set(jogador.id, pontuacao.blackjack ? 'Blackjack!' : 'Jogando');
            // Mantém tur_status = 'Jogando' até o dealer finalizar para apurar empate/vitória corretamente
            await turnoRepo.iniciarTurno(rodId, jogador.id, pontuacao.soma, 'Jogando');
        }

        if (!rodadaAindaValida()) return;

        // Distribui 2 cartas para o Dealer (1 Visível, 1 Oculta)
        const cartasDealer = lote.slice(cursor, cursor + 2);
        if (cartasDealer[0]) {
            if (!rodadaAindaValida()) return;
            await cartaRepo.inserir(new Carta(
                0,
                cartasDealer[0].codigo,
                cartasDealer[0].imagem,
                0,
                'S',
                cartasDealer[0].valor,
                cartasDealer[0].naipe,
                null,
                rodId
            ));
        }
        if (cartasDealer[1]) {
            if (!rodadaAindaValida()) return;
            await cartaRepo.inserir(new Carta(
                0,
                cartasDealer[1].codigo,
                cartasDealer[1].imagem,
                0,
                'N',
                cartasDealer[1].valor,
                cartasDealer[1].naipe,
                null,
                rodId
            ));
        }

        if (!rodadaAindaValida()) return;

        const valorVisivelDealer = cartasDealer[0] ? cartasDealer[0].valor : 0;
        await turnoRepo.iniciarTurno(rodId, null, valorVisivelDealer, 'Jogando');

        if (!rodadaAindaValida()) {
            return;
        }

        // Emite o estado completo atualizado da mesa
        await this.emitirEstadoMesa(io, salId);

        // Inicia o turno do primeiro jogador após breve pausa visual
        this.agendarTimer(
            estado,
            600,
            () => this.avancarParaProximoTurno(io, salId, 0),
            { expectedRoundNonce: roundNonceAtual }
        );
    }

    /**
     * Avança para o turno do jogador no índice indicado
     */
    static async avancarParaProximoTurno(io, salId, indiceJogador) {
        const estado = this.obterEstadoSala(salId);
        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }

        estado.turnNonce += 1;
        const roundNonceAtual = estado.roundNonce;
        const turnNonceAtual = estado.turnNonce;
        const rodIdAtual = estado.rodId;

        if (!rodIdAtual || salasEstado.get(estado.salId) !== estado) {
            return;
        }

        if (indiceJogador >= estado.jogadores.length) {
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;
            await this.iniciarTurnoDealer(io, salId);
            return;
        }

        const jogadorAtual = estado.jogadores[indiceJogador];
        if (!jogadorAtual) {
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;
            await this.iniciarTurnoDealer(io, salId);
            return;
        }
        estado.fase = 'TURNOS';

        const cartaRepo = new CartaRepository();
        const cartasJogador = await cartaRepo.listarPorParticipante(rodIdAtual, jogadorAtual.id);

        if (
            salasEstado.get(estado.salId) !== estado ||
            estado.roundNonce !== roundNonceAtual ||
            estado.turnNonce !== turnNonceAtual ||
            estado.rodId !== rodIdAtual
        ) {
            return;
        }

        let indiceEfetivo = estado.jogadores.findIndex((j) => j.id === jogadorAtual.id);
        if (indiceEfetivo === -1) {
            if (estado.jogadores.length === 0) {
                await this._abortarRodadaAbandonada(io, estado);
                return;
            }
            await this.avancarParaProximoTurno(io, salId, Math.min(indiceJogador, estado.jogadores.length));
            return;
        }

        const pontuacao = DeckService.calcularPontos(cartasJogador);

        // Se já tiver 21 natural (Blackjack inicial), marca status e avança sem gravar 'Ganhou' prematuro
        if (pontuacao.blackjack) {
            estado.statusJogadores.set(jogadorAtual.id, 'Blackjack!');
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;
            estado.jogadorTurnoAtual = {
                indice: indiceEfetivo,
                parId: jogadorAtual.id,
                usuId: jogadorAtual.usuId,
                usuNome: jogadorAtual.usuNome,
                bloqueado: true,
                podeDobrar: false
            };

            io.to(`sala_${salId}`).emit('blackjack_natural', {
                rodId: rodIdAtual,
                parId: jogadorAtual.id,
                usuId: jogadorAtual.usuId,
                usuNome: jogadorAtual.usuNome,
                pontuacaoInfo: pontuacao
            });

            this.agendarTimer(
                estado,
                900,
                () => this.avancarParaProximoTurno(io, salId, indiceEfetivo + 1),
                { expectedRoundNonce: roundNonceAtual, expectedTurnNonce: turnNonceAtual }
            );
            return;
        }

        const partRepo = new ParticipanteRepository();
        const partAtualizado = await partRepo.buscarPorId(jogadorAtual.id);
        if (
            salasEstado.get(estado.salId) !== estado ||
            estado.roundNonce !== roundNonceAtual ||
            estado.turnNonce !== turnNonceAtual ||
            estado.rodId !== rodIdAtual
        ) {
            return;
        }

        indiceEfetivo = estado.jogadores.findIndex((j) => j.id === jogadorAtual.id);
        if (indiceEfetivo === -1) {
            if (estado.jogadores.length === 0) {
                await this._abortarRodadaAbandonada(io, estado);
                return;
            }
            await this.avancarParaProximoTurno(io, salId, Math.min(indiceJogador, estado.jogadores.length));
            return;
        }

        const saldoAtual = partAtualizado ? Number(partAtualizado.saldo) : Number(jogadorAtual.saldo || 0);
        jogadorAtual.saldo = saldoAtual;
        const valorAposta = Number(estado.apostas.get(jogadorAtual.id) || 0);
        const podeDobrar = cartasJogador.length === 2 && valorAposta > 0 && saldoAtual >= valorAposta;

        estado.statusJogadores.set(jogadorAtual.id, 'Jogando');
        estado.tempoRestante = 20;
        estado.faseExpiraEm = Date.now() + 20000;

        estado.jogadorTurnoAtual = {
            indice: indiceEfetivo,
            parId: jogadorAtual.id,
            usuId: jogadorAtual.usuId,
            usuNome: jogadorAtual.usuNome,
            bloqueado: false,
            podeDobrar
        };

        io.to(`sala_${salId}`).emit('turno_jogador_iniciado', {
            rodId: rodIdAtual,
            parId: jogadorAtual.id,
            usuId: jogadorAtual.usuId,
            usuNome: jogadorAtual.usuNome,
            tempoSegundos: 20,
            deadlineMs: estado.faseExpiraEm,
            podeDobrar
        });

        // Timer de auto-stand após 20 segundos
        this._agendarAutoStand(io, estado, {
            rodId: rodIdAtual,
            parId: jogadorAtual.id,
            usuNome: jogadorAtual.usuNome,
            proximoIndice: indiceEfetivo + 1,
            roundNonce: roundNonceAtual,
            turnNonce: turnNonceAtual,
            delayMs: 20000
        });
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

        // Limpa timer imediatamente antes de qualquer await para evitar disparo concorrente de auto-stand
        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }
        estado.turnNonce += 1;
        const roundNonceAtual = estado.roundNonce;
        const turnNonceAtual = estado.turnNonce;

        const turnoAtual = estado.jogadorTurnoAtual;
        const rodId = estado.rodId;
        const deckId = estado.deckId;
        const parId = turnoAtual.parId;
        const usuNome = turnoAtual.usuNome;
        const proximoIndice = turnoAtual.indice + 1;

        // Lock para prevenir requisições concorrentes de Hit no mesmo turno
        turnoAtual.bloqueado = true;
        turnoAtual.podeDobrar = false;
        this.registrarMovimentacao(salId);

        let turnoEncerrado = false;

        try {
            const cartaRepo = new CartaRepository();
            const turnoRepo = new TurnoRepository();

            const [novaCarta] = await DeckService.comprarCartas(deckId, 1);
            if (
                salasEstado.get(estado.salId) !== estado ||
                estado.roundNonce !== roundNonceAtual ||
                estado.rodId !== rodId ||
                !estado.jogadores.some((j) => j.id === parId)
            ) {
                turnoEncerrado = true;
                return;
            }
            await cartaRepo.inserir(new Carta(
                0,
                novaCarta.codigo,
                novaCarta.imagem,
                0,
                'S',
                novaCarta.valor,
                novaCarta.naipe,
                parId,
                rodId
            ));

            const todasCartas = await cartaRepo.listarPorParticipante(rodId, parId);
            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== roundNonceAtual || estado.rodId !== rodId) {
                turnoEncerrado = true;
                return;
            }
            const pontuacaoInfo = DeckService.calcularPontos(todasCartas);
            const { soma, estourou } = pontuacaoInfo;

            const novoStatusDb = estourou ? 'Estourou' : 'Jogando';
            await turnoRepo.atualizarPorParticipanteERodada(rodId, parId, soma, novoStatusDb);

            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== roundNonceAtual) {
                turnoEncerrado = true;
                return;
            }

            io.to(`sala_${salId}`).emit('carta_distribuida', {
                rodId,
                parId,
                carta: {
                    codigo: novaCarta.codigo,
                    imagem: novaCarta.imagem,
                    valor: novaCarta.valor,
                    naipe: novaCarta.naipe,
                    visivel: 'S'
                },
                soma,
                estourou,
                pontuacaoInfo,
                podeDobrar: false
            });

            if (estourou) {
                turnoEncerrado = true;
                estado.statusJogadores.set(parId, 'Estourou');
                estado.faseExpiraEm = null;
                estado.tempoRestante = 0;

                io.to(`sala_${salId}`).emit('jogador_estourou', {
                    rodId,
                    parId,
                    usuNome,
                    soma,
                    pontuacaoInfo
                });

                this.agendarTimer(
                    estado,
                    1200,
                    () => this.avancarParaProximoTurno(io, salId, proximoIndice),
                    { expectedRoundNonce: roundNonceAtual, expectedTurnNonce: turnNonceAtual }
                );
            } else if (soma === 21) {
                turnoEncerrado = true;
                estado.statusJogadores.set(parId, '21!');
                estado.faseExpiraEm = null;
                estado.tempoRestante = 0;

                io.to(`sala_${salId}`).emit('jogador_stand', {
                    rodId,
                    parId,
                    usuNome,
                    motivo: '21'
                });

                this.agendarTimer(
                    estado,
                    800,
                    () => this.avancarParaProximoTurno(io, salId, proximoIndice),
                    { expectedRoundNonce: roundNonceAtual, expectedTurnNonce: turnNonceAtual }
                );
            } else {
                estado.statusJogadores.set(parId, 'Jogando');
                estado.tempoRestante = 20;
                estado.faseExpiraEm = Date.now() + 20000;

                io.to(`sala_${salId}`).emit('turno_jogador_iniciado', {
                    rodId,
                    parId,
                    usuId,
                    usuNome,
                    tempoSegundos: 20,
                    deadlineMs: estado.faseExpiraEm,
                    podeDobrar: false
                });

                this._agendarAutoStand(io, estado, {
                    rodId,
                    parId,
                    usuNome,
                    proximoIndice,
                    roundNonce: roundNonceAtual,
                    turnNonce: turnNonceAtual,
                    delayMs: 20000
                });
            }
        } catch (err) {
            if (!turnoEncerrado && estado.fase === 'TURNOS' && estado.jogadorTurnoAtual === turnoAtual) {
                estado.tempoRestante = 20;
                estado.faseExpiraEm = Date.now() + 20000;
                this._agendarAutoStand(io, estado, {
                    rodId,
                    parId,
                    usuNome,
                    proximoIndice,
                    roundNonce: roundNonceAtual,
                    turnNonce: turnNonceAtual,
                    delayMs: 20000
                });
            }
            throw err;
        } finally {
            if (!turnoEncerrado && estado.jogadorTurnoAtual === turnoAtual) {
                turnoAtual.bloqueado = false;
            }
        }
    }

    /**
     * Jogador para na pontuação atual (STAND)
     */
    static async pararTurno(io, salId, usuId, motivo = 'manual') {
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

        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }
        estado.turnNonce += 1;

        const turnoAtual = estado.jogadorTurnoAtual;
        turnoAtual.bloqueado = true;
        turnoAtual.podeDobrar = false;
        estado.faseExpiraEm = null;
        estado.tempoRestante = 0;
        this.registrarMovimentacao(salId);

        const rodId = estado.rodId;
        const parId = turnoAtual.parId;
        const usuNome = turnoAtual.usuNome;
        const proximoIndice = turnoAtual.indice + 1;

        const statusAnterior = estado.statusJogadores.get(parId);
        if (statusAnterior !== 'Estourou' && statusAnterior !== 'Blackjack!') {
            estado.statusJogadores.set(parId, 'Parou');
        }

        io.to(`sala_${salId}`).emit('jogador_stand', {
            rodId,
            parId,
            usuNome,
            motivo
        });

        await this.avancarParaProximoTurno(io, salId, proximoIndice);
    }

    /**
     * Jogador dobra a aposta (DOUBLE DOWN): dobra aposta, compra exatamente 1 carta e encerra turno
     */
    static async dobrarAposta(io, salId, usuId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'TURNOS' || !estado.jogadorTurnoAtual || estado.rodId === null) {
            throw new Error('Não está na fase de turnos de jogadores.');
        }

        if (estado.jogadorTurnoAtual.usuId !== usuId) {
            throw new Error('Não é o seu turno para jogar.');
        }

        if (estado.jogadorTurnoAtual.bloqueado) {
            throw new Error('Ação não permitida: jogador já encerrou ou turno em transição.');
        }

        const restanteMs = estado.faseExpiraEm ? Math.max(5000, estado.faseExpiraEm - Date.now()) : 20000;

        if (estado.timer) {
            clearTimeout(estado.timer);
            estado.timer = null;
        }
        estado.turnNonce += 1;
        const roundNonceAtual = estado.roundNonce;
        const turnNonceAtual = estado.turnNonce;

        const turnoAtual = estado.jogadorTurnoAtual;
        const rodId = estado.rodId;
        const deckId = estado.deckId;
        const parId = turnoAtual.parId;
        const usuNome = turnoAtual.usuNome;
        const proximoIndice = turnoAtual.indice + 1;

        const turnoAindaValido = () => (
            salasEstado.get(estado.salId) === estado &&
            estado.roundNonce === roundNonceAtual &&
            estado.turnNonce === turnNonceAtual &&
            estado.rodId === rodId &&
            estado.fase === 'TURNOS' &&
            estado.jogadorTurnoAtual === turnoAtual &&
            estado.jogadores.some((j) => j.id === parId)
        );

        turnoAtual.bloqueado = true;
        this.registrarMovimentacao(salId);

        let debitado = false;
        let apostaSomada = false;
        let cartaInserida = false;
        let turnoEncerrado = false;
        let valorApostaOriginal = 0;

        const cartaRepo = new CartaRepository();
        const partRepo = new ParticipanteRepository();
        const apostaRepo = new ApostaRepository();
        const turnoRepo = new TurnoRepository();

        const reverterDobroSeNecessario = async () => {
            if (cartaInserida) return;
            if (apostaSomada && valorApostaOriginal > 0) {
                try {
                    await apostaRepo.gravar(new Aposta(0, valorApostaOriginal, parId, rodId));
                    estado.apostas.set(parId, valorApostaOriginal);
                } catch {
                    // Ignora se rodada/sala já removida
                }
                apostaSomada = false;
            }
            if (debitado && valorApostaOriginal > 0) {
                try {
                    await partRepo.creditarSaldo(parId, valorApostaOriginal);
                } catch {
                    // Ignora se participante/sala já removido
                }
                debitado = false;
            }
        };

        try {
            const cartasAtuais = await cartaRepo.listarPorParticipante(rodId, parId);
            if (!turnoAindaValido()) {
                turnoEncerrado = true;
                throw new Error('Ação não permitida: turno encerrado durante o processamento.');
            }
            if (cartasAtuais.length !== 2) {
                throw new Error('Só é possível dobrar com exatamente 2 cartas na mão.');
            }

            valorApostaOriginal = Number(estado.apostas.get(parId) || 0);
            if (!valorApostaOriginal || valorApostaOriginal <= 0) {
                const apostaDb = await apostaRepo.buscarPorParticipanteERodada(parId, rodId);
                if (!turnoAindaValido()) {
                    turnoEncerrado = true;
                    throw new Error('Ação não permitida: turno encerrado durante o processamento.');
                }
                valorApostaOriginal = apostaDb ? Number(apostaDb.valor) : 0;
            }
            valorApostaOriginal = round2(valorApostaOriginal);
            if (valorApostaOriginal <= 0) {
                throw new Error('Aposta original não encontrada para dobrar.');
            }

            const participante = await partRepo.buscarPorId(parId);
            if (!turnoAindaValido()) {
                turnoEncerrado = true;
                throw new Error('Ação não permitida: turno encerrado durante o processamento.');
            }
            if (!participante || Number(participante.saldo) < valorApostaOriginal) {
                throw new Error('Saldo insuficiente para dobrar a aposta.');
            }

            const okDebito = await partRepo.debitarSaldo(parId, valorApostaOriginal);
            if (!okDebito) {
                throw new Error('Saldo insuficiente para dobrar a aposta.');
            }
            debitado = true;

            if (!turnoAindaValido()) {
                turnoEncerrado = true;
                await reverterDobroSeNecessario();
                throw new Error('Ação não permitida: rodada encerrada durante o processamento.');
            }

            const totalDobrado = round2(valorApostaOriginal * 2);
            const apostaAtualizada = await apostaRepo.somarValor(parId, rodId, valorApostaOriginal);
            if (!apostaAtualizada) {
                await reverterDobroSeNecessario();
                throw new Error('Não foi possível registrar o dobro da aposta.');
            }
            apostaSomada = true;

            if (!turnoAindaValido()) {
                turnoEncerrado = true;
                await reverterDobroSeNecessario();
                throw new Error('Ação não permitida: rodada encerrada durante o processamento.');
            }

            const [novaCarta] = await DeckService.comprarCartas(deckId, 1);
            if (!turnoAindaValido()) {
                turnoEncerrado = true;
                await reverterDobroSeNecessario();
                throw new Error('Ação não permitida: rodada encerrada durante o processamento.');
            }

            await cartaRepo.inserir(new Carta(
                0,
                novaCarta.codigo,
                novaCarta.imagem,
                0,
                'S',
                novaCarta.valor,
                novaCarta.naipe,
                parId,
                rodId
            ));
            cartaInserida = true;

            estado.apostas.set(parId, totalDobrado);

            const partAtualizado = await partRepo.buscarPorId(parId);
            const novoSaldo = partAtualizado
                ? Number(partAtualizado.saldo)
                : round2(Number(participante.saldo) - valorApostaOriginal);

            const jogadorNaLista = estado.jogadores.find((j) => j.id === parId);
            if (jogadorNaLista) {
                jogadorNaLista.saldo = novoSaldo;
            }
            if (usuId != null && Number.isFinite(novoSaldo)) {
                EconomiaService.definirFichas(usuId, novoSaldo);
            }

            const todasCartas = await cartaRepo.listarPorParticipante(rodId, parId);
            const pontuacaoInfo = DeckService.calcularPontos(todasCartas);
            const { soma, estourou } = pontuacaoInfo;

            await turnoRepo.atualizarPorParticipanteERodada(
                rodId,
                parId,
                soma,
                estourou ? 'Estourou' : 'Jogando'
            );

            if (!turnoAindaValido()) {
                turnoEncerrado = true;
                return;
            }

            turnoEncerrado = true;
            turnoAtual.podeDobrar = false;
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;

            io.to(`sala_${salId}`).emit('aposta_registrada', {
                rodId,
                parId,
                usuId,
                usuNome,
                valor: totalDobrado,
                novoSaldo,
                dobrada: true
            });

            io.to(`sala_${salId}`).emit('carta_distribuida', {
                rodId,
                parId,
                carta: {
                    codigo: novaCarta.codigo,
                    imagem: novaCarta.imagem,
                    valor: novaCarta.valor,
                    naipe: novaCarta.naipe,
                    visivel: 'S'
                },
                soma,
                estourou,
                pontuacaoInfo,
                podeDobrar: false
            });

            if (estourou) {
                estado.statusJogadores.set(parId, 'Estourou');
                io.to(`sala_${salId}`).emit('jogador_estourou', {
                    rodId,
                    parId,
                    usuNome,
                    soma,
                    pontuacaoInfo
                });
            } else {
                estado.statusJogadores.set(parId, soma === 21 ? '21!' : 'Dobrou');
                io.to(`sala_${salId}`).emit('jogador_stand', {
                    rodId,
                    parId,
                    usuNome,
                    motivo: 'dobrar'
                });
            }

            this.agendarTimer(
                estado,
                900,
                () => this.avancarParaProximoTurno(io, salId, proximoIndice),
                { expectedRoundNonce: roundNonceAtual, expectedTurnNonce: turnNonceAtual }
            );
        } catch (err) {
            await reverterDobroSeNecessario();
            if (!debitado && !turnoEncerrado && estado.fase === 'TURNOS' && estado.jogadorTurnoAtual === turnoAtual) {
                estado.faseExpiraEm = Date.now() + restanteMs;
                estado.tempoRestante = Math.ceil(restanteMs / 1000);
                this._agendarAutoStand(io, estado, {
                    rodId,
                    parId,
                    usuNome,
                    proximoIndice,
                    roundNonce: roundNonceAtual,
                    turnNonce: turnNonceAtual,
                    delayMs: restanteMs
                });
            }
            throw err;
        } finally {
            if (!debitado && !turnoEncerrado && estado.jogadorTurnoAtual === turnoAtual) {
                turnoAtual.bloqueado = false;
            }
        }
    }

    /**
     * Executa o turno automático do dealer (crupiê)
     */
    static async iniciarTurnoDealer(io, salId) {
        const estado = this.obterEstadoSala(salId);
        if (estado.processandoDealer || estado.fase === 'DEALER') {
            return;
        }
        estado.processandoDealer = true;

        try {
            if (estado.timer) {
                clearTimeout(estado.timer);
                estado.timer = null;
            }

            const rodId = estado.rodId;
            const deckId = estado.deckId;
            const nonce = estado.roundNonce;

            if (!rodId || salasEstado.get(estado.salId) !== estado) {
                return;
            }

            estado.fase = 'DEALER';
            estado.jogadorTurnoAtual = null;
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;

            const cartaRepo = new CartaRepository();
            const turnoRepo = new TurnoRepository();

            // 1. Revela a carta oculta do dealer
            await cartaRepo.revelarCartaDealer(rodId);
            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                return;
            }

            let cartasDealer = await cartaRepo.listarPorParticipante(rodId, null);
            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                return;
            }

            let dealerPontuacaoInfo = DeckService.calcularPontos(cartasDealer);
            let { soma, estourou, blackjack: dealerBlackjack } = dealerPontuacaoInfo;

            await turnoRepo.atualizarPorParticipanteERodada(
                rodId,
                null,
                soma,
                estourou ? 'Estourou' : 'Jogando'
            );

            if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                return;
            }

            io.to(`sala_${salId}`).emit('dealer_carta_revelada', {
                rodId,
                cartas: cartasDealer.map((c) => ({
                    codigo: c.codigo,
                    imagem: c.imagem,
                    valor: c.valor,
                    naipe: c.naipe,
                    visivel: 'S'
                })),
                soma,
                estourou,
                blackjack: dealerBlackjack,
                pontuacaoInfo: dealerPontuacaoInfo
            });

            // Verifica se todos os jogadores já estouraram para evitar compras extras desnecessárias
            let todosEstouraram = true;
            for (const jogador of estado.jogadores) {
                const status = estado.statusJogadores.get(jogador.id);
                if (status === 'Estourou') continue;
                const cartasJ = await cartaRepo.listarPorParticipante(rodId, jogador.id);
                if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                    return;
                }
                const calcJ = DeckService.calcularPontos(cartasJ);
                if (!calcJ.estourou) {
                    todosEstouraram = false;
                    break;
                }
            }

            if (!todosEstouraram) {
                // 2. Loop de compra do dealer (compra até atingir 17 ou mais)
                while (soma < 17 && cartasDealer.length < 15) {
                    await delay(650);
                    if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                        return;
                    }

                    const [novaCarta] = await DeckService.comprarCartas(deckId, 1);
                    if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                        return;
                    }

                    await cartaRepo.inserir(new Carta(
                        0,
                        novaCarta.codigo,
                        novaCarta.imagem,
                        0,
                        'S',
                        novaCarta.valor,
                        novaCarta.naipe,
                        null,
                        rodId
                    ));

                    cartasDealer = await cartaRepo.listarPorParticipante(rodId, null);
                    if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                        return;
                    }

                    dealerPontuacaoInfo = DeckService.calcularPontos(cartasDealer);
                    soma = dealerPontuacaoInfo.soma;
                    estourou = dealerPontuacaoInfo.estourou;
                    dealerBlackjack = dealerPontuacaoInfo.blackjack;

                    await turnoRepo.atualizarPorParticipanteERodada(
                        rodId,
                        null,
                        soma,
                        estourou ? 'Estourou' : 'Jogando'
                    );

                    io.to(`sala_${salId}`).emit('dealer_hit', {
                        rodId,
                        carta: {
                            codigo: novaCarta.codigo,
                            imagem: novaCarta.imagem,
                            valor: novaCarta.valor,
                            naipe: novaCarta.naipe,
                            visivel: 'S'
                        },
                        soma,
                        estourou,
                        pontuacaoInfo: dealerPontuacaoInfo
                    });
                }

                await delay(650);
                if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce || estado.rodId !== rodId) {
                    return;
                }
            }

            await this.apurarResultados(io, salId, soma, estourou, dealerBlackjack, dealerPontuacaoInfo);
        } finally {
            estado.processandoDealer = false;
        }
    }

    /**
     * Compara individualmente a pontuação de cada jogador contra o dealer e paga prêmios
     */
    static async apurarResultados(
        io,
        salId,
        somaDealer,
        dealerEstourou,
        dealerBlackjack = false,
        dealerPontuacaoInfo = null
    ) {
        const estado = this.obterEstadoSala(salId);
        const rodId = estado.rodId;
        const deckId = estado.deckId;
        const nonce = estado.roundNonce;

        if (!rodId) return;

        estado.fase = 'FINALIZADA';
        estado.jogadorTurnoAtual = null;

        const rodRepo = new RodadaRepository();
        const partRepo = new ParticipanteRepository();
        const turnoRepo = new TurnoRepository();
        const cartaRepo = new CartaRepository();
        const apostaRepo = new ApostaRepository();

        const resultados = [];

        // Finaliza a rodada no banco e libera baralho em memória
        await rodRepo.finalizar(rodId);
        if (deckId) {
            DeckService.liberarBaralho(deckId);
            estado.deckId = null;
        }

        const jogadoresSnapshot = [...estado.jogadores];

        for (const jogador of jogadoresSnapshot) {
            const parId = jogador.id;
            const apostaObj = await apostaRepo.buscarPorParticipanteERodada(parId, rodId);
            const valorAposta = round2(apostaObj ? Number(apostaObj.valor) : (estado.apostas.get(parId) || 0));

            const cartasJogador = await cartaRepo.listarPorParticipante(rodId, parId);
            const { soma: somaJogador, estourou: jogadorEstourou, blackjack: jogadorBlackjack } =
                DeckService.calcularPontos(cartasJogador);

            let statusTurno = 'Perdeu';
            let resultadoTipo = 'derrota';
            let valorPremio = 0;
            let lucroLiquido = round2(-valorAposta);
            let mensagem = '';

            if (jogadorEstourou) {
                statusTurno = 'Estourou';
                resultadoTipo = 'estourou';
                valorPremio = 0;
                lucroLiquido = round2(-valorAposta);
                mensagem = 'Estourou (Ultrapassou 21)';
            } else if (jogadorBlackjack && dealerBlackjack) {
                statusTurno = 'Ganhou';
                resultadoTipo = 'empate';
                valorPremio = round2(valorAposta);
                lucroLiquido = 0;
                mensagem = 'Empate (Ambos com Blackjack Natural)';
            } else if (jogadorBlackjack && !dealerBlackjack) {
                statusTurno = 'Ganhou';
                resultadoTipo = 'blackjack';
                valorPremio = round2(valorAposta * 2.5);
                lucroLiquido = round2(valorAposta * 1.5);
                mensagem = 'BLACKJACK NATURAL! (Pagamento 3:2)';
            } else if (dealerBlackjack && !jogadorBlackjack) {
                statusTurno = 'Perdeu';
                resultadoTipo = 'derrota';
                valorPremio = 0;
                lucroLiquido = round2(-valorAposta);
                mensagem = 'Derrota (Dealer possui Blackjack Natural)';
            } else if (dealerEstourou) {
                statusTurno = 'Ganhou';
                resultadoTipo = 'vitoria';
                valorPremio = round2(valorAposta * 2.0);
                lucroLiquido = round2(valorAposta);
                mensagem = 'Dealer estourou! Você venceu (1:1)';
            } else if (somaJogador > somaDealer) {
                statusTurno = 'Ganhou';
                resultadoTipo = 'vitoria';
                valorPremio = round2(valorAposta * 2.0);
                lucroLiquido = round2(valorAposta);
                mensagem = `Vitória! (${somaJogador} contra ${somaDealer} do Dealer)`;
            } else if (somaJogador === somaDealer) {
                statusTurno = 'Ganhou';
                resultadoTipo = 'empate';
                valorPremio = round2(valorAposta);
                lucroLiquido = 0;
                mensagem = `Empate em ${somaJogador}! Aposta devolvida`;
            } else {
                statusTurno = 'Perdeu';
                resultadoTipo = 'derrota';
                valorPremio = 0;
                lucroLiquido = round2(-valorAposta);
                mensagem = `Derrota (${somaJogador} contra ${somaDealer} do Dealer)`;
            }

            // Atualiza status no banco preservando ENUM original de banco.sql
            await turnoRepo.atualizarPorParticipanteERodada(rodId, parId, somaJogador, statusTurno);

            if (resultadoTipo === 'blackjack') {
                estado.statusJogadores.set(parId, 'Blackjack!');
            } else if (resultadoTipo === 'empate') {
                estado.statusJogadores.set(parId, 'Empate');
            } else {
                estado.statusJogadores.set(parId, statusTurno);
            }

            // Credita prêmio se houver
            if (valorPremio > 0) {
                await partRepo.creditarSaldo(parId, valorPremio);
            }

            const partAtualizado = await partRepo.buscarPorId(parId);
            const saldoFinal = partAtualizado ? Number(partAtualizado.saldo) : Number(jogador.saldo);
            jogador.saldo = saldoFinal;
            if (jogador.usuId != null && Number.isFinite(saldoFinal)) {
                EconomiaService.definirFichas(jogador.usuId, saldoFinal);
            }

            let moeda21Ganha = 0;
            if (somaJogador === 21 && !jogadorEstourou && jogador.usuId != null) {
                const resMoeda = EconomiaService.concederMoeda21PorRodada(jogador.usuId, rodId);
                moeda21Ganha = resMoeda.concedida ? 1 : 0;
            }
            const totalMoedas21 = jogador.usuId != null ? EconomiaService.obterMoedas21(jogador.usuId) : 0;

            resultados.push({
                parId,
                usuId: jogador.usuId,
                usuNome: jogador.usuNome,
                aposta: valorAposta,
                soma: somaJogador,
                status: statusTurno,
                resultadoTipo,
                premio: valorPremio,
                lucroLiquido,
                saldoFinal,
                moeda21Ganha,
                totalMoedas21,
                mensagem
            });
        }

        if (salasEstado.get(estado.salId) !== estado || estado.roundNonce !== nonce) {
            return;
        }

        const metaSala = SalaMetaService.incrementarRodada(salId);
        const { maxRodadas, rodadasRealizadas, limiteRodadasAtingido } = metaSala;

        estado.prontosProximaRodada.clear();
        if (limiteRodadasAtingido) {
            estado.tempoRestante = 0;
            estado.faseExpiraEm = null;
        } else {
            estado.tempoRestante = 5;
            estado.faseExpiraEm = Date.now() + 5000;
        }

        const resultadoPayload = {
            rodId,
            somaDealer,
            dealerEstourou,
            dealerBlackjack: Boolean(dealerBlackjack),
            dealerPontuacaoInfo: dealerPontuacaoInfo || {
                soma: somaDealer,
                somaMinima: somaDealer,
                isSoft: false,
                estourou: Boolean(dealerEstourou),
                blackjack: Boolean(dealerBlackjack),
                temOculta: false
            },
            tempoProximaRodada: limiteRodadasAtingido ? 0 : 5,
            deadlineMs: limiteRodadasAtingido ? null : estado.faseExpiraEm,
            maxRodadas,
            rodadasRealizadas,
            limiteRodadasAtingido,
            resultados
        };
        estado.ultimoResultado = resultadoPayload;

        io.to(`sala_${salId}`).emit('rodada_finalizada', resultadoPayload);

        if (limiteRodadasAtingido) {
            const encerramentoMsRaw = Number(process.env.SALA_LIMITE_ENCERRAMENTO_MS ?? 3500);
            const encerramentoMs = Number.isFinite(encerramentoMsRaw) && encerramentoMsRaw >= 0
                ? encerramentoMsRaw
                : 3500;
            const mensagemEncerramento = `Sala encerrada: o limite de ${maxRodadas} rodadas foi atingido.`;

            this.agendarTimer(
                estado,
                encerramentoMs,
                async () => {
                    this.resetarEstadoSala(salId);
                    SalaMetaService.removerSala(salId);
                    try {
                        const salaRepo = new SalaRepository();
                        await salaRepo.fecharERemover(salId);
                    } catch (errRemover) {
                        console.error(`[BlackjackManager] Erro ao remover sala #${salId} após limite de rodadas:`, errRemover.message);
                    }

                    if (io) {
                        const roomName = `sala_${salId}`;
                        io.to(roomName).emit('sala_encerrada', {
                            salId: Number(salId),
                            motivo: 'limite_rodadas',
                            maxRodadas,
                            rodadasRealizadas,
                            limiteRodadasAtingido: true,
                            mensagem: mensagemEncerramento
                        });
                        if (typeof io.in === 'function') {
                            const roomRef = io.in(roomName);
                            if (roomRef && typeof roomRef.socketsLeave === 'function') {
                                roomRef.socketsLeave(roomName);
                            }
                        }
                    }
                },
                { expectedRoundNonce: nonce }
            );
            return;
        }

        // Agenda a próxima rodada após 5 segundos
        this.agendarTimer(
            estado,
            5000,
            async () => {
                if (estado.fase !== 'FINALIZADA') return;

                const clientesConectados = io?.sockets?.adapter?.rooms?.get(`sala_${salId}`)?.size ?? 0;
                if (clientesConectados === 0) {
                    estado.fase = 'AGUARDANDO_JOGADORES';
                    estado.rodId = null;
                    estado.faseExpiraEm = null;
                    estado.tempoRestante = 0;
                    return;
                }

                const participantes = await partRepo.listarAtivosPorSala(salId);
                const comSaldo = participantes.filter((p) => Number(p.saldo) >= 10);
                if (comSaldo.length > 0) {
                    await this.iniciarFaseApostas(io, salId);
                } else {
                    estado.fase = 'AGUARDANDO_JOGADORES';
                    estado.rodId = null;
                    estado.faseExpiraEm = null;
                    estado.tempoRestante = 0;
                    io.to(`sala_${salId}`).emit('estado_jogo', {
                        fase: 'AGUARDANDO_JOGADORES',
                        mensagem: 'Nenhum jogador na mesa possui saldo maior que R$ 10,00.',
                        rodId: null
                    });
                }
            },
            { expectedRoundNonce: nonce }
        );
    }

    /**
     * Permite ao(s) jogador(es) antecipar a próxima rodada durante FINALIZADA
     */
    static async solicitarProximaRodada(io, salId, usuId) {
        this.registrarMovimentacao(salId);
        const estado = this.obterEstadoSala(salId);
        if (estado.fase !== 'FINALIZADA') {
            return;
        }
        if (SalaMetaService.obterMetaSala(salId).limiteRodadasAtingido) {
            return;
        }

        const partRepo = new ParticipanteRepository();
        const participante = await partRepo.buscarAtivoPorUsuarioESala(usuId, salId);
        if (!participante) {
            return;
        }

        estado.prontosProximaRodada.add(usuId);

        const participantes = await partRepo.listarAtivosPorSala(salId);
        if (estado.fase !== 'FINALIZADA') {
            return;
        }

        const elegiveis = participantes.filter((p) => Number(p.saldo) >= 10);
        if (elegiveis.length === 0) {
            if (estado.timer) {
                clearTimeout(estado.timer);
                estado.timer = null;
            }
            estado.fase = 'AGUARDANDO_JOGADORES';
            estado.rodId = null;
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;
            io.to(`sala_${salId}`).emit('estado_jogo', {
                fase: 'AGUARDANDO_JOGADORES',
                mensagem: 'Nenhum jogador na mesa possui saldo maior que R$ 10,00.',
                rodId: null
            });
            return;
        }

        const prontosCount = elegiveis.filter((p) => estado.prontosProximaRodada.has(p.usuId)).length;
        if (elegiveis.length <= 1 || prontosCount === elegiveis.length) {
            if (estado.timer) {
                clearTimeout(estado.timer);
                estado.timer = null;
            }
            estado.faseExpiraEm = null;
            estado.tempoRestante = 0;
            await this.iniciarFaseApostas(io, salId);
        } else {
            io.to(`sala_${salId}`).emit('mensagem_mesa', {
                tipo: 'info',
                texto: `${prontosCount}/${elegiveis.length} jogadores prontos para a próxima rodada...`,
                rodId: estado.rodId
            });
        }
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
            const aposta = round2(estado.apostas.get(p.id) || 0);
            const pontuacaoInfo = DeckService.calcularPontos(cartas, false);
            const pontuacao = cartas.length > 0 ? pontuacaoInfo.soma : (turno ? turno.somaCartas : 0);

            const statusRico =
                estado.statusJogadores.get(p.id) ||
                (aposta > 0 && estado.fase === 'APOSTAS'
                    ? 'Apostou'
                    : (turno ? turno.status : 'Aguardando'));

            const ehTurnoAtual =
                estado.fase === 'TURNOS' &&
                estado.jogadorTurnoAtual &&
                estado.jogadorTurnoAtual.parId === p.id &&
                !estado.jogadorTurnoAtual.bloqueado;

            const podeDobrar = Boolean(
                ehTurnoAtual &&
                cartas.length === 2 &&
                aposta > 0 &&
                Number(p.saldo) >= aposta
            );

            if (ehTurnoAtual) {
                estado.jogadorTurnoAtual.podeDobrar = podeDobrar;
            }

            dadosMesa.push({
                parId: p.id,
                usuId: p.usuId,
                usuNome: p.usuNome,
                saldo: Number(p.saldo),
                ordem: p.ordem,
                aposta,
                cartas: cartas.map((c) => ({
                    codigo: c.codigo,
                    imagem: c.imagem,
                    valor: c.valor,
                    naipe: c.naipe,
                    visivel: c.visivel
                })),
                pontuacao,
                pontuacaoInfo,
                status: statusRico,
                podeDobrar,
                totalMoedas21: p.usuId != null ? EconomiaService.obterMoedas21(p.usuId) : 0
            });
        }

        let cartasDealer = [];
        let pontuacaoDealer = 0;
        let dealerPontuacaoInfo = DeckService.calcularPontos([], false);

        if (estado.rodId) {
            const cDealer = await cartaRepo.listarPorParticipante(estado.rodId, null);
            cartasDealer = cDealer.map((c) => ({
                codigo: c.visivel === 'S' ? c.codigo : 'CARD_BACK',
                imagem: c.visivel === 'S' ? c.imagem : 'https://deckofcardsapi.com/static/img/back.png',
                valor: c.visivel === 'S' ? c.valor : 0,
                ...(c.visivel === 'S' && c.naipe ? { naipe: c.naipe } : {}),
                visivel: c.visivel
            }));

            // Computa apenas as cartas visíveis sem vazar a carta oculta
            const temOculta = cDealer.some((c) => c.visivel !== 'S');
            const visiveis = cDealer.filter((c) => c.visivel === 'S');
            dealerPontuacaoInfo = DeckService.calcularPontos(visiveis, temOculta);
            pontuacaoDealer = dealerPontuacaoInfo.soma;
        }

        const tempoRestante = estado.faseExpiraEm
            ? Math.max(0, Math.ceil((estado.faseExpiraEm - Date.now()) / 1000))
            : 0;

        const jogadorTurnoPublico = estado.jogadorTurnoAtual
            ? {
                indice: estado.jogadorTurnoAtual.indice,
                parId: estado.jogadorTurnoAtual.parId,
                usuId: estado.jogadorTurnoAtual.usuId,
                usuNome: estado.jogadorTurnoAtual.usuNome,
                podeDobrar: Boolean(estado.jogadorTurnoAtual.podeDobrar)
            }
            : null;

        const metaSala = SalaMetaService.obterMetaSala(salId);

        io.to(`sala_${salId}`).emit('sincronizar_mesa', {
            salId: Number(salId),
            rodId: estado.rodId,
            fase: estado.fase,
            tempoRestante,
            faseExpiraEm: estado.faseExpiraEm,
            deadlineMs: estado.faseExpiraEm,
            maxRodadas: metaSala.maxRodadas,
            rodadasRealizadas: metaSala.rodadasRealizadas,
            maxJogadores: metaSala.maxJogadores,
            limiteRodadasAtingido: metaSala.limiteRodadasAtingido,
            dealer: {
                cartas: cartasDealer,
                pontuacao: pontuacaoDealer,
                pontuacaoInfo: dealerPontuacaoInfo
            },
            jogadores: dadosMesa,
            jogadorTurnoAtual: jogadorTurnoPublico,
            ultimoResultado: estado.fase === 'FINALIZADA' ? estado.ultimoResultado : null
        });
    }
}
