import EconomiaService from '../services/economiaService.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import BlackjackManager from '../sockets/blackjackManager.js';

export default class EconomiaController {
    static async obter(req, res, next) {
        try {
            const usuId = req.usuario.id;
            const economia = EconomiaService.obterEconomia(usuId);

            return res.status(200).json({
                sucesso: true,
                economia
            });
        } catch (err) {
            next(err);
        }
    }

    static async resgatar(req, res, next) {
        try {
            const usuId = req.usuario.id;
            const io = req.app?.get('io') || null;
            const partRepo = new ParticipanteRepository();

            const resultado = await EconomiaService.resgatarFichas(usuId, Date.now(), {
                posProcessar: async (valorDelta) => {
                    await partRepo.creditarSaldoAtivoPorUsuario(usuId, valorDelta);
                }
            });

            if (!resultado.sucesso) {
                return res.status(resultado.statusCode || 429).json({
                    sucesso: false,
                    mensagem: resultado.mensagem,
                    proximoResgateEm: resultado.proximoResgateEm,
                    restanteMs: resultado.restanteMs,
                    economia: resultado.economia
                });
            }

            await BlackjackManager.sincronizarSaldoUsuarioEmSalas(io, usuId, resultado.valorResgatado);

            return res.status(200).json({
                sucesso: true,
                mensagem: resultado.mensagem,
                valorResgatado: resultado.valorResgatado,
                proximoResgateEm: resultado.proximoResgateEm,
                restanteMs: resultado.restanteMs,
                economia: resultado.economia
            });
        } catch (err) {
            next(err);
        }
    }

    static async comprar(req, res, next) {
        try {
            const usuId = req.usuario.id;
            const { pacoteId } = req.body || {};
            const io = req.app?.get('io') || null;
            const partRepo = new ParticipanteRepository();

            const resultado = await EconomiaService.comprarPacote(usuId, pacoteId, Date.now(), {
                posProcessar: async (fichasCreditadas) => {
                    await partRepo.creditarSaldoAtivoPorUsuario(usuId, fichasCreditadas);
                }
            });

            if (!resultado.sucesso) {
                const body = {
                    sucesso: false,
                    mensagem: resultado.mensagem
                };
                if (resultado.economia) {
                    body.economia = resultado.economia;
                }
                return res.status(resultado.statusCode || 400).json(body);
            }

            await BlackjackManager.sincronizarSaldoUsuarioEmSalas(io, usuId, resultado.compra.fichasCreditadas);

            return res.status(200).json({
                sucesso: true,
                mensagem: resultado.mensagem,
                compra: resultado.compra,
                economia: resultado.economia
            });
        } catch (err) {
            next(err);
        }
    }
}
