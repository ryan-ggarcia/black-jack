import jwt from 'jsonwebtoken';
import BlackjackManager from './blackjackManager.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import SalaRepository from '../repositories/SalaRepository.js';
import SalaExpirationService from '../services/salaExpirationService.js';
import SalaMetaService from '../services/salaMetaService.js';
import EconomiaService from '../services/economiaService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';
const disconnectGraceTimers = new Map();

function limparGraceTimer(salId, usuId) {
    if (!salId || !usuId) return;
    const chave = `${Number(salId)}:${Number(usuId)}`;
    const timerExistente = disconnectGraceTimers.get(chave);
    if (timerExistente) {
        clearTimeout(timerExistente);
        disconnectGraceTimers.delete(chave);
    }
}

export default function jogoSocket(io) {
    // Middleware de autenticação de Socket via JWT no handshake
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token || socket.handshake.query?.token;
        if (!token) {
            return next(new Error('Autenticação necessária'));
        }

        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            socket.usuario = decoded;
            next();
        } catch (err) {
            next(new Error('Token inválido'));
        }
    });

    io.on('connection', (socket) => {
        console.log(`[Socket] Usuário conectado: ${socket.usuario.nome} (${socket.usuario.id})`);

        // Entrar em uma sala de jogo
        socket.on('entrar_sala', async (payload = {}) => {
            try {
                const { salId } = payload || {};
                const idSala = Number(salId);
                if (!Number.isInteger(idSala) || idSala <= 0) return;

                await SalaExpirationService.fecharSalasExpiradas(io);

                const salaRepo = new SalaRepository();
                const salaExistente = await salaRepo.buscarPorId(idSala);
                if (!salaExistente) {
                    socket.emit('sala_encerrada', {
                        salId: idSala,
                        motivo: 'nao_encontrada',
                        mensagem: 'Sala não encontrada ou fechada automaticamente após 12h sem movimentação.'
                    });
                    return;
                }

                const partRepo = new ParticipanteRepository();
                const metaSala = SalaMetaService.obterMetaSala(idSala);
                const jaParticipa = await partRepo.buscarAtivoPorUsuarioESala(socket.usuario.id, idSala);
                if (!jaParticipa) {
                    const ativosNaSala = await partRepo.listarAtivosPorSala(idSala);
                    if (ativosNaSala.length >= metaSala.maxJogadores) {
                        socket.emit('sala_encerrada', {
                            salId: idSala,
                            motivo: 'sala_lotada',
                            mensagem: `Esta sala atingiu o limite máximo de ${metaSala.maxJogadores} ${metaSala.maxJogadores === 1 ? 'jogador' : 'jogadores'}.`
                        });
                        return;
                    }
                }

                if (socket.salIdAtual && Number(socket.salIdAtual) !== idSala) {
                    socket.leave(`sala_${socket.salIdAtual}`);
                    BlackjackManager.removerConexaoSala(socket.salIdAtual, socket.usuario.id, socket.id);
                }

                limparGraceTimer(idSala, socket.usuario.id);

                const salaRoom = `sala_${idSala}`;
                socket.join(salaRoom);
                socket.salIdAtual = idSala;
                BlackjackManager.registrarConexaoSala(idSala, socket.usuario.id, socket.id);

                const saldoInicial = EconomiaService.obterFichas(socket.usuario.id);
                // Garante que o participante está registrado como ativo
                await partRepo.entrar(idSala, socket.usuario.id, saldoInicial);
                BlackjackManager.registrarMovimentacao(idSala);

                console.log(`[Socket] ${socket.usuario.nome} entrou na ${salaRoom}`);

                // Sincroniza a mesa com todos na sala
                await BlackjackManager.emitirEstadoMesa(io, idSala);

                // Dispara início de jogo se necessário
                await BlackjackManager.jogadorEntrou(io, idSala);
            } catch (err) {
                console.error('[Socket entrar_sala erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Fazer aposta na rodada
        socket.on('apostar', async (payload = {}) => {
            try {
                const { salId, valor } = payload || {};
                const idSala = salId ?? socket.salIdAtual;
                limparGraceTimer(idSala, socket.usuario.id);
                await BlackjackManager.registrarAposta(io, idSala, socket.usuario.id, valor);
            } catch (err) {
                console.error('[Socket apostar erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Pedir carta (HIT)
        socket.on('pedir_carta', async (payload = {}) => {
            try {
                const { salId } = payload || {};
                const idSala = salId ?? socket.salIdAtual;
                limparGraceTimer(idSala, socket.usuario.id);
                await BlackjackManager.pedirCarta(io, idSala, socket.usuario.id);
            } catch (err) {
                console.error('[Socket pedir_carta erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Parar turno (STAND)
        socket.on('parar', async (payload = {}) => {
            try {
                const { salId } = payload || {};
                const idSala = salId ?? socket.salIdAtual;
                limparGraceTimer(idSala, socket.usuario.id);
                await BlackjackManager.pararTurno(io, idSala, socket.usuario.id, 'manual');
            } catch (err) {
                console.error('[Socket parar erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Dobrar aposta (DOUBLE DOWN)
        socket.on('dobrar', async (payload = {}) => {
            try {
                const { salId } = payload || {};
                const idSala = salId ?? socket.salIdAtual;
                limparGraceTimer(idSala, socket.usuario.id);
                await BlackjackManager.dobrarAposta(io, idSala, socket.usuario.id);
            } catch (err) {
                console.error('[Socket dobrar erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Antecipar próxima rodada quando em FINALIZADA
        socket.on('proxima_rodada', async (payload = {}) => {
            try {
                const { salId } = payload || {};
                const idSala = salId ?? socket.salIdAtual;
                limparGraceTimer(idSala, socket.usuario.id);
                await BlackjackManager.solicitarProximaRodada(io, idSala, socket.usuario.id);
            } catch (err) {
                console.error('[Socket proxima_rodada erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Sair da sala
        socket.on('sair_sala', async (payload = {}, ack) => {
            const callback = typeof payload === 'function' ? payload : ack;
            const dados = payload && typeof payload === 'object' ? payload : {};
            try {
                const { salId } = dados;
                const idSala = Number(salId || socket.salIdAtual);
                if (!Number.isInteger(idSala) || idSala <= 0) {
                    if (typeof callback === 'function') callback({ sucesso: true });
                    return;
                }

                limparGraceTimer(idSala, socket.usuario.id);

                socket.leave(`sala_${idSala}`);
                BlackjackManager.removerConexaoSala(idSala, socket.usuario.id, socket.id);
                if (Number(socket.salIdAtual) === idSala) {
                    socket.salIdAtual = null;
                }

                const temEstadoMemoria = BlackjackManager.possuiEstadoSala(idSala);
                const salaRepo = new SalaRepository();
                const salaNoBanco = await salaRepo.buscarPorId(idSala);
                if (!temEstadoMemoria && !salaNoBanco) {
                    if (typeof callback === 'function') callback({ sucesso: true });
                    return;
                }

                const partRepo = new ParticipanteRepository();
                await partRepo.sairPorUsuarioESala(socket.usuario.id, idSala);
                BlackjackManager.registrarMovimentacao(idSala);

                await BlackjackManager.jogadorSaiu(io, idSala, socket.usuario.id);
                if (typeof callback === 'function') callback({ sucesso: true });
            } catch (err) {
                console.error('[Socket sair_sala erro]:', err.message);
                if (typeof callback === 'function') callback({ sucesso: false, mensagem: err.message });
            }
        });

        // Desconexão do cliente com verificação de múltiplas abas e grace period de 3s
        socket.on('disconnect', async () => {
            console.log(`[Socket] Usuário desconectado: ${socket.usuario.nome}`);
            const salId = socket.salIdAtual;
            const usuId = socket.usuario?.id;
            if (!salId || !usuId) return;

            BlackjackManager.removerConexaoSala(salId, usuId, socket.id);

            try {
                const roomName = `sala_${salId}`;
                const socketsNaSala = await io.in(roomName).fetchSockets();
                const temOutraAba = socketsNaSala.some(
                    (s) => s.id !== socket.id && s.usuario?.id === usuId
                );

                if (temOutraAba) {
                    return;
                }

                limparGraceTimer(salId, usuId);

                const chave = `${Number(salId)}:${Number(usuId)}`;
                const timer = setTimeout(async () => {
                    disconnectGraceTimers.delete(chave);
                    try {
                        const socketsAtual = await io.in(roomName).fetchSockets();
                        const reconectou = socketsAtual.some((s) => s.usuario?.id === usuId);
                        if (reconectou) return;

                        const estado = BlackjackManager.obterEstadoSala(salId);
                        if (
                            estado.fase === 'TURNOS' &&
                            estado.jogadorTurnoAtual &&
                            estado.jogadorTurnoAtual.usuId === usuId &&
                            !estado.jogadorTurnoAtual.bloqueado
                        ) {
                            await BlackjackManager.pararTurno(io, salId, usuId, 'desconexao');
                        }
                    } catch (e) {
                        // Ignora se a mesa já tiver encerrado ou turno já tiver avançado
                    }
                }, 3000);

                if (typeof timer.unref === 'function') {
                    timer.unref();
                }
                disconnectGraceTimers.set(chave, timer);
            } catch (e) {
                // Ignora se a mesa já tiver encerrado
            }
        });
    });
}
