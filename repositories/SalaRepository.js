import Database from '../database/db.js';
import Sala from '../entities/Sala.js';

export default class SalaRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async criar(sala) {
        const sql = `
            INSERT INTO tb_sala (sal_nome, usu_id)
            VALUES (?, ?)
        `;
        const valores = [sala.nome, sala.usuId];
        const idInserido = await this.#db.ExecutaComandoLastInserted(sql, valores);
        sala.id = idInserido;
        return sala;
    }

    async listar() {
        const sql = `
            SELECT 
                s.sal_id, 
                s.sal_nome, 
                s.usu_id, 
                u.usu_nome AS criador_nome,
                (SELECT COUNT(*) 
                 FROM tb_participante p 
                 WHERE p.sal_id = s.sal_id AND p.par_dtsaida IS NULL) AS total_jogadores
            FROM tb_sala s
            LEFT JOIN tb_usuario u ON s.usu_id = u.usu_id
            ORDER BY s.sal_id DESC
        `;
        const rows = await this.#db.ExecutaComando(sql, []);
        return rows.map((r) => ({
            id: r.sal_id,
            nome: r.sal_nome,
            usuId: r.usu_id,
            criadorNome: r.criador_nome || 'Desconhecido',
            totalJogadores: Number(r.total_jogadores || 0)
        }));
    }

    async buscarPorId(id) {
        const sql = `
            SELECT 
                s.sal_id, 
                s.sal_nome, 
                s.usu_id, 
                u.usu_nome AS criador_nome
            FROM tb_sala s
            LEFT JOIN tb_usuario u ON s.usu_id = u.usu_id
            WHERE s.sal_id = ?
            LIMIT 1
        `;
        const rows = await this.#db.ExecutaComando(sql, [id]);
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return new Sala(r.sal_id, r.sal_nome, r.usu_id, r.criador_nome || 'Desconhecido');
    }
}
