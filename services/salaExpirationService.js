import SalaRepository from '../repositories/SalaRepository.js';
import BlackjackManager from '../sockets/blackjackManager.js';
import SalaMetaService from './salaMetaService.js';

const HORAS_PADRAO = 12;
const INTERVALO_VERIFICACAO_PADRAO_MS = 5 * 60 * 1000; // 5 minutos

export default class SalaExpirationService {
    static #intervalId = null;
    static #verificando = false;

    static obterLimiteHoras() {
        const horas = Number(process.env.SALA_EXPIRACAO_HORAS);
        return Number.isFinite(horas) && horas > 0 ? horas : HORAS_PADRAO;
    }

    static obterLimiteSegundos() {
        return Math.max(1, Math.round(this.obterLimiteHoras() * 3600));
    }

    static obterLimiteMs() {
        return this.obterLimiteSegundos() * 1000;
    }

    /**
     * Verifica e fecha automaticamente salas com 12 horas (ou SALA_EXPIRACAO_HORAS) sem movimentação.
     */
    static async fecharSalasExpiradas(io = null) {
        if (this.#verificando) return [];
        this.#verificando = true;

        const fechadas = [];
        try {
            const limiteSegundos = this.obterLimiteSegundos();
            const limiteMs = this.obterLimiteMs();
            const limiteHoras = this.obterLimiteHoras();

            const salaRepo = new SalaRepository();
            const candidatas = await salaRepo.listarInativas(limiteSegundos);

            const agora = Date.now();

            for (const sala of candidatas) {
                const salId = Number(sala.id);
                const ultimaMem = BlackjackManager.obterUltimaMovimentacao(salId);

                // Se houve ação em memória (aposta, hit, stand, criação/entrada) dentro da janela de 12h, preserva a sala
                if (ultimaMem && agora - ultimaMem < limiteMs) {
                    continue;
                }

                if (io) {
                    const roomName = `sala_${salId}`;
                    io.to(roomName).emit('sala_encerrada', {
                        salId,
                        motivo: 'inatividade',
                        mensagem: `Sala fechada automaticamente após ${limiteHoras}h sem movimentação.`
                    });
                    if (typeof io.in === 'function') {
                        io.in(roomName).socketsLeave(roomName);
                    }
                }

                BlackjackManager.resetarEstadoSala(salId);
                SalaMetaService.removerSala(salId);
                const removida = await salaRepo.fecharERemover(salId);

                if (removida) {
                    fechadas.push(sala);
                    console.log(
                        `[FIPP21] Sala #${salId} ("${sala.nome}") fechada automaticamente por inatividade (>= ${limiteHoras}h).`
                    );
                }
            }
        } catch (err) {
            console.error('[FIPP21] Erro ao verificar expiração de salas:', err.message);
        } finally {
            this.#verificando = false;
        }

        return fechadas;
    }

    /**
     * Inicia o monitoramento periódico em background para fechamento automático de salas inativas.
     */
    static iniciarMonitoramento(io = null) {
        this.pararMonitoramento();

        const intervaloCfg = Number(process.env.SALA_VERIFICACAO_INTERVALO_MS);
        const intervaloMs =
            Number.isFinite(intervaloCfg) && intervaloCfg >= 1000
                ? intervaloCfg
                : INTERVALO_VERIFICACAO_PADRAO_MS;

        // Varredura imediata na inicialização do servidor
        this.fecharSalasExpiradas(io);

        this.#intervalId = setInterval(() => {
            this.fecharSalasExpiradas(io);
        }, intervaloMs);

        if (typeof this.#intervalId.unref === 'function') {
            this.#intervalId.unref();
        }

        console.log(
            `[FIPP21] Monitoramento de expiração de salas ativo (limite: ${this.obterLimiteHoras()}h sem movimentação).`
        );
    }

    static pararMonitoramento() {
        if (this.#intervalId) {
            clearInterval(this.#intervalId);
            this.#intervalId = null;
        }
    }
}
