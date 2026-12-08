import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import SalaController from '../controllers/salaController.js';
import SalaMetaService, { MAX_JOGADORES_MAX, MAX_JOGADORES_PADRAO } from '../services/salaMetaService.js';
import EconomiaService from '../services/economiaService.js';
import BlackjackManager from '../sockets/blackjackManager.js';
import jogoSocket from '../sockets/jogoSocket.js';
import { MockConnectionPool } from './mockPool.js';

function criarRes() {
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.body = data;
            return this;
        }
    };
    return res;
}

describe('[LIMITE-JOGADORES] Validação e controle de lotação por sala (máx. 12)', () => {
    beforeEach(() => {
        SalaMetaService.resetarParaTestes();
        EconomiaService.resetarParaTestes();
        BlackjackManager.resetarEstadoSala(50);
        MockConnectionPool.allLogs = [];
        MockConnectionPool.customHandler = null;
        MockConnectionPool.lastInsertId = 49;
    });

    it('JOG-01: SalaMetaService aceita 1..12, usa 12 como padrão e rejeita <=0, >12 ou não inteiros', () => {
        assert.strictEqual(MAX_JOGADORES_MAX, 12);
        assert.strictEqual(SalaMetaService.validarMaxJogadores(undefined), MAX_JOGADORES_PADRAO);
        assert.strictEqual(SalaMetaService.validarMaxJogadores(null), 12);
        assert.strictEqual(SalaMetaService.validarMaxJogadores(''), 12);
        assert.strictEqual(SalaMetaService.validarMaxJogadores(1), 1);
        assert.strictEqual(SalaMetaService.validarMaxJogadores('6'), 6);
        assert.strictEqual(SalaMetaService.validarMaxJogadores(12), 12);

        for (const invalido of [0, -1, 13, 25, 2.5, 'abc', '13', {}]) {
            assert.throws(
                () => SalaMetaService.validarMaxJogadores(invalido),
                (err) => err.statusCode === 400 && err.message.includes('1 e 12'),
                `Valor ${JSON.stringify(invalido)} deveria lançar erro 400`
            );
        }
    });

    it('JOG-02: SalaController.criar persiste maxJogadores válido e retorna HTTP 400 para > 12', async () => {
        // Caso inválido (> 12)
        const resErr = criarRes();
        await SalaController.criar(
            { body: { nome: 'Mesa Excedida', maxJogadores: 13 }, usuario: { id: 1, nome: 'Ana' } },
            resErr,
            (err) => { throw err; }
        );
        assert.strictEqual(resErr.statusCode, 400);
        assert.strictEqual(resErr.body.sucesso, false);

        // Caso válido (4 jogadores)
        MockConnectionPool.customHandler = (sql) => {
            if (sql.includes('INSERT INTO tb_sala')) return { insertId: 50, affectedRows: 1 };
            if (sql.includes('INSERT INTO tb_participante')) return { insertId: 100, affectedRows: 1 };
            if (sql.includes('FROM tb_participante p') && sql.includes('WHERE p.par_id = ?')) {
                return [{ par_id: 100, par_dtentrada: new Date(), par_dtsaida: null, par_ordem: 1, par_saldo: 1000, sal_id: 50, usu_id: 1, usu_nome: 'Ana' }];
            }
            if (sql.includes('COALESCE(MAX(par_ordem), 0)')) return [{ proxima_ordem: 1 }];
            return [];
        };

        const resOk = criarRes();
        await SalaController.criar(
            { body: { nome: 'Mesa VIP 4', maxRodadas: 10, maxJogadores: 4 }, usuario: { id: 1, nome: 'Ana' } },
            resOk,
            (err) => { throw err; }
        );
        assert.strictEqual(resOk.statusCode, 201);
        assert.strictEqual(resOk.body.sala.maxJogadores, 4);
        assert.strictEqual(resOk.body.sala.maxRodadas, 10);
        assert.strictEqual(SalaMetaService.obterMetaSala(50).maxJogadores, 4);
    });

    it('JOG-03: SalaController.entrar retorna HTTP 409 quando lotada para novo usuário, mas permite reentrada de ativo', async () => {
        SalaMetaService.definirConfigSala(50, { maxRodadas: null, maxJogadores: 2 });

        const ativos = [
            { par_id: 1, par_dtentrada: new Date(), par_dtsaida: null, par_ordem: 1, par_saldo: 1000, sal_id: 50, usu_id: 1, usu_nome: 'Ana' },
            { par_id: 2, par_dtentrada: new Date(), par_dtsaida: null, par_ordem: 2, par_saldo: 1000, sal_id: 50, usu_id: 2, usu_nome: 'Bruno' }
        ];

        MockConnectionPool.customHandler = (sql, vals) => {
            if (sql.includes('FROM tb_sala s') && sql.includes('WHERE s.sal_id = ?')) {
                return [{ sal_id: 50, sal_nome: 'Dupla', usu_id: 1, criador_nome: 'Ana' }];
            }
            if (sql.includes('WHERE p.sal_id = ? AND p.usu_id = ? AND p.par_dtsaida IS NULL')) {
                return ativos.filter((p) => p.usu_id === Number(vals[1]));
            }
            if (sql.includes('WHERE p.sal_id = ? AND p.par_dtsaida IS NULL')) {
                return ativos;
            }
            return [];
        };

        // Novo usuário (id 3) deve receber 409
        const resBloqueado = criarRes();
        await SalaController.entrar(
            { params: { id: '50' }, usuario: { id: 3, nome: 'Carlos' }, app: { get: () => null } },
            resBloqueado,
            (err) => { throw err; }
        );
        assert.strictEqual(resBloqueado.statusCode, 409);
        assert.strictEqual(resBloqueado.body.sucesso, false);
        assert.ok(resBloqueado.body.mensagem.includes('lotada'));

        // Usuário já ativo (id 2) pode reentrar (HTTP 200)
        const resReentrada = criarRes();
        await SalaController.entrar(
            { params: { id: '50' }, usuario: { id: 2, nome: 'Bruno' }, app: { get: () => null } },
            resReentrada,
            (err) => { throw err; }
        );
        assert.strictEqual(resReentrada.statusCode, 200);
        assert.strictEqual(resReentrada.body.sucesso, true);
        assert.strictEqual(resReentrada.body.sala.maxJogadores, 2);
        assert.strictEqual(resReentrada.body.sala.lotada, true);
    });

    it('JOG-04: WebSocket entrar_sala bloqueia novo usuário quando sala lotada emitindo sala_encerrada (sala_lotada)', async () => {
        SalaMetaService.definirConfigSala(50, { maxRodadas: null, maxJogadores: 1 });

        let inseriuParticipante = false;
        MockConnectionPool.customHandler = (sql, vals) => {
            if (sql.includes('INSERT INTO tb_participante')) {
                inseriuParticipante = true;
                return { insertId: 99, affectedRows: 1 };
            }
            if (sql.includes('FROM tb_sala s') && sql.includes('WHERE s.sal_id = ?')) {
                return [{ sal_id: 50, sal_nome: 'Solo', usu_id: 1, criador_nome: 'Ana' }];
            }
            if (sql.includes('WHERE p.sal_id = ? AND p.usu_id = ? AND p.par_dtsaida IS NULL')) {
                return Number(vals[1]) === 1
                    ? [{ par_id: 1, par_dtentrada: new Date(), par_dtsaida: null, par_ordem: 1, par_saldo: 1000, sal_id: 50, usu_id: 1, usu_nome: 'Ana' }]
                    : [];
            }
            if (sql.includes('WHERE p.sal_id = ? AND p.par_dtsaida IS NULL')) {
                return [{ par_id: 1, par_dtentrada: new Date(), par_dtsaida: null, par_ordem: 1, par_saldo: 1000, sal_id: 50, usu_id: 1, usu_nome: 'Ana' }];
            }
            return [];
        };

        let onConnection = null;
        const mockIo = {
            use: () => {},
            on: (ev, cb) => { if (ev === 'connection') onConnection = cb; },
            to: () => ({ emit: () => {} }),
            in: () => ({ fetchSockets: async () => [], socketsLeave: () => {} })
        };

        jogoSocket(mockIo);

        const handlers = {};
        const emitted = [];
        let joinedRoom = false;
        const fakeSocket = {
            id: 'sock-3',
            usuario: { id: 3, nome: 'Carlos' },
            on: (ev, fn) => { handlers[ev] = fn; },
            emit: (ev, payload) => emitted.push({ ev, payload }),
            join: () => { joinedRoom = true; },
            leave: () => {}
        };

        onConnection(fakeSocket);
        await handlers.entrar_sala({ salId: 50 });

        assert.strictEqual(inseriuParticipante, false, 'Não deveria inserir participante em sala lotada');
        assert.strictEqual(joinedRoom, false, 'Não deveria dar socket.join em sala lotada');
        const evt = emitted.find((e) => e.ev === 'sala_encerrada');
        assert.ok(evt, 'Deveria emitir sala_encerrada');
        assert.strictEqual(evt.payload.motivo, 'sala_lotada');
    });
});
