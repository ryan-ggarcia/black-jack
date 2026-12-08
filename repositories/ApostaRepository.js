import Database from '../database/db.js';
import Aposta from '../entities/Aposta.js';

export default class ApostaRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async gravar(aposta) {
        // Verifica se já existe aposta do participante nesta rodada
        const existente = await this.buscarPorParticipanteERodada(aposta.parId, aposta.rodId);
        if (existente) {
            const sqlUpdate = `
                UPDATE tb_aposta
                SET apo_valor = ?
                WHERE apo_id = ?
            `;
            await this.#db.ExecutaComandoNonQuery(sqlUpdate, [aposta.valor, existente.id]);
            existente.valor = aposta.valor;
            return existente;
        }

        const sql = `
            INSERT INTO tb_aposta (apo_valor, par_id, rod_id)
            VALUES (?, ?, ?)
        `;
        const idInserido = await this.#db.ExecutaComandoLastInserted(sql, [aposta.valor, aposta.parId, aposta.rodId]);
        aposta.id = idInserido;
        return aposta;
    }

    async somarValor(parId, rodId, valorAdicional) {
        const valorNorm = Math.round(Number(valorAdicional) * 100) / 100;
        if (!Number.isFinite(valorNorm) || valorNorm <= 0) {
            return null;
        }

        const sql = `
            UPDATE tb_aposta
            SET apo_valor = apo_valor + ?
            WHERE par_id = ? AND rod_id = ?
        `;
        const atualizado = await this.#db.ExecutaComandoNonQuery(sql, [valorNorm, parId, rodId]);
        if (!atualizado) return null;
        return this.buscarPorParticipanteERodada(parId, rodId);
    }

    async buscarPorParticipanteERodada(parId, rodId) {
        const sql = `
            SELECT apo_id, apo_valor, par_id, rod_id
            FROM tb_aposta
            WHERE par_id = ? AND rod_id = ?
            LIMIT 1
        `;
        const rows = await this.#db.ExecutaComando(sql, [parId, rodId]);
        if (!Array.isArray(rows) || rows.length === 0) return null;
        const r = rows[0];
        return new Aposta(r.apo_id, r.apo_valor, r.par_id, r.rod_id);
    }

    async listarPorRodada(rodId) {
        const sql = `
            SELECT a.apo_id, a.apo_valor, a.par_id, a.rod_id, u.usu_nome
            FROM tb_aposta a
            JOIN tb_participante p ON a.par_id = p.par_id
            JOIN tb_usuario u ON p.usu_id = u.usu_id
            WHERE a.rod_id = ?
        `;
        const rows = await this.#db.ExecutaComando(sql, [rodId]);
        if (!Array.isArray(rows)) return [];
        return rows.map((r) => ({
            id: r.apo_id,
            valor: Number(r.apo_valor),
            parId: r.par_id,
            rodId: r.rod_id,
            usuNome: r.usu_nome
        }));
    }
}
