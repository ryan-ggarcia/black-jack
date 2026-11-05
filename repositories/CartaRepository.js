import Database from '../database/db.js';
import Carta from '../entities/Carta.js';

export default class CartaRepository {
    #db;

    constructor() {
        this.#db = new Database();
    }

    async obterProximaOrdem(rodId) {
        const sql = `
            SELECT COALESCE(MAX(car_ordem), 0) + 1 AS proxima_ordem
            FROM tb_carta
            WHERE rod_id = ?
        `;
        const rows = await this.#db.ExecutaComando(sql, [rodId]);
        return rows && rows[0] ? rows[0].proxima_ordem : 1;
    }

    async inserir(carta) {
        if (!carta.ordem) {
            carta.ordem = await this.obterProximaOrdem(carta.rodId);
        }

        const sql = `
            INSERT INTO tb_carta (car_codigo, car_imagem, car_ordem, car_visivel, car_valor, car_naipe, par_id, rod_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const valores = [
            carta.codigo,
            carta.imagem,
            carta.ordem,
            carta.visivel,
            carta.valor,
            carta.naipe,
            carta.parId, // null para crupiê / dealer
            carta.rodId
        ];
        const idInserido = await this.#db.ExecutaComandoLastInserted(sql, valores);
        carta.id = idInserido;
        return carta;
    }

    async listarPorRodada(rodId) {
        const sql = `
            SELECT car_id, car_codigo, car_imagem, car_ordem, car_visivel, car_valor, car_naipe, par_id, rod_id
            FROM tb_carta
            WHERE rod_id = ?
            ORDER BY car_ordem ASC
        `;
        const rows = await this.#db.ExecutaComando(sql, [rodId]);
        return rows.map((r) => new Carta(
            r.car_id,
            r.car_codigo,
            r.car_imagem,
            r.car_ordem,
            r.car_visivel,
            r.car_valor,
            r.car_naipe,
            r.par_id,
            r.rod_id
        ));
    }

    async listarPorParticipante(rodId, parId) {
        let sql = '';
        let valores = [];

        if (parId === null || parId === undefined) {
            sql = `
                SELECT car_id, car_codigo, car_imagem, car_ordem, car_visivel, car_valor, car_naipe, par_id, rod_id
                FROM tb_carta
                WHERE rod_id = ? AND par_id IS NULL
                ORDER BY car_ordem ASC
            `;
            valores = [rodId];
        } else {
            sql = `
                SELECT car_id, car_codigo, car_imagem, car_ordem, car_visivel, car_valor, car_naipe, par_id, rod_id
                FROM tb_carta
                WHERE rod_id = ? AND par_id = ?
                ORDER BY car_ordem ASC
            `;
            valores = [rodId, parId];
        }

        const rows = await this.#db.ExecutaComando(sql, valores);
        return rows.map((r) => new Carta(
            r.car_id,
            r.car_codigo,
            r.car_imagem,
            r.car_ordem,
            r.car_visivel,
            r.car_valor,
            r.car_naipe,
            r.par_id,
            r.rod_id
        ));
    }

    async revelarCartaDealer(rodId) {
        const sql = `
            UPDATE tb_carta
            SET car_visivel = 'S'
            WHERE rod_id = ? AND par_id IS NULL AND car_visivel = 'N'
        `;
        return await this.#db.ExecutaComandoNonQuery(sql, [rodId]);
    }
}
