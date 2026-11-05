import Database from '../database/db.js';
import Rodada from '../entities/Rodada.js';

export default class RodadaRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async criar(salId, codigoBaralho) {
        const sql = `
            INSERT INTO tb_rodada (rod_codigobaralho, rod_dtinicio, sal_id)
            VALUES (?, NOW(), ?)
        `;
        const idInserido = await this.#db.ExecutaComandoLastInserted(sql, [codigoBaralho, salId]);
        return this.buscarPorId(idInserido);
    }

    async finalizar(rodId) {
        const sql = `
            UPDATE tb_rodada
            SET rod_dtfim = NOW()
            WHERE rod_id = ? AND rod_dtfim IS NULL
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [rodId]);
    }

    async buscarRodadaAtual(salId) {
        const sql = `
            SELECT rod_id, rod_codigobaralho, rod_dtinicio, rod_dtfim, sal_id
            FROM tb_rodada
            WHERE sal_id = ? AND rod_dtfim IS NULL
            ORDER BY rod_id DESC
            LIMIT 1
        `;
        const rows = await this.#db.ExecutaComando(sql, [salId]);
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return new Rodada(r.rod_id, r.rod_codigobaralho, r.rod_dtinicio, r.rod_dtfim, r.sal_id);
    }

    async buscarPorId(rodId) {
        const sql = `
            SELECT rod_id, rod_codigobaralho, rod_dtinicio, rod_dtfim, sal_id
            FROM tb_rodada
            WHERE rod_id = ?
            LIMIT 1
        `;
        const rows = await this.#db.ExecutaComando(sql, [rodId]);
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return new Rodada(r.rod_id, r.rod_codigobaralho, r.rod_dtinicio, r.rod_dtfim, r.sal_id);
    }
}
