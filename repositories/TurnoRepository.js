import Database from '../database/db.js';
import Turno from '../entities/Turno.js';

export default class TurnoRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async iniciarTurno(rodId, parId = null, somaCartas = 0, status = 'Jogando') {
        const sql = `
            INSERT INTO tb_turno (tur_somacartas, tur_status, par_id, rod_id)
            VALUES (?, ?, ?, ?)
        `;
        const idInserido = await this.#db.ExecutaComandoLastInserted(sql, [somaCartas, status, parId, rodId]);
        return new Turno(idInserido, somaCartas, status, parId, rodId);
    }

    async atualizar(turId, somaCartas, status) {
        const sql = `
            UPDATE tb_turno
            SET tur_somacartas = ?, tur_status = ?
            WHERE tur_id = ?
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [somaCartas, status, turId]);
    }

    async atualizarPorParticipanteERodada(rodId, parId, somaCartas, status) {
        let sql = '';
        let valores = [];

        if (parId === null || parId === undefined) {
            sql = `
                UPDATE tb_turno
                SET tur_somacartas = ?, tur_status = ?
                WHERE rod_id = ? AND par_id IS NULL
            `;
            valores = [somaCartas, status, rodId];
        } else {
            sql = `
                UPDATE tb_turno
                SET tur_somacartas = ?, tur_status = ?
                WHERE rod_id = ? AND par_id = ?
            `;
            valores = [somaCartas, status, rodId, parId];
        }

        return await this.#db.ExecutaComandoNonQuery(sql, valores);
    }

    async buscarPorParticipante(rodId, parId = null) {
        let sql = '';
        let valores = [];

        if (parId === null || parId === undefined) {
            sql = `
                SELECT tur_id, tur_somacartas, tur_status, par_id, rod_id
                FROM tb_turno
                WHERE rod_id = ? AND par_id IS NULL
                LIMIT 1
            `;
            valores = [rodId];
        } else {
            sql = `
                SELECT tur_id, tur_somacartas, tur_status, par_id, rod_id
                FROM tb_turno
                WHERE rod_id = ? AND par_id = ?
                LIMIT 1
            `;
            valores = [rodId, parId];
        }

        const rows = await this.#db.ExecutaComando(sql, valores);
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return new Turno(r.tur_id, r.tur_somacartas, r.tur_status, r.par_id, r.rod_id);
    }

    async listarPorRodada(rodId) {
        const sql = `
            SELECT tur_id, tur_somacartas, tur_status, par_id, rod_id
            FROM tb_turno
            WHERE rod_id = ?
        `;
        const rows = await this.#db.ExecutaComando(sql, [rodId]);
        return rows.map((r) => new Turno(
            r.tur_id,
            r.tur_somacartas,
            r.tur_status,
            r.par_id,
            r.rod_id
        ));
    }
}
