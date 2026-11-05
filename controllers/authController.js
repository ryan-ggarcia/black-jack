import jwt from 'jsonwebtoken';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import Usuario from '../entities/Usuario.js';
import { hashSenha, verificarSenha } from '../utils/security.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';

export default class AuthController {
    static async registrar(req, res, next) {
        try {
            const { nome, email, senha } = req.body;

            if (!nome || !email || !senha) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'Nome, e-mail e senha são obrigatórios.'
                });
            }

            if (senha.length < 6) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'A senha deve ter no mínimo 6 caracteres.'
                });
            }

            const repo = new UsuarioRepository();
            const usuarioExistente = await repo.buscarPorEmail(email);

            if (usuarioExistente) {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Já existe um usuário cadastrado com este e-mail.'
                });
            }

            const senhaHash = hashSenha(senha);
            const novoUsuario = new Usuario(0, nome.trim(), email.trim().toLowerCase(), senhaHash);
            const usuarioCriado = await repo.criar(novoUsuario);

            const token = jwt.sign(
                { id: usuarioCriado.id, nome: usuarioCriado.nome, email: usuarioCriado.email },
                JWT_SECRET,
                { expiresIn: '24h' }
            );

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Usuário registrado com sucesso.',
                token,
                usuario: usuarioCriado.toJSON(false)
            });
        } catch (err) {
            next(err);
        }
    }

    static async login(req, res, next) {
        try {
            const { email, senha } = req.body;

            if (!email || !senha) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'E-mail e senha são obrigatórios.'
                });
            }

            const repo = new UsuarioRepository();
            const usuario = await repo.buscarPorEmail(email.trim().toLowerCase());

            if (!usuario) {
                return res.status(401).json({
                    sucesso: false,
                    mensagem: 'Credenciais inválidas. Verifique seu e-mail e senha.'
                });
            }

            const senhaValida = verificarSenha(senha, usuario.senha);
            if (!senhaValida) {
                return res.status(401).json({
                    sucesso: false,
                    mensagem: 'Credenciais inválidas. Verifique seu e-mail e senha.'
                });
            }

            const token = jwt.sign(
                { id: usuario.id, nome: usuario.nome, email: usuario.email },
                JWT_SECRET,
                { expiresIn: '24h' }
            );

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Login realizado com sucesso.',
                token,
                usuario: usuario.toJSON(false)
            });
        } catch (err) {
            next(err);
        }
    }

    static async obterUsuarioLogado(req, res, next) {
        try {
            const repo = new UsuarioRepository();
            const usuario = await repo.buscarPorId(req.usuario.id);

            if (!usuario) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Usuário não encontrado.'
                });
            }

            return res.status(200).json({
                sucesso: true,
                usuario: usuario.toJSON(false)
            });
        } catch (err) {
            next(err);
        }
    }
}
