import SalaRepository from '../repositories/SalaRepository.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import Sala from '../entities/Sala.js';

export default class SalaController {
    static async criar(req, res, next) {
        try {
            const { nome } = req.body;
            const usuId = req.usuario.id;

            if (!nome || !nome.trim()) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'O nome da sala é obrigatório.'
                });
            }

            const salaRepo = new SalaRepository();
            const partRepo = new ParticipanteRepository();

            const novaSala = new Sala(0, nome.trim(), usuId);
            const salaCriada = await salaRepo.criar(novaSala);

            // O criador entra automaticamente como primeiro participante da sala
            const participante = await partRepo.entrar(salaCriada.id, usuId);

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Sala criada com sucesso.',
                sala: salaCriada.toJSON(),
                participante: participante.toJSON()
            });
        } catch (err) {
            next(err);
        }
    }

    static async listar(req, res, next) {
        try {
            const salaRepo = new SalaRepository();
            const salas = await salaRepo.listar();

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
            const { id } = req.params;
            const salaRepo = new SalaRepository();
            const partRepo = new ParticipanteRepository();

            const sala = await salaRepo.buscarPorId(id);
            if (!sala) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Sala não encontrada.'
                });
            }

            const participantes = await partRepo.listarAtivosPorSala(id);

            return res.status(200).json({
                sucesso: true,
                sala: sala.toJSON(),
                participantes: participantes.map((p) => p.toJSON())
            });
        } catch (err) {
            next(err);
        }
    }

    static async entrar(req, res, next) {
        try {
            const { id } = req.params;
            const usuId = req.usuario.id;

            const salaRepo = new SalaRepository();
            const partRepo = new ParticipanteRepository();

            const sala = await salaRepo.buscarPorId(id);
            if (!sala) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Sala não encontrada.'
                });
            }

            const participante = await partRepo.entrar(id, usuId);
            const participantes = await partRepo.listarAtivosPorSala(id);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Entrada na sala realizada com sucesso.',
                participante: participante.toJSON(),
                sala: sala.toJSON(),
                participantes: participantes.map((p) => p.toJSON())
            });
        } catch (err) {
            next(err);
        }
    }

    static async sair(req, res, next) {
        try {
            const { id } = req.params;
            const usuId = req.usuario.id;

            const partRepo = new ParticipanteRepository();
            await partRepo.sairPorUsuarioESala(usuId, id);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Você saiu da sala com sucesso.'
            });
        } catch (err) {
            next(err);
        }
    }
}
