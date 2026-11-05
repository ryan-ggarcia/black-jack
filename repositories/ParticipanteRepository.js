import Database from '../database/db.js';
import Participante from '../entities/Participante.js';

export default class ParticipanteRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async entrar(salId, usuId) {
        // Verifica se usuário já está na sala com saída nula
        const existente = await this.buscarAtivoPorUsuarioESala(usuId, salId);
        if (existente) {
            return existente;
        }

        // Determina a próxima ordem na mesa (máx ordem atual + 1)
        const sqlOrdem = `
            SELECT COALESCE(MAX(par_ordem), 0) + 1 AS proxima_ordem
            FROM tb_participante
            WHERE sal_id = ? AND par_dtsaida IS NULL
        `;
        const resOrdem = await this.#db.ExecutaComando(sqlOrdem, [salId]);
        const ordem = resOrdem && resOrdem[0] ? resOrdem[0].proxima_ordem : 1;

        const sqlInsert = `
            INSERT INTO tb_participante (par_dtentrada, par_ordem, par_saldo, sal_id, usu_id)
            VALUES (NOW(), ?, 1000.00, ?, ?)
        `;
        const idInserido = await this.#db.ExecutaComandoLastInserted(sqlInsert, [ordem, salId, usuId]);
        return this.buscarPorId(idInserido);
    }

    async buscarPorId(id) {
        const sql = `
            SELECT 
                p.par_id, 
                p.par_dtentrada, 
                p.par_dtsaida, 
                p.par_ordem, 
                p.par_saldo, 
                p.sal_id, 
                p.usu_id, 
                u.usu_nome
            FROM tb_participante p
            JOIN tb_usuario u ON p.usu_id = u.usu_id
            WHERE p.par_id = ?
            LIMIT 1
        `;
        const rows = await this.#db.ExecutaComando(sql, [id]);
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return new Participante(
            r.par_id,
            r.par_dtentrada,
            r.par_dtsaida,
            r.par_ordem,
            r.par_saldo,
            r.sal_id,
            r.usu_id,
            r.usu_nome
        );
    }

    async buscarAtivoPorUsuarioESala(usuId, salId) {
        const sql = `
            SELECT 
                p.par_id, 
                p.par_dtentrada, 
                p.par_dtsaida, 
                p.par_ordem, 
                p.par_saldo, 
                p.sal_id, 
                p.usu_id, 
                u.usu_nome
            FROM tb_participante p
            JOIN tb_usuario u ON p.usu_id = u.usu_id
            WHERE p.sal_id = ? AND p.usu_id = ? AND p.par_dtsaida IS NULL
            LIMIT 1
        `;
        const rows = await this.#db.ExecutaComando(sql, [salId, usuId]);
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return new Participante(
            r.par_id,
            r.par_dtentrada,
            r.par_dtsaida,
            r.par_ordem,
            r.par_saldo,
            r.sal_id,
            r.usu_id,
            r.usu_nome
        );
    }

    async listarAtivosPorSala(salId) {
        const sql = `
            SELECT 
                p.par_id, 
                p.par_dtentrada, 
                p.par_dtsaida, 
                p.par_ordem, 
                p.par_saldo, 
                p.sal_id, 
                p.usu_id, 
                u.usu_nome
            FROM tb_participante p
            JOIN tb_usuario u ON p.usu_id = u.usu_id
            WHERE p.sal_id = ? AND p.par_dtsaida IS NULL
            ORDER BY p.par_ordem ASC
        `;
        const rows = await this.#db.ExecutaComando(sql, [salId]);
        return rows.map((r) => new Participante(
            r.par_id,
            r.par_dtentrada,
            r.par_dtsaida,
            r.par_ordem,
            r.par_saldo,
            r.sal_id,
            r.usu_id,
            r.usu_nome
        ));
    }

    async debitarSaldo(parId, valor) {
        const valorNum = Number(valor);
        if (isNaN(valorNum) || valorNum <= 0) return false;

        const sql = `
            UPDATE tb_participante
            SET par_saldo = par_saldo - ?
            WHERE par_id = ? AND par_saldo >= ?
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [valorNum, parId, valorNum]);
    }

    async creditarSaldo(parId, valor) {
        const valorNum = Number(valor);
        if (isNaN(valorNum) || valorNum <= 0) return false;

        const sql = `
            UPDATE tb_participante
            SET par_saldo = par_saldo + ?
            WHERE par_id = ?
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [valorNum, parId]);
    }

    async sair(parId) {
        const sql = `
            UPDATE tb_participante
            SET par_dtsaida = NOW()
            WHERE par_id = ? AND par_dtsaida IS NULL
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [parId]);
    }

    async sairPorUsuarioESala(usuId, salId) {
        const sql = `
            UPDATE tb_participante
            SET par_dtsaida = NOW()
            WHERE usu_id = ? AND sal_id = ? AND par_dtsaida IS NULL
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [usuId, salId]);
    }
}
