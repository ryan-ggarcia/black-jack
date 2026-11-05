import jwt from 'jsonwebtoken';
import BlackjackManager from './blackjackManager.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';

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
        socket.on('entrar_sala', async ({ salId }) => {
            try {
                if (!salId) return;
                const salaRoom = `sala_${salId}`;
                socket.join(salaRoom);
                socket.salIdAtual = salId;

                const partRepo = new ParticipanteRepository();
                // Garante que o participante está registrado como ativo
                await partRepo.entrar(salId, socket.usuario.id);

                console.log(`[Socket] ${socket.usuario.nome} entrou na ${salaRoom}`);

                // Sincroniza a mesa com todos na sala
                await BlackjackManager.emitirEstadoMesa(io, salId);

                // Dispara início de jogo se necessário
                await BlackjackManager.jogadorEntrou(io, salId);
            } catch (err) {
                console.error('[Socket entrar_sala erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Fazer aposta na rodada
        socket.on('apostar', async ({ salId, valor }) => {
            try {
                await BlackjackManager.registrarAposta(io, salId, socket.usuario.id, valor);
            } catch (err) {
                console.error('[Socket apostar erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Pedir carta (HIT)
        socket.on('pedir_carta', async ({ salId }) => {
            try {
                await BlackjackManager.pedirCarta(io, salId, socket.usuario.id);
            } catch (err) {
                console.error('[Socket pedir_carta erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Parar turno (STAND)
        socket.on('parar', async ({ salId }) => {
            try {
                await BlackjackManager.pararTurno(io, salId, socket.usuario.id);
            } catch (err) {
                console.error('[Socket parar erro]:', err.message);
                socket.emit('erro_jogo', { mensagem: err.message });
            }
        });

        // Sair da sala
        socket.on('sair_sala', async ({ salId }) => {
            try {
                const idSala = salId || socket.salIdAtual;
                if (!idSala) return;

                const partRepo = new ParticipanteRepository();
                await partRepo.sairPorUsuarioESala(socket.usuario.id, idSala);

                socket.leave(`sala_${idSala}`);
                socket.salIdAtual = null;

                await BlackjackManager.emitirEstadoMesa(io, idSala);
            } catch (err) {
                console.error('[Socket sair_sala erro]:', err.message);
            }
        });

        // Desconexão do cliente
        socket.on('disconnect', async () => {
            console.log(`[Socket] Usuário desconectado: ${socket.usuario.nome}`);
            if (socket.salIdAtual) {
                try {
                    const estado = BlackjackManager.obterEstadoSala(socket.salIdAtual);
                    // Se era a vez deste jogador, executa auto-stand para não travar a mesa
                    if (estado.jogadorTurnoAtual && estado.jogadorTurnoAtual.usuId === socket.usuario.id) {
                        await BlackjackManager.pararTurno(io, socket.salIdAtual, socket.usuario.id);
                    }
                } catch (e) {
                    // Ignora se a mesa já tiver encerrado
                }
            }
        });
    });
}
