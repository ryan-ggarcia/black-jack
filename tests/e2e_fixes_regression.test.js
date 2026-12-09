import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import EventEmitter from 'node:events';
import { fileURLToPath } from 'node:url';

import BlackjackManager from '../sockets/blackjackManager.js';
import jogoSocket from '../sockets/jogoSocket.js';
import DeckService from '../services/deckService.js';
import EconomiaService from '../services/economiaService.js';
import SalaMetaService from '../services/salaMetaService.js';
import SalaController from '../controllers/salaController.js';
import docsRoute from '../routes/docsRoute.js';
import { formatarMoedaBRL } from '../app/utils/blackjackMath.js';
import { MockConnectionPool } from './mockPool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function createMockIo(salId = 900, connectedCount = 1) {
    const emitted = [];
    const rooms = new Map();
    const connectionHandlers = [];
    if (connectedCount > 0) {
        const set = new Set();
        for (let i = 0; i < connectedCount; i++) set.add(`sock_${i}`);
        rooms.set(`sala_${salId}`, set);
    }

    return {
        emitted,
        sockets: { adapter: { rooms } },
        use() {},
        on(event, fn) {
            if (event === 'connection') connectionHandlers.push(fn);
        },
        to(room) {
            return {
                emit(event, data) {
                    emitted.push({ room, event, data });
                }
            };
        },
        in(room) {
            return {
                async fetchSockets() {
                    return [];
                },
                socketsLeave(r) {
                    rooms.delete(r);
                }
            };
        },
        connectMockSocket({ id = 'sock_1', usuId = 1, usuNome = 'Jogador' } = {}) {
            const socket = new EventEmitter();
            socket.id = id;
            socket.usuario = { id: usuId, nome: usuNome };
            socket.handshake = { auth: {}, query: {} };
            socket.salIdAtual = null;
            socket.join = (room) => {
                if (!rooms.has(room)) rooms.set(room, new Set());
                rooms.get(room).add(socket.id);
            };
            socket.leave = (room) => {
                const set = rooms.get(room);
                if (set) {
                    set.delete(socket.id);
                    if (set.size === 0) rooms.delete(room);
                }
            };
            socket.triggerClientEvent = async (event, payload, ack) => {
                for (const fn of socket.listeners(event)) {
                    await fn(payload, ack);
                }
            };
            for (const h of connectionHandlers) {
                h(socket);
            }
            return socket;
        }
    };
}

async function flushAsync(cycles = 8) {
    for (let i = 0; i < cycles; i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
}

function extractBraceBlock(source, headerNeedle) {
    const startIdx = source.indexOf(headerNeedle);
    if (startIdx === -1) return '';
    const openIdx = source.indexOf('{', startIdx);
    if (openIdx === -1) return '';
    let depth = 0;
    for (let i = openIdx; i < source.length; i++) {
        if (source[i] === '{') depth += 1;
        else if (source[i] === '}') {
            depth -= 1;
            if (depth === 0) {
                return source.slice(startIdx, i + 1);
            }
        }
    }
    return '';
}

describe('Regressão das Correções E2E (P1..P12)', () => {
    const SAL_ID = 901;
    const originalFetch = global.fetch;
    const originalLimiteMs = process.env.SALA_LIMITE_ENCERRAMENTO_MS;

    beforeEach(() => {
        MockConnectionPool.customHandler = null;
        MockConnectionPool.allLogs = [];
        BlackjackManager.resetarEstadoSala(SAL_ID);
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        global.fetch = async () => {
            throw new Error('Real network disabled in NODE_ENV=test');
        };
    });

    afterEach((t) => {
        MockConnectionPool.customHandler = null;
        BlackjackManager.resetarEstadoSala(SAL_ID);
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        if (originalLimiteMs === undefined) {
            delete process.env.SALA_LIMITE_ENCERRAMENTO_MS;
        } else {
            process.env.SALA_LIMITE_ENCERRAMENTO_MS = originalLimiteMs;
        }
        t.mock.restoreAll();
        global.fetch = originalFetch;
    });

    it('REG-01 (P1): registrarAposta concorrente com finalizarFaseApostas não perde fichas e estorna saldo', async () => {
        let saldoParticipante = 1000;
        let apostasGravadas = 0;
        let rodadaFinalizada = false;

        EconomiaService.definirFichas(9901, 1000);

        MockConnectionPool.customHandler = (sql, valores) => {
            const s = sql.replace(/\s+/g, ' ').trim();
            if (/SELECT .* FROM tb_participante p .* WHERE p\.sal_id = \? AND p\.usu_id = \?/i.test(s)) {
                return [{
                    par_id: 9011,
                    par_dtentrada: new Date(),
                    par_dtsaida: null,
                    par_ordem: 1,
                    par_saldo: saldoParticipante,
                    sal_id: SAL_ID,
                    usu_id: 9901,
                    usu_nome: 'Jogador Race'
                }];
            }
            if (/UPDATE tb_participante SET par_saldo = par_saldo - \?/i.test(s)) {
                const v = Number(valores[0]);
                if (saldoParticipante >= v) {
                    saldoParticipante -= v;
                    return { affectedRows: 1 };
                }
                return { affectedRows: 0 };
            }
            if (/UPDATE tb_participante SET par_saldo = par_saldo \+ \?/i.test(s)) {
                saldoParticipante += Number(valores[0]);
                return { affectedRows: 1 };
            }
            if (/INSERT INTO tb_aposta/i.test(s)) {
                apostasGravadas += 1;
                return { insertId: 1, affectedRows: 1 };
            }
            if (/UPDATE tb_rodada SET rod_dtfim = NOW\(\)/i.test(s)) {
                rodadaFinalizada = true;
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 1);
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'APOSTAS';
        estado.rodId = 701;
        estado.deckId = 'deck_reg_01';
        estado.roundNonce = 1;
        estado.jogadores = [{ id: 9011, usuId: 9901, usuNome: 'Jogador Race', saldo: 1000 }];

        // Dispara finalizarFaseApostas (timer expirou com 0 apostas) e registrarAposta simultaneamente
        const pFinalizar = BlackjackManager.finalizarFaseApostas(io, SAL_ID);
        const pApostar = BlackjackManager.registrarAposta(io, SAL_ID, 9901, 50)
            .then(() => ({ ok: true }))
            .catch((err) => ({ ok: false, mensagem: err.message }));

        const [, resAposta] = await Promise.all([pFinalizar, pApostar]);

        assert.strictEqual(resAposta.ok, false, 'Aposta durante encerramento da fase deve ser rejeitada');
        assert.strictEqual(rodadaFinalizada, true, 'Rodada vazia deve ser finalizada no banco');
        assert.strictEqual(apostasGravadas, 0, 'Nenhuma aposta órfã deve ser gravada');
        assert.strictEqual(saldoParticipante, 1000, 'Saldo do participante deve permanecer intacto (R$ 1.000,00)');
        assert.strictEqual(EconomiaService.obterFichas(9901), 1000, 'Carteira da economia deve permanecer em 1000');
    });

    it('REG-02 (P9): finalizarFaseApostas com 0 apostas emite estado_jogo(AGUARDANDO_REINICIO) e mensagem_mesa', async () => {
        MockConnectionPool.customHandler = (sql) => {
            if (/UPDATE tb_rodada SET rod_dtfim = NOW\(\)/i.test(sql)) {
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 1);
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'APOSTAS';
        estado.rodId = 702;
        estado.deckId = 'deck_reg_02';
        estado.roundNonce = 2;
        estado.jogadores = [{ id: 9012, usuId: 9902, usuNome: 'Alice', saldo: 500 }];

        await BlackjackManager.finalizarFaseApostas(io, SAL_ID);

        assert.strictEqual(estado.fase, 'AGUARDANDO_REINICIO');
        assert.strictEqual(estado.rodId, null);

        const evEstado = io.emitted.find((e) => e.event === 'estado_jogo');
        assert.ok(evEstado, 'Deve emitir estado_jogo para a UI sair imediatamente da fase APOSTAS');
        assert.strictEqual(evEstado.data.fase, 'AGUARDANDO_REINICIO');
        assert.strictEqual(evEstado.data.rodId, null);

        const evMsg = io.emitted.find((e) => e.event === 'mensagem_mesa');
        assert.ok(evMsg, 'Deve continuar emitindo mensagem_mesa de reinício');
    });

    it('REG-03 (P2): jogadorSaiu durante DISTRIBUICAO esvaziando a sala aborta inserção órfã de cartas', async () => {
        let cartasInseridas = 0;

        MockConnectionPool.customHandler = (sql) => {
            if (/INSERT INTO tb_carta/i.test(sql)) {
                cartasInseridas += 1;
                return { insertId: cartasInseridas, affectedRows: 1 };
            }
            if (/UPDATE tb_rodada SET rod_dtfim = NOW\(\)/i.test(sql)) {
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 1);
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'DISTRIBUICAO';
        estado.rodId = 703;
        estado.deckId = 'deck_reg_03';
        estado.roundNonce = 3;
        estado.jogadores = [{ id: 9013, usuId: 9903, usuNome: 'Bob', saldo: 950 }];
        estado.apostas.set(9013, 50);

        // Intercepta comprarCartas para simular saída do último jogador durante o await da compra
        const comprarOriginal = DeckService.comprarCartas;
        let resolverCompra;
        DeckService.comprarCartas = () => new Promise((resolve) => {
            resolverCompra = resolve;
        });

        try {
            const pDistribuir = BlackjackManager.distribuirCartasIniciais(io, SAL_ID);

            // Último jogador sai enquanto o baralho ainda está respondendo
            await BlackjackManager.jogadorSaiu(io, SAL_ID, 9903);

            assert.strictEqual(estado.fase, 'AGUARDANDO_JOGADORES');
            assert.strictEqual(estado.rodId, null);

            // Agora o baralho responde tardiamente
            resolverCompra([
                { codigo: 'AS', imagem: '', valor: 11, naipe: 'SPADES' },
                { codigo: 'KH', imagem: '', valor: 10, naipe: 'HEARTS' },
                { codigo: '9D', imagem: '', valor: 9, naipe: 'DIAMONDS' },
                { codigo: '7C', imagem: '', valor: 7, naipe: 'CLUBS' }
            ]);
            await pDistribuir;

            assert.strictEqual(cartasInseridas, 0, 'Nenhuma carta deve ser inserida em tb_carta após esvaziamento da sala');
        } finally {
            DeckService.comprarCartas = comprarOriginal;
        }
    });

    it('REG-04 (P4): SalaController.listarMinhas usa participantes.length como fonte única mesmo com COUNT(*) obsoleto', async () => {
        MockConnectionPool.customHandler = (sql) => {
            const s = sql.replace(/\s+/g, ' ').trim();
            // Simula listarInativas vazio
            if (/TIMESTAMPDIFF/i.test(s)) {
                return [];
            }
            // Simula listarMinhas retornando total_jogadores=1 (TOCTOU antes do UPDATE par_dtsaida)
            if (/FROM tb_sala s/i.test(s) && /total_jogadores/i.test(s)) {
                return [{
                    sal_id: SAL_ID,
                    sal_nome: 'Sala TOCTOU',
                    usu_id: 9904,
                    criador_nome: 'Criador QA',
                    total_jogadores: 1
                }];
            }
            // Simula listarAtivosPorSalas retornando [] (participante já saiu milissegundos depois)
            if (/FROM tb_participante p/i.test(s)) {
                return [];
            }
            return [];
        };

        let statusCode = null;
        let payload = null;
        const req = {
            usuario: { id: 9904, nome: 'Criador QA' },
            app: { get: () => createMockIo(SAL_ID, 0) }
        };
        const res = {
            status(code) {
                statusCode = code;
                return this;
            },
            json(body) {
                payload = body;
                return this;
            }
        };

        await SalaController.listarMinhas(req, res, (err) => {
            throw err;
        });

        assert.strictEqual(statusCode, 200);
        assert.strictEqual(payload.sucesso, true);
        assert.strictEqual(payload.salas.length, 1);
        assert.strictEqual(payload.salas[0].participantes.length, 0);
        assert.strictEqual(
            payload.salas[0].totalJogadores,
            0,
            'totalJogadores deve ser 0 quando participantes está vazio (sem contradição 1 / N com lista vazia)'
        );
    });

    it('REG-05 (P5): Swagger /api/docs/json documenta Economia, Minhas Salas, Health e limites de sala', () => {
        const jsonLayer = docsRoute.stack.find((l) => l.route?.path === '/json');
        assert.ok(jsonLayer, 'Rota GET /json do Swagger deve existir');

        let spec = null;
        jsonLayer.route.stack[0].handle({}, {
            json(data) {
                spec = data;
            }
        });

        assert.ok(spec && spec.paths, 'Spec OpenAPI deve ser retornada');
        assert.ok(spec.paths['/api/health'], 'Deve documentar /api/health');
        assert.ok(spec.paths['/api/salas/minhas'], 'Deve documentar /api/salas/minhas');
        assert.ok(spec.paths['/api/economia'], 'Deve documentar /api/economia');
        assert.ok(spec.paths['/api/economia/resgatar'], 'Deve documentar /api/economia/resgatar');
        assert.ok(spec.paths['/api/economia/comprar'], 'Deve documentar /api/economia/comprar');

        const postSalaProps = spec.paths['/api/salas'].post.requestBody.content['application/json'].schema.properties;
        assert.ok(postSalaProps.maxJogadores, 'POST /api/salas deve documentar maxJogadores');
        assert.strictEqual(postSalaProps.maxJogadores.minimum, 1);
        assert.strictEqual(postSalaProps.maxJogadores.maximum, 12);
        assert.ok(postSalaProps.maxRodadas, 'POST /api/salas deve documentar maxRodadas');
        assert.strictEqual(postSalaProps.maxRodadas.minimum, 1);
        assert.strictEqual(postSalaProps.maxRodadas.maximum, 50);
        assert.strictEqual(postSalaProps.maxRodadas.nullable, true);
        assert.ok(spec.paths['/api/salas/{id}/entrar'].post.responses[409], 'POST /api/salas/{id}/entrar deve documentar 409');
        assert.ok(spec.paths['/api/economia/resgatar'].post.responses[429], 'POST /api/economia/resgatar deve documentar 429');

        const comprarEnum = spec.paths['/api/economia/comprar'].post.requestBody.content['application/json'].schema.properties.pacoteId.enum;
        assert.deepStrictEqual(
            comprarEnum,
            EconomiaService.PACOTES_MOEDA21.map((p) => p.id),
            'pacoteId enum no Swagger deve corresponder exatamente aos IDs de EconomiaService.PACOTES_MOEDA21'
        );
    });

    it('REG-06 (P1): registrarAposta que pausa em debitarSaldo durante finalizarFaseApostas estorna saldo automaticamente', async () => {
        let saldoParticipante = 1000;
        let apostasGravadas = 0;

        MockConnectionPool.customHandler = (sql, valores) => {
            const s = sql.replace(/\s+/g, ' ').trim();
            if (/SELECT .* FROM tb_participante p .* WHERE p\.sal_id = \? AND p\.usu_id = \?/i.test(s)) {
                return [{
                    par_id: 9101,
                    par_dtentrada: new Date(),
                    par_dtsaida: null,
                    par_ordem: 1,
                    par_saldo: saldoParticipante,
                    sal_id: SAL_ID,
                    usu_id: 9910,
                    usu_nome: 'Alice Yield'
                }];
            }
            if (/UPDATE tb_participante SET par_saldo = par_saldo - \?/i.test(s)) {
                const v = Number(valores[0]);
                if (saldoParticipante >= v) {
                    saldoParticipante -= v;
                    return { affectedRows: 1 };
                }
                return { affectedRows: 0 };
            }
            if (/UPDATE tb_participante SET par_saldo = par_saldo \+ \?/i.test(s)) {
                saldoParticipante += Number(valores[0]);
                return { affectedRows: 1 };
            }
            if (/INSERT INTO tb_aposta/i.test(s)) {
                apostasGravadas += 1;
                return { insertId: 1, affectedRows: 1 };
            }
            if (/UPDATE tb_rodada SET rod_dtfim = NOW\(\)/i.test(s)) {
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 1);
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'APOSTAS';
        estado.rodId = 710;
        estado.deckId = 'deck_reg_06';
        estado.roundNonce = 1;
        estado.jogadores = [{ id: 9101, usuId: 9910, usuNome: 'Alice Yield', saldo: 1000 }];

        // Injeta atraso após buscarAtivoPorUsuarioESala usando finalizarFaseApostas no mesmo ciclo
        const pApostar = BlackjackManager.registrarAposta(io, SAL_ID, 9910, 100)
            .then(() => ({ ok: true }))
            .catch((err) => ({ ok: false, mensagem: err.message }));
        const pFinalizar = BlackjackManager.finalizarFaseApostas(io, SAL_ID);

        const [resAposta] = await Promise.all([pApostar, pFinalizar]);
        assert.strictEqual(resAposta.ok, false);
        assert.strictEqual(apostasGravadas, 0);
        assert.strictEqual(saldoParticipante, 1000, 'Estorno automático deve preservar R$ 1.000,00');
    });

    it('REG-07 (P1): dobrarAposta vs timer de 20s impede auto-stand concorrente, bloqueia após timeout e faz rollback em erro de gravação', async (t) => {
        t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

        let saldoParticipante = 950;
        let valorApostaDb = 50;
        let cartasDb = [
            { car_id: 1, car_codigo: '5S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 5, car_naipe: 'SPADES', par_id: 9201, rod_id: 720 },
            { car_id: 2, car_codigo: '6H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 6, car_naipe: 'HEARTS', par_id: 9201, rod_id: 720 }
        ];
        let falharSomarAposta = false;

        EconomiaService.definirFichas(9920, 950);

        MockConnectionPool.customHandler = (sql, valores) => {
            const s = sql.replace(/\s+/g, ' ').trim();
            if (/FROM tb_carta/i.test(s) && /SELECT/i.test(s)) {
                return cartasDb;
            }
            if (/COALESCE\(MAX\(car_ordem\), 0\)/i.test(s)) {
                return [{ proxima_ordem: cartasDb.length + 1 }];
            }
            if (/INSERT INTO tb_carta/i.test(s)) {
                cartasDb.push({
                    car_id: cartasDb.length + 1,
                    car_codigo: valores[0],
                    car_imagem: '',
                    car_ordem: cartasDb.length + 1,
                    car_visivel: 'S',
                    car_valor: valores[4],
                    car_naipe: valores[5],
                    par_id: 9201,
                    rod_id: 720
                });
                return { insertId: cartasDb.length, affectedRows: 1 };
            }
            if (/FROM tb_aposta WHERE par_id = \? AND rod_id = \?/i.test(s)) {
                return [{ apo_id: 1, apo_valor: valorApostaDb, par_id: 9201, rod_id: 720 }];
            }
            if (/UPDATE tb_aposta SET apo_valor = apo_valor \+ \?/i.test(s)) {
                if (falharSomarAposta) return { affectedRows: 0 };
                valorApostaDb += Number(valores[0]);
                return { affectedRows: 1 };
            }
            if (/UPDATE tb_aposta SET apo_valor = \?/i.test(s)) {
                valorApostaDb = Number(valores[0]);
                return { affectedRows: 1 };
            }
            if (/FROM tb_participante p .* WHERE p\.par_id = \?/i.test(s)) {
                return [{ par_id: 9201, par_saldo: saldoParticipante, sal_id: SAL_ID, usu_id: 9920, usu_nome: 'Dobrador' }];
            }
            if (/UPDATE tb_participante SET par_saldo = par_saldo - \?/i.test(s)) {
                const v = Number(valores[0]);
                if (saldoParticipante >= v) {
                    saldoParticipante -= v;
                    return { affectedRows: 1 };
                }
                return { affectedRows: 0 };
            }
            if (/UPDATE tb_participante SET par_saldo = par_saldo \+ \?/i.test(s)) {
                saldoParticipante += Number(valores[0]);
                return { affectedRows: 1 };
            }
            return { affectedRows: 1 };
        };

        const io = createMockIo(SAL_ID, 1);
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.rodId = 720;
        estado.deckId = 'deck_reg_07';
        estado.jogadores = [{ id: 9201, usuId: 9920, usuNome: 'Dobrador', saldo: 950 }];
        estado.apostas.set(9201, 50);

        // Cenário A: erro em somarValor após debitarSaldo deve estornar saldo, restaurar timer e desbloquear turno
        await BlackjackManager.avancarParaProximoTurno(io, SAL_ID, 0);
        falharSomarAposta = true;
        await assert.rejects(() => BlackjackManager.dobrarAposta(io, SAL_ID, 9920));
        assert.strictEqual(saldoParticipante, 950, 'Rollback deve estornar saldo quando somarValor falhar');
        assert.strictEqual(valorApostaDb, 50);
        assert.strictEqual(estado.jogadorTurnoAtual.bloqueado, false, 'Turno deve ser desbloqueado após rollback');
        assert.ok(estado.timer !== null, 'Timer remanescente deve ser restaurado após erro de rollback');

        // Cenário B: dobrarAposta válido a 19,999s cancela auto-stand de 20s e sincroniza EconomiaService
        falharSomarAposta = false;
        t.mock.method(DeckService, 'comprarCartas', async () => [
            { codigo: '9D', imagem: '', valor: 9, naipe: 'DIAMONDS' }
        ]);
        t.mock.timers.tick(19999);
        await BlackjackManager.dobrarAposta(io, SAL_ID, 9920);

        assert.strictEqual(saldoParticipante, 900);
        assert.strictEqual(valorApostaDb, 100);
        assert.strictEqual(EconomiaService.obterFichas(9920), 900);
        const evAposta = io.emitted.find((e) => e.event === 'aposta_registrada');
        assert.strictEqual(evAposta.data.dobrada, true);
        assert.strictEqual(evAposta.data.novoSaldo, 900);

        // Passa 20s: nenhum auto-stand deve disparar
        t.mock.timers.tick(20000);
        await flushAsync();
        assert.strictEqual(io.emitted.filter((e) => e.event === 'jogador_autostand').length, 0);

        // Cenário C: se timer de 20s disparar antes, dobrarAposta posterior deve ser bloqueado sem debitar
        BlackjackManager.resetarEstadoSala(SAL_ID);
        cartasDb = cartasDb.slice(0, 2);
        saldoParticipante = 900;
        valorApostaDb = 50;
        io.emitted.length = 0;

        const estado2 = BlackjackManager.obterEstadoSala(SAL_ID);
        estado2.rodId = 720;
        estado2.deckId = 'deck_reg_07b';
        estado2.jogadores = [{ id: 9201, usuId: 9920, usuNome: 'Dobrador', saldo: 900 }];
        estado2.apostas.set(9201, 50);
        await BlackjackManager.avancarParaProximoTurno(io, SAL_ID, 0);

        t.mock.timers.tick(20000);
        await flushAsync();
        assert.strictEqual(io.emitted.filter((e) => e.event === 'jogador_autostand').length, 1);

        await assert.rejects(() => BlackjackManager.dobrarAposta(io, SAL_ID, 9920));
        assert.strictEqual(saldoParticipante, 900, 'Saldo não deve ser debitado após timeout de auto-stand');
        t.mock.timers.reset();
    });

    it('REG-08 (P2): saída parcial em DISTRIBUICAO, saída total em TURNOS e fecharERemover antes de sala_encerrada', async () => {
        const eventosOrdem = [];
        let cartasInseridasParaPar1 = 0;
        let cartasInseridasParaPar2 = 0;
        let rodadaFinalizada = false;

        MockConnectionPool.customHandler = (sql, vals) => {
            const s = sql.replace(/\s+/g, ' ').trim();
            if (/INSERT INTO tb_carta/i.test(s)) {
                const parId = vals[6];
                if (parId === 9301) cartasInseridasParaPar1 += 1;
                if (parId === 9302) cartasInseridasParaPar2 += 1;
                return { insertId: cartasInseridasParaPar1 + cartasInseridasParaPar2, affectedRows: 1 };
            }
            if (/UPDATE tb_rodada SET rod_dtfim = NOW\(\)/i.test(s)) {
                rodadaFinalizada = true;
                return { affectedRows: 1 };
            }
            if (/DELETE FROM tb_sala WHERE sal_id = \?/i.test(s)) {
                eventosOrdem.push('fecharERemover');
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 2);
        const origTo = io.to.bind(io);
        io.to = (room) => ({
            emit(event, data) {
                if (event === 'sala_encerrada') eventosOrdem.push('sala_encerrada');
                origTo(room).emit(event, data);
            }
        });

        // Parte 1: Saída parcial durante DISTRIBUICAO não insere cartas para o jogador que saiu
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'DISTRIBUICAO';
        estado.rodId = 730;
        estado.deckId = 'deck_reg_08';
        estado.roundNonce = 1;
        estado.jogadores = [
            { id: 9301, usuId: 9931, usuNome: 'Saiu', saldo: 950 },
            { id: 9302, usuId: 9932, usuNome: 'Ficou', saldo: 950 }
        ];
        estado.apostas.set(9301, 50);
        estado.apostas.set(9302, 50);

        const comprarOrig = DeckService.comprarCartas;
        let resolverCompra;
        DeckService.comprarCartas = () => new Promise((r) => { resolverCompra = r; });

        try {
            const pDist = BlackjackManager.distribuirCartasIniciais(io, SAL_ID);
            await BlackjackManager.jogadorSaiu(io, SAL_ID, 9931);
            resolverCompra([
                { codigo: '2S', imagem: '', valor: 2, naipe: 'SPADES' },
                { codigo: '3H', imagem: '', valor: 3, naipe: 'HEARTS' },
                { codigo: '10D', imagem: '', valor: 10, naipe: 'DIAMONDS' },
                { codigo: '9C', imagem: '', valor: 9, naipe: 'CLUBS' },
                { codigo: 'KH', imagem: '', valor: 10, naipe: 'HEARTS' },
                { codigo: '7S', imagem: '', valor: 7, naipe: 'SPADES' }
            ]);
            await pDist;
        } finally {
            DeckService.comprarCartas = comprarOrig;
        }

        assert.strictEqual(cartasInseridasParaPar1, 0, 'Jogador que saiu durante compra não recebe cartas');
        assert.strictEqual(cartasInseridasParaPar2, 2, 'Jogador restante recebe suas 2 cartas');

        // Parte 2: Saída do último jogador durante TURNOS aborta rodada sem incrementar rodadasRealizadas
        SalaMetaService.definirConfigSala(SAL_ID, { maxRodadas: 3, maxJogadores: 4 });
        estado.fase = 'TURNOS';
        estado.jogadorTurnoAtual = { indice: 0, parId: 9302, usuId: 9932, usuNome: 'Ficou', bloqueado: false };
        await BlackjackManager.jogadorSaiu(io, SAL_ID, 9932);

        assert.strictEqual(estado.fase, 'AGUARDANDO_JOGADORES');
        assert.strictEqual(estado.rodId, null);
        assert.strictEqual(rodadaFinalizada, true);
        assert.strictEqual(SalaMetaService.obterMetaSala(SAL_ID).rodadasRealizadas, 0, 'Rodada abortada não conta no limite');

        // Parte 3: limite_rodadas executa fecharERemover ANTES de emitir sala_encerrada
        process.env.SALA_LIMITE_ENCERRAMENTO_MS = '10';
        SalaMetaService.definirConfigSala(SAL_ID, { maxRodadas: 1, maxJogadores: 4 });
        estado.fase = 'DEALER';
        estado.rodId = 731;
        estado.jogadores = [];
        await BlackjackManager.apurarResultados(io, SAL_ID, 18, false, false);
        await new Promise((r) => setTimeout(r, 40));

        assert.deepStrictEqual(
            eventosOrdem,
            ['fecharERemover', 'sala_encerrada'],
            'fecharERemover deve concluir antes da emissão de sala_encerrada por limite_rodadas'
        );
    });

    it('REG-09 (P4): sair_sala no Socket.IO executa ack somente após persistência e atualização da mesa', async () => {
        const logEventos = [];
        MockConnectionPool.customHandler = (sql) => {
            const s = sql.replace(/\s+/g, ' ').trim();
            if (/FROM tb_sala s .* WHERE s\.sal_id = \?/i.test(s)) {
                return [{ sal_id: SAL_ID, sal_nome: 'Sala Ack', usu_id: 9940, criador_nome: 'Alice' }];
            }
            if (/UPDATE tb_participante SET par_dtsaida = NOW\(\)/i.test(s)) {
                logEventos.push('db_sair');
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 0);
        jogoSocket(io);
        const sock = io.connectMockSocket({ id: 'sock_ack', usuId: 9940, usuNome: 'Alice' });
        sock.join(`sala_${SAL_ID}`);
        sock.salIdAtual = SAL_ID;

        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'AGUARDANDO_JOGADORES';
        estado.jogadores = [{ id: 9401, usuId: 9940, usuNome: 'Alice', saldo: 1000 }];

        let ackResposta = null;
        await sock.triggerClientEvent('sair_sala', { salId: SAL_ID }, (resp) => {
            logEventos.push('ack');
            ackResposta = resp;
        });

        assert.deepStrictEqual(ackResposta, { sucesso: true });
        assert.deepStrictEqual(logEventos, ['db_sair', 'ack']);
        assert.strictEqual(sock.salIdAtual, null);

        const socketCtxSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/context/SocketContext.jsx'), 'utf8');
        const mesaSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/(private)/mesa/[id]/page.jsx'), 'utf8');
        assert.ok(socketCtxSrc.includes('sairSalaConfirmado'));
        assert.ok(mesaSrc.includes('await sairSalaConfirmado(salId)'));
    });

    it('REG-10 (P3): BetControls e globals.css garantem linha única em desktop e visibilidade acima da dobra em 1440x900 e 1366x768', () => {
        const css = fs.readFileSync(path.join(ROOT_DIR, 'app/globals.css'), 'utf8');
        const betControls = fs.readFileSync(path.join(ROOT_DIR, 'app/components/BetControls.jsx'), 'utf8');

        assert.ok(betControls.includes('bet-controls-row'));
        assert.ok(betControls.includes('bet-confirm-btn'));
        assert.ok(betControls.includes('Confirmar aposta'));

        assert.match(css, /\.bj-table-felt\s*\{[\s\S]*?min-height:\s*clamp\(/);
        assert.match(css, /@media\s*\(min-width:\s*1120px\)\s*\{[\s\S]*?\.bet-controls-row\s*\{[\s\S]*?flex-wrap:\s*nowrap/);
        assert.match(css, /@media\s*\(min-width:\s*1120px\)\s*and\s*\(max-height:\s*820px\)/);
    });

    it('REG-11 (P6): formatarMoedaBRL formata corretamente e mesa/header sincronizam carteira imediatamente em aposta, dobrar e fim de rodada', () => {
        assert.strictEqual(formatarMoedaBRL(950), '950,00');
        assert.strictEqual(formatarMoedaBRL(1250.5), '1.250,50');

        const mesaSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/(private)/mesa/[id]/page.jsx'), 'utf8');
        const headerSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/components/AppHeader.jsx'), 'utf8');
        const economiaCtxSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/context/EconomiaContext.jsx'), 'utf8');

        assert.ok(mesaSrc.includes('sincronizarMesaEconomia({ fichas: Number(dados.novoSaldo) })'));
        assert.ok(mesaSrc.includes('payloadSyncFim.fichas = Number(meuResultado.saldoFinal)'));
        assert.ok(headerSrc.includes('formatarMoedaBRL(tableBalance)'));
        assert.ok(headerSrc.includes('overrideFichas={tableBalance}'));
        assert.ok(economiaCtxSrc.includes('pendingMesaSyncRef'));
    });

    it('REG-12 (P7): AuthContext, EconomiaContext e Lobby invalidam sessão ao receber 401/403', () => {
        const authSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/context/AuthContext.jsx'), 'utf8');
        const ecoSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/context/EconomiaContext.jsx'), 'utf8');
        const lobbySrc = fs.readFileSync(path.join(ROOT_DIR, 'app/(private)/lobby/page.jsx'), 'utf8');

        assert.ok(authSrc.includes('/api/auth/me'));
        assert.ok(authSrc.includes('res.status === 401 || res.status === 403'));
        assert.ok(authSrc.includes('invalidarSessao()'));

        // Verifica que carregarEconomia, resgatarFichas e comprarPacote tratam 401/403 com invalidarSessao
        const ocorrencias401Eco = ecoSrc.match(/res\.status === 401 \|\| res\.status === 403/g) || [];
        assert.ok(
            ocorrencias401Eco.length >= 3,
            `EconomiaContext deve tratar 401/403 nos 3 endpoints (encontrado: ${ocorrencias401Eco.length})`
        );

        assert.ok(lobbySrc.includes('invalidarSessao'));
        assert.ok(lobbySrc.includes('resTodas.status === 401'));
        assert.ok(lobbySrc.includes('resMinhas?.status === 401'));
    });

    it('REG-13 (P8): .table-toast posicionado abaixo de header + subbar em desktop (120px), tablet 960px (148px) e mobile 640px (152px)', () => {
        const css = fs.readFileSync(path.join(ROOT_DIR, 'app/globals.css'), 'utf8');

        const baseToast = extractBraceBlock(css, '.table-toast {');
        assert.ok(baseToast, 'Regra base .table-toast deve existir');
        assert.match(baseToast, /position:\s*fixed;/);
        assert.match(baseToast, /top:\s*120px;/);

        const idx960 = css.indexOf('@media (max-width: 960px)');
        const idx640 = css.indexOf('@media (max-width: 640px)');
        assert.ok(idx960 !== -1 && idx640 !== -1, 'Media queries 960px e 640px devem existir');
        assert.ok(idx960 < idx640, '@media (max-width: 960px) deve vir antes de @media (max-width: 640px) na cascata');

        const block960 = extractBraceBlock(css, '@media (max-width: 960px)');
        const toast960 = extractBraceBlock(block960, '.table-toast');
        assert.ok(toast960, '@media (max-width: 960px) deve definir .table-toast para tablet com header quebrado');
        assert.match(toast960, /top:\s*148px;/);

        const block640 = extractBraceBlock(css, '@media (max-width: 640px)');
        const toast640 = extractBraceBlock(block640, '.table-toast');
        assert.ok(toast640, '@media (max-width: 640px) deve definir .table-toast para mobile');
        assert.match(toast640, /top:\s*152px;/);
        assert.match(toast640, /left:\s*16px;/);
        assert.match(toast640, /right:\s*16px;/);
        assert.match(toast640, /max-width:\s*none;/);

        // Mobile compacta header e subbar para evitar sobreposição nos indicadores
        assert.match(block640, /\.app-header-nav\s+\.nav-link\s*\{[\s\S]*?min-height:\s*32px;/);
        assert.match(block640, /\.table-subbar-inner\s*\{[\s\S]*?padding:\s*5px/);
    });

    it('REG-14 (P9): AGUARDANDO_REINICIO bloqueia apostas no backend e exibe "Aguardando reinício" sem controles ativos na UI', async () => {
        MockConnectionPool.customHandler = (sql) => {
            if (/UPDATE tb_rodada SET rod_dtfim = NOW\(\)/i.test(sql)) {
                return { affectedRows: 1 };
            }
            return [];
        };

        const io = createMockIo(SAL_ID, 1);
        const estado = BlackjackManager.obterEstadoSala(SAL_ID);
        estado.fase = 'APOSTAS';
        estado.rodId = 740;
        estado.deckId = 'deck_reg_14';
        estado.roundNonce = 1;
        estado.jogadores = [{ id: 9501, usuId: 9950, usuNome: 'P9 User', saldo: 1000 }];

        await BlackjackManager.finalizarFaseApostas(io, SAL_ID);

        assert.strictEqual(estado.fase, 'AGUARDANDO_REINICIO');
        const evEstado = io.emitted.find((e) => e.event === 'estado_jogo');
        assert.ok(evEstado);
        assert.strictEqual(evEstado.data.fase, 'AGUARDANDO_REINICIO');
        assert.strictEqual(evEstado.data.rodId, null);

        await assert.rejects(
            () => BlackjackManager.registrarAposta(io, SAL_ID, 9950, 50),
            /não está ativa/i
        );

        const mesaSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/(private)/mesa/[id]/page.jsx'), 'utf8');
        const betControlsSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/components/BetControls.jsx'), 'utf8');

        assert.match(mesaSrc, /AGUARDANDO_REINICIO:\s*'Aguardando reinício'/);
        assert.ok(mesaSrc.includes("if (estadoMesa.fase !== 'APOSTAS' || enviandoAposta || jaApostei) return;"));
        assert.ok(mesaSrc.includes('podeApostar={estadoMesa.fase === \'APOSTAS\'}'));
        assert.ok(mesaSrc.includes("estadoMesa.fase === 'AGUARDANDO_REINICIO'"));
        assert.ok(mesaSrc.includes('Aguardando reinício da rodada...'));

        assert.ok(betControlsSrc.includes('podeApostar = true'));
        assert.ok(betControlsSrc.includes('if (!podeApostar)'));
        assert.ok(betControlsSrc.includes('if (!podeApostar || !valorValido || enviandoAposta) return;'));
    });

    it('REG-15 (P10): ThemeContext usa theme-switching sem flash e globals.css transiciona color em header-economy-btn, btn-icon e btn-chip-util', () => {
        const themeCtxSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/context/ThemeContext.jsx'), 'utf8');
        const css = fs.readFileSync(path.join(ROOT_DIR, 'app/globals.css'), 'utf8');

        assert.ok(themeCtxSrc.includes("root.classList.add('theme-switching')"));
        assert.ok(themeCtxSrc.includes("root.setAttribute('data-theme', nextTheme)"));
        assert.ok(themeCtxSrc.includes('void root.offsetHeight'));
        assert.ok(themeCtxSrc.includes("root.classList.remove('theme-switching')"));
        assert.ok(themeCtxSrc.includes('requestAnimationFrame'));
        assert.ok(themeCtxSrc.includes('cancelAnimationFrame'));

        assert.match(css, /html\.theme-switching[\s\S]*?transition:\s*none\s*!important;/);

        for (const selector of ['.header-economy-btn', '.btn-icon', '.btn-chip-util']) {
            const rule = extractBraceBlock(css, `${selector} {`);
            assert.ok(rule, `Regra ${selector} deve existir em globals.css`);
            const transitionMatch = rule.match(/transition:\s*([^;]+);/);
            assert.ok(transitionMatch, `${selector} deve declarar transition`);
            assert.match(
                transitionMatch[1],
                /\bcolor\b/,
                `${selector} deve incluir "color" na transição para evitar flash branco-sobre-branco`
            );
        }
    });

    it('REG-16 (P11): EconomiaModal e Fichas usam concordância "Falta 1 moeda" / "Faltam N moedas" e modal-card-economy cabe sem cortes', () => {
        const modalSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/components/EconomiaModal.jsx'), 'utf8');
        const fichasSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/(private)/fichas/page.jsx'), 'utf8');
        const css = fs.readFileSync(path.join(ROOT_DIR, 'app/globals.css'), 'utf8');

        for (const [label, src] of [['EconomiaModal.jsx', modalSrc], ['fichas/page.jsx', fichasSrc]]) {
            assert.match(
                src,
                /faltam === 1 \? 'Falta' : 'Faltam'/,
                `${label} deve concordar singular/plural ("Falta" vs "Faltam")`
            );
            assert.match(
                src,
                /faltam === 1 \? 'moeda' : 'moedas'/,
                `${label} deve concordar "moeda" vs "moedas"`
            );
            assert.ok(!src.includes('Moeda(s) 21'), `${label} não deve usar texto ambíguo "Moeda(s) 21"`);
        }

        const modalRule = extractBraceBlock(css, '.modal-card-economy {');
        assert.ok(modalRule, '.modal-card-economy deve existir');
        assert.match(modalRule, /max-height:\s*92dvh;/);
        assert.match(modalRule, /overflow-y:\s*auto;/);
        assert.match(modalRule, /gap:\s*var\(--space-3\);/);

        const block640 = extractBraceBlock(css, '@media (max-width: 640px)');
        assert.match(block640, /\.modal-card-economy\s*\{[\s\S]*?max-height:\s*calc\(100dvh - 32px\);/);
        assert.match(block640, /\.economy-packages-grid[\s\S]*?\.economy-modal-stats[\s\S]*?grid-template-columns:\s*1fr;/);
    });

    it('REG-17 (P12): Home exibe copy atualizada e todos os <Link> dinâmicos para /mesa/... usam prefetch={false}', () => {
        const homeSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/page.jsx'), 'utf8');

        for (const trecho of [
            'Pedir (Hit)',
            'Parar (Stand)',
            'Dobrar (Double Down)',
            '12 jogadores',
            'Moedas 21',
            '+400 fichas',
            '12h'
        ]) {
            assert.ok(homeSrc.includes(trecho), `Home deve conter "${trecho}"`);
        }

        const jsxFiles = [];
        const walk = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) walk(full);
                else if (entry.name.endsWith('.jsx') || entry.name.endsWith('.tsx')) jsxFiles.push(full);
            }
        };
        walk(path.join(ROOT_DIR, 'app'));

        let linksMesaEncontrados = 0;
        for (const filePath of jsxFiles) {
            const content = fs.readFileSync(filePath, 'utf8');
            const linkMatches = content.match(/<Link[\s\S]*?>/g) || [];
            for (const tag of linkMatches) {
                if (/href=\{?[`'"]\/mesa\//.test(tag)) {
                    linksMesaEncontrados += 1;
                    assert.match(
                        tag,
                        /prefetch=\{false\}/,
                        `Link para /mesa/... em ${path.relative(ROOT_DIR, filePath)} deve ter prefetch={false} para evitar net::ERR_ABORTED`
                    );
                }
            }
        }
        assert.ok(linksMesaEncontrados >= 2, 'Lobby e Fichas devem conter links dinâmicos para /mesa/... cobertos por prefetch={false}');
    });
});
