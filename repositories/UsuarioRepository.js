import Database from '../database/db.js';
import Usuario from '../entities/Usuario.js';

export default class UsuarioRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async criar(usuario) {
        const sql = `
            INSERT INTO tb_usuario (usu_nome, usu_email, usu_senha)
            VALUES (?, ?, ?)
        `;
        const valores = [usuario.nome, usuario.email, usuario.senha];
        const idInserido = await this.#db.ExecutaComandoLastInserted(sql, valores);
        usuario.id = idInserido;
        return usuario;
    }

    async buscarPorEmail(email) {
        const sql = `
            SELECT usu_id, usu_nome, usu_email, usu_senha
            FROM tb_usuario
            WHERE usu_email = ?
            LIMIT 1
        `;
        const resultados = await this.#db.ExecutaComando(sql, [email]);
        if (!resultados || resultados.length === 0) return null;

        const row = resultados[0];
        return new Usuario(row.usu_id, row.usu_nome, row.usu_email, row.usu_senha);
    }

    async buscarPorId(id) {
        const sql = `
            SELECT usu_id, usu_nome, usu_email, usu_senha
            FROM tb_usuario
            WHERE usu_id = ?
            LIMIT 1
        `;
        const resultados = await this.#db.ExecutaComando(sql, [id]);
        if (!resultados || resultados.length === 0) return null;

        const row = resultados[0];
        return new Usuario(row.usu_id, row.usu_nome, row.usu_email, row.usu_senha);
    }
}
