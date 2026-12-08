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
        return (rows || []).map((r) => ({
            id: r.sal_id,
            nome: r.sal_nome,
            usuId: r.usu_id,
            criadorNome: r.criador_nome || 'Desconhecido',
            totalJogadores: Number(r.total_jogadores || 0)
        }));
    }

    async listarMinhas(usuId) {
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
            WHERE s.usu_id = ?
               OR EXISTS (
                   SELECT 1
                   FROM tb_participante p_me
                   WHERE p_me.sal_id = s.sal_id
                     AND p_me.usu_id = ?
                     AND p_me.par_dtsaida IS NULL
               )
            ORDER BY s.sal_id DESC
        `;
        const rows = await this.#db.ExecutaComando(sql, [usuId, usuId]);
        return (rows || []).map((r) => ({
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

    /**
     * Lista salas cuja última movimentação real (entrada/saída de participante ou rodada com aposta)
     * ocorreu há pelo menos `limiteSegundos` segundos (padrão: 12 horas = 43200s), ou salas órfãs sem movimentação.
     */
    async listarInativas(limiteSegundos = 43200) {
        const limite = Math.max(1, Math.floor(Number(limiteSegundos) || 43200));
        const sql = `
            SELECT
                t.sal_id,
                t.sal_nome,
                t.ultima_movimentacao,
                TIMESTAMPDIFF(SECOND, t.ultima_movimentacao, NOW()) AS segundos_inativa
            FROM (
                SELECT
                    s.sal_id,
                    s.sal_nome,
                    NULLIF(
                        GREATEST(
                            COALESCE((
                                SELECT MAX(GREATEST(
                                    COALESCE(p.par_dtentrada, '1970-01-01 00:00:00'),
                                    COALESCE(p.par_dtsaida, '1970-01-01 00:00:00')
                                ))
                                FROM tb_participante p
                                WHERE p.sal_id = s.sal_id
                            ), '1970-01-01 00:00:00'),
                            COALESCE((
                                SELECT MAX(GREATEST(
                                    COALESCE(r.rod_dtinicio, '1970-01-01 00:00:00'),
                                    COALESCE(r.rod_dtfim, '1970-01-01 00:00:00')
                                ))
                                FROM tb_rodada r
                                WHERE r.sal_id = s.sal_id
                                  AND EXISTS (
                                      SELECT 1 FROM tb_aposta a WHERE a.rod_id = r.rod_id
                                  )
                            ), '1970-01-01 00:00:00')
                        ),
                        '1970-01-01 00:00:00'
                    ) AS ultima_movimentacao
                FROM tb_sala s
            ) AS t
            WHERE t.ultima_movimentacao IS NULL
               OR TIMESTAMPDIFF(SECOND, t.ultima_movimentacao, NOW()) >= ?
        `;
        const rows = await this.#db.ExecutaComando(sql, [limite]);
        return (rows || []).map((r) => ({
            id: r.sal_id,
            nome: r.sal_nome,
            ultimaMovimentacao: r.ultima_movimentacao,
            segundosInativa: r.segundos_inativa !== null ? Number(r.segundos_inativa) : null
        }));
    }

    /**
     * Fecha e remove uma sala e todos os seus registros dependentes respeitando as FKs de banco.sql.
     */
    async fecharERemover(salId) {
        const id = Number(salId);
        if (!Number.isInteger(id) || id <= 0) return false;

        await this.#db.ExecutaComando(
            `DELETE c FROM tb_carta c
             LEFT JOIN tb_rodada r ON c.rod_id = r.rod_id
             LEFT JOIN tb_participante p ON c.par_id = p.par_id
             WHERE r.sal_id = ? OR p.sal_id = ?`,
            [id, id]
        );

        await this.#db.ExecutaComando(
            `DELETE t FROM tb_turno t
             LEFT JOIN tb_rodada r ON t.rod_id = r.rod_id
             LEFT JOIN tb_participante p ON t.par_id = p.par_id
             WHERE r.sal_id = ? OR p.sal_id = ?`,
            [id, id]
        );

        await this.#db.ExecutaComando(
            `DELETE a FROM tb_aposta a
             LEFT JOIN tb_rodada r ON a.rod_id = r.rod_id
             LEFT JOIN tb_participante p ON a.par_id = p.par_id
             WHERE r.sal_id = ? OR p.sal_id = ?`,
            [id, id]
        );

        await this.#db.ExecutaComando('DELETE FROM tb_rodada WHERE sal_id = ?', [id]);
        await this.#db.ExecutaComando('DELETE FROM tb_participante WHERE sal_id = ?', [id]);
        return await this.#db.ExecutaComandoNonQuery('DELETE FROM tb_sala WHERE sal_id = ?', [id]);
    }
}
