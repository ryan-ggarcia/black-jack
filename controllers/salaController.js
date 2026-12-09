import SalaRepository from '../repositories/SalaRepository.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import Sala from '../entities/Sala.js';
import SalaExpirationService from '../services/salaExpirationService.js';
import SalaMetaService from '../services/salaMetaService.js';
import EconomiaService from '../services/economiaService.js';
import BlackjackManager from '../sockets/blackjackManager.js';

function validarIdSala(id) {
    const idNum = Number(id);
    if (!Number.isInteger(idNum) || idNum <= 0) {
        return null;
    }
    return idNum;
}

async function obterSocketsConectadosSala(io, salId) {
    if (!io || typeof io.in !== 'function') return null;
    try {
        const room = io.in(`sala_${salId}`);
        if (!room || typeof room.fetchSockets !== 'function') return null;
        const sockets = await room.fetchSockets();
        if (!Array.isArray(sockets)) return null;
        const set = new Set();
        for (const s of sockets) {
            const uId = Number(s?.usuario?.id);
            if (Number.isInteger(uId) && uId > 0) {
                set.add(uId);
            }
        }
        return set;
    } catch {
        return null;
    }
}

async function enriquecerSalas(salas, usuIdLogado, io) {
    if (!Array.isArray(salas) || salas.length === 0) return [];

    const partRepo = new ParticipanteRepository();
    const salIds = salas.map((s) => s.id);
    const ativos = await partRepo.listarAtivosPorSalas(salIds);

    const porSala = new Map();
    for (const p of ativos) {
        const sId = Number(p.salId);
        if (!porSala.has(sId)) {
            porSala.set(sId, []);
        }
        porSala.get(sId).push(p);
    }

    const resultado = [];
    for (const s of salas) {
        const sId = Number(s.id);
        const meta = SalaMetaService.obterMetaSala(sId);
        const fase = BlackjackManager.obterFaseSala(sId);
        const socketsConectadosSet = await obterSocketsConectadosSala(io, sId);
        const participantesAtivos = porSala.get(sId) || [];

        const participantes = participantesAtivos.map((p) => {
            const presenca = BlackjackManager.obterPresencaParticipante(sId, p, socketsConectadosSet);
            return {
                parId: p.id,
                usuId: p.usuId,
                usuNome: p.usuNome,
                ordem: p.ordem,
                saldo: Number(p.saldo),
                jogandoAgora: presenca.jogandoAgora,
                statusPresenca: presenca.statusPresenca
            };
        });

        // Usa a lista enriquecida como fonte única de verdade para evitar divergência TOCTOU entre COUNT(*) e participantes
        const totalJogadores = participantes.length;
        resultado.push({
            id: s.id,
            nome: s.nome,
            usuId: s.usuId,
            criadorNome: s.criadorNome,
            totalJogadores,
            maxJogadores: meta.maxJogadores,
            lotada: totalJogadores >= meta.maxJogadores,
            maxRodadas: meta.maxRodadas,
            rodadasRealizadas: meta.rodadasRealizadas,
            fase,
            ehCriador: Number(s.usuId) === Number(usuIdLogado),
            usuarioParticipando: participantes.some((p) => Number(p.usuId) === Number(usuIdLogado)),
            participantes
        });
    }

    return resultado;
}

async function enriquecerParticipantesDetalhe(salId, participantes, io) {
    const socketsConectadosSet = await obterSocketsConectadosSala(io, salId);
    return participantes.map((p) => {
        const presenca = BlackjackManager.obterPresencaParticipante(salId, p, socketsConectadosSet);
        return {
            ...p.toJSON(),
            parId: p.id,
            jogandoAgora: presenca.jogandoAgora,
            statusPresenca: presenca.statusPresenca
        };
    });
}

export default class SalaController {
    static async criar(req, res, next) {
        try {
            const { nome } = req.body || {};
            const usuId = req.usuario.id;

            if (!nome || !String(nome).trim()) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'O nome da sala é obrigatório.'
                });
            }

            let maxRodadas = null;
            let maxJogadores = null;
            try {
                maxRodadas = SalaMetaService.validarMaxRodadas(req.body?.maxRodadas);
                maxJogadores = SalaMetaService.validarMaxJogadores(req.body?.maxJogadores);
            } catch (err) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: err.message
                });
            }

            const salaRepo = new SalaRepository();
            const partRepo = new ParticipanteRepository();

            const novaSala = new Sala(0, String(nome).trim(), usuId, req.usuario.nome || '');
            const salaCriada = await salaRepo.criar(novaSala);

            const meta = SalaMetaService.definirConfigSala(salaCriada.id, { maxRodadas, maxJogadores });
            BlackjackManager.obterEstadoSala(salaCriada.id);

            const saldoInicial = EconomiaService.obterFichas(usuId);
            const participante = await partRepo.entrar(salaCriada.id, usuId, saldoInicial);
            BlackjackManager.registrarMovimentacao(salaCriada.id);

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Sala criada com sucesso.',
                sala: {
                    ...salaCriada.toJSON(),
                    maxRodadas: meta.maxRodadas,
                    rodadasRealizadas: meta.rodadasRealizadas,
                    maxJogadores: meta.maxJogadores
                },
                participante: participante.toJSON()
            });
        } catch (err) {
            next(err);
        }
    }

    static async listar(req, res, next) {
        try {
            const io = req.app?.get('io');
            await SalaExpirationService.fecharSalasExpiradas(io);

            const salaRepo = new SalaRepository();
            const salasBrutas = await salaRepo.listar();
            const salas = await enriquecerSalas(salasBrutas, req.usuario.id, io);

            return res.status(200).json({
                sucesso: true,
                salas
            });
        } catch (err) {
            next(err);
        }
    }

    static async listarMinhas(req, res, next) {
        try {
            const io = req.app?.get('io');
            await SalaExpirationService.fecharSalasExpiradas(io);

            const usuId = req.usuario.id;
            const salaRepo = new SalaRepository();
            const salasBrutas = await salaRepo.listarMinhas(usuId);
            const salas = await enriquecerSalas(salasBrutas, usuId, io);

            return res.status(200).json({
                sucesso: true,
                salas
            });
        } catch (err) {
            next(err);
        }
    }

    static async obterPorId(req, res, next) {
        try {
            const idNum = validarIdSala(req.params.id);
            if (!idNum) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'Identificador de sala inválido.'
                });
            }

            const io = req.app?.get('io');
            await SalaExpirationService.fecharSalasExpiradas(io);

            const salaRepo = new SalaRepository();
            const partRepo = new ParticipanteRepository();

            const sala = await salaRepo.buscarPorId(idNum);
            if (!sala) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Sala não encontrada ou encerrada por inatividade.'
                });
            }

            const participantes = await partRepo.listarAtivosPorSala(idNum);
            const meta = SalaMetaService.obterMetaSala(idNum);
            const participantesEnriquecidos = await enriquecerParticipantesDetalhe(idNum, participantes, io);

            return res.status(200).json({
                sucesso: true,
                sala: {
                    ...sala.toJSON(),
                    totalJogadores: participantes.length,
                    maxRodadas: meta.maxRodadas,
                    rodadasRealizadas: meta.rodadasRealizadas,
                    maxJogadores: meta.maxJogadores,
                    lotada: participantes.length >= meta.maxJogadores,
                    fase: BlackjackManager.obterFaseSala(idNum)
                },
                participantes: participantesEnriquecidos
            });
        } catch (err) {
            next(err);
        }
    }

    static async entrar(req, res, next) {
        try {
            const idNum = validarIdSala(req.params.id);
            if (!idNum) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'Identificador de sala inválido.'
                });
            }

            const io = req.app?.get('io');
            await SalaExpirationService.fecharSalasExpiradas(io);

            const usuId = req.usuario.id;

            const salaRepo = new SalaRepository();
            const partRepo = new ParticipanteRepository();

            const sala = await salaRepo.buscarPorId(idNum);
            if (!sala) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Sala não encontrada ou encerrada por inatividade.'
                });
            }

            const meta = SalaMetaService.obterMetaSala(idNum);
            const jaParticipa = await partRepo.buscarAtivoPorUsuarioESala(usuId, idNum);
            if (!jaParticipa) {
                const ativosAtuais = await partRepo.listarAtivosPorSala(idNum);
                if (ativosAtuais.length >= meta.maxJogadores) {
                    return res.status(409).json({
                        sucesso: false,
                        mensagem: `Esta sala está lotada (limite de ${meta.maxJogadores} ${meta.maxJogadores === 1 ? 'jogador' : 'jogadores'} atingido).`
                    });
                }
            }

            const saldoInicial = EconomiaService.obterFichas(usuId);
            const participante = await partRepo.entrar(idNum, usuId, saldoInicial);
            BlackjackManager.registrarMovimentacao(idNum);
            const participantes = await partRepo.listarAtivosPorSala(idNum);
            const participantesEnriquecidos = await enriquecerParticipantesDetalhe(idNum, participantes, io);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Entrada na sala realizada com sucesso.',
                participante: participante.toJSON(),
                sala: {
                    ...sala.toJSON(),
                    totalJogadores: participantes.length,
                    maxRodadas: meta.maxRodadas,
                    rodadasRealizadas: meta.rodadasRealizadas,
                    maxJogadores: meta.maxJogadores,
                    lotada: participantes.length >= meta.maxJogadores,
                    fase: BlackjackManager.obterFaseSala(idNum)
                },
                participantes: participantesEnriquecidos
            });
        } catch (err) {
            next(err);
        }
    }

    static async sair(req, res, next) {
        try {
            const idNum = validarIdSala(req.params.id);
            if (!idNum) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'Identificador de sala inválido.'
                });
            }

            const usuId = req.usuario.id;

            const partRepo = new ParticipanteRepository();
            await partRepo.sairPorUsuarioESala(usuId, idNum);
            BlackjackManager.registrarMovimentacao(idNum);

            const io = req.app?.get('io');
            if (io) {
                await BlackjackManager.jogadorSaiu(io, idNum, usuId);
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Você saiu da sala com sucesso.'
            });
        } catch (err) {
            next(err);
        }
    }
}
