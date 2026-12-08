import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import EventEmitter from 'node:events';

import BlackjackManager from '../sockets/blackjackManager.js';
import jogoSocket from '../sockets/jogoSocket.js';
import DeckService from '../services/deckService.js';
import SalaController from '../controllers/salaController.js';
import ApostaRepository from '../repositories/ApostaRepository.js';
import { MockConnectionPool } from './mockPool.js';

const round2 = (v) => Math.round(Number(v) * 100) / 100;

function createCardFromCode(code, visivel = 'S') {
    const upper = String(code).toUpperCase();
    const suitChar = upper.slice(-1);
    const rankStr = upper.slice(0, -1);
    const suitMap = { S: 'SPADES', H: 'HEARTS', D: 'DIAMONDS', C: 'CLUBS' };
    const valueTextMap = { A: 'ACE', K: 'KING', Q: 'QUEEN', J: 'JACK', '0': '10', '10': '10' };
    const valorOriginal = valueTextMap[rankStr] || rankStr;
    const valor =
        rankStr === 'A'
            ? 11
            : ['K', 'Q', 'J', '0', '10'].includes(rankStr)
              ? 10
              : Number(rankStr) || 0;

    return {
        code: upper === '10S' || upper.startsWith('10') ? `0${suitChar}` : upper,
        codigo: upper,
        imagem: `https://deckofcardsapi.com/static/img/${upper}.png`,
        image: `https://deckofcardsapi.com/static/img/${upper}.png`,
        valor,
        value: valorOriginal,
        valorOriginal,
        naipe: suitMap[suitChar] || 'SPADES',
        suit: suitMap[suitChar] || 'SPADES',
        visivel
    };
}

function createInMemoryDb({
    salas = [{ sal_id: 10, sal_nome: 'Mesa Audit', usu_id: 1, criador_nome: 'Alice' }],
    participantes = [],
    faultInjector = null
} = {}) {
    const state = {
        salas: salas.map((s) => ({ ...s })),
        participantes: participantes.map((p) => ({
            par_dtentrada: new Date(),
            par_dtsaida: null,
            ...p,
            par_saldo: round2(p.par_saldo)
        })),
        rodadas: [],
        apostas: [],
        cartas: [],
        turnos: [],
        nextRodId: 100,
        nextApoId: 1,
        nextCarId: 1,
        nextTurId: 1,
        nextParId: 100
    };

    const handler = (sql, vals = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();

        // SalaRepository
        if (norm.includes('FROM tb_sala') && norm.includes('WHERE s.sal_id = ?')) {
            const salId = Number(vals[0]);
            return state.salas.filter((s) => Number(s.sal_id) === salId);
        }
        if (norm.includes('FROM ( SELECT s.sal_id')) {
            return [];
        }

        // ParticipanteRepository
        if (norm.includes('COALESCE(MAX(par_ordem), 0) + 1 AS proxima_ordem')) {
            const salId = Number(vals[0]);
            const ativos = state.participantes.filter(
                (p) => Number(p.sal_id) === salId && p.par_dtsaida === null
            );
            const maxOrdem = ativos.reduce((m, p) => Math.max(m, Number(p.par_ordem || 0)), 0);
            return [{ proxima_ordem: maxOrdem + 1 }];
        }
        if (norm.startsWith('INSERT INTO tb_participante')) {
            const [ordem, salId, usuId] = vals;
            const par_id = ++state.nextParId;
            state.participantes.push({
                par_id,
                par_dtentrada: new Date(),
                par_dtsaida: null,
                par_ordem: ordem,
                par_saldo: 1000.0,
                sal_id: Number(salId),
                usu_id: Number(usuId),
                usu_nome: `User${usuId}`
            });
            return { insertId: par_id, affectedRows: 1 };
        }
        if (norm.includes('FROM tb_participante p') && norm.includes('WHERE p.par_id = ?')) {
            const parId = Number(vals[0]);
            return state.participantes.filter((p) => Number(p.par_id) === parId);
        }
        if (
            norm.includes('FROM tb_participante p') &&
            norm.includes('WHERE p.sal_id = ? AND p.usu_id = ? AND p.par_dtsaida IS NULL')
        ) {
            const [salId, usuId] = vals.map(Number);
            return state.participantes.filter(
                (p) => Number(p.sal_id) === salId && Number(p.usu_id) === usuId && p.par_dtsaida === null
            );
        }
        if (
            norm.includes('FROM tb_participante p') &&
            norm.includes('WHERE p.sal_id = ? AND p.par_dtsaida IS NULL')
        ) {
            const salId = Number(vals[0]);
            return state.participantes
                .filter((p) => Number(p.sal_id) === salId && p.par_dtsaida === null)
                .sort((a, b) => a.par_ordem - b.par_ordem);
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('par_saldo = par_saldo - ?')) {
            const [debito, parId, cond] = vals.map(Number);
            const p = state.participantes.find((x) => Number(x.par_id) === parId);
            if (!p || p.par_saldo < cond) {
                return { affectedRows: 0 };
            }
            p.par_saldo = round2(p.par_saldo - debito);
            return { affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('par_saldo = par_saldo + ?')) {
            const [credito, parId] = vals.map(Number);
            const p = state.participantes.find((x) => Number(x.par_id) === parId);
            if (!p) return { affectedRows: 0 };
            p.par_saldo = round2(p.par_saldo + credito);
            return { affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('WHERE usu_id = ? AND sal_id = ?')) {
            const [usuId, salId] = vals.map(Number);
            let affected = 0;
            for (const p of state.participantes) {
                if (Number(p.usu_id) === usuId && Number(p.sal_id) === salId && p.par_dtsaida === null) {
                    p.par_dtsaida = new Date();
                    affected += 1;
                }
            }
            return { affectedRows: affected };
        }

        // RodadaRepository
        if (norm.startsWith('INSERT INTO tb_rodada')) {
            const [codigoBaralho, salId] = vals;
            const rod_id = ++state.nextRodId;
            state.rodadas.push({
                rod_id,
                rod_codigobaralho: codigoBaralho,
                rod_dtinicio: new Date(),
                rod_dtfim: null,
                sal_id: Number(salId)
            });
            return { insertId: rod_id, affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_rodada SET rod_dtfim = NOW()')) {
            const rodId = Number(vals[0]);
            const rod = state.rodadas.find((r) => Number(r.rod_id) === rodId && r.rod_dtfim === null);
            if (!rod) return { affectedRows: 0 };
            rod.rod_dtfim = new Date();
            return { affectedRows: 1 };
        }
        if (norm.includes('FROM tb_rodada WHERE rod_id = ?')) {
            const rodId = Number(vals[0]);
            return state.rodadas.filter((r) => Number(r.rod_id) === rodId);
        }

        // ApostaRepository
        if (norm.startsWith('INSERT INTO tb_aposta')) {
            const [valor, parId, rodId] = vals;
            if (rodId === null || rodId === undefined) {
                throw new Error('INTEGRITY_VIOLATION: tb_aposta.rod_id cannot be NULL');
            }
            const apo_id = ++state.nextApoId;
            state.apostas.push({
                apo_id,
                apo_valor: round2(valor),
                par_id: Number(parId),
                rod_id: Number(rodId)
            });
            return { insertId: apo_id, affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_aposta SET apo_valor = apo_valor + ?')) {
            const [adicional, parId, rodId] = vals.map(Number);
            const apo = state.apostas.find(
                (a) => Number(a.par_id) === parId && Number(a.rod_id) === rodId
            );
            if (!apo) return { affectedRows: 0 };
            apo.apo_valor = round2(apo.apo_valor + adicional);
            return { affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_aposta SET apo_valor = ?')) {
            const [valor, apoId] = vals;
            const apo = state.apostas.find((a) => Number(a.apo_id) === Number(apoId));
            if (!apo) return { affectedRows: 0 };
            apo.apo_valor = round2(valor);
            return { affectedRows: 1 };
        }
        if (norm.includes('FROM tb_aposta WHERE par_id = ? AND rod_id = ?')) {
            const [parId, rodId] = vals.map(Number);
            return state.apostas.filter(
                (a) => Number(a.par_id) === parId && Number(a.rod_id) === rodId
            );
        }

        // CartaRepository
        if (norm.includes('COALESCE(MAX(car_ordem), 0) + 1 AS proxima_ordem')) {
            const rodId = Number(vals[0]);
            const maxOrdem = state.cartas
                .filter((c) => Number(c.rod_id) === rodId)
                .reduce((m, c) => Math.max(m, Number(c.car_ordem || 0)), 0);
            return [{ proxima_ordem: maxOrdem + 1 }];
        }
        if (norm.startsWith('INSERT INTO tb_carta')) {
            if (faultInjector?.onInsertCarta) {
                faultInjector.onInsertCarta(vals);
            }
            const [codigo, imagem, ordem, visivel, valor, naipe, parId, rodId] = vals;
            if (rodId === null || rodId === undefined) {
                throw new Error('INTEGRITY_VIOLATION: tb_carta.rod_id cannot be NULL');
            }
            const car_id = ++state.nextCarId;
            state.cartas.push({
                car_id,
                car_codigo: codigo,
                car_imagem: imagem,
                car_ordem: ordem,
                car_visivel: visivel,
                car_valor: valor,
                car_naipe: naipe,
                par_id: parId === null || parId === undefined ? null : Number(parId),
                rod_id: Number(rodId)
            });
            return { insertId: car_id, affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_carta SET car_visivel = \'S\'')) {
            const rodId = Number(vals[0]);
            let affected = 0;
            for (const c of state.cartas) {
                if (Number(c.rod_id) === rodId && c.par_id === null && c.car_visivel === 'N') {
                    c.car_visivel = 'S';
                    affected += 1;
                }
            }
            return { affectedRows: affected };
        }
        if (norm.includes('FROM tb_carta') && norm.includes('par_id IS NULL')) {
            const rodId = Number(vals[0]);
            return state.cartas
                .filter((c) => Number(c.rod_id) === rodId && c.par_id === null)
                .sort((a, b) => a.car_ordem - b.car_ordem);
        }
        if (norm.includes('FROM tb_carta') && norm.includes('WHERE rod_id = ? AND par_id = ?')) {
            const [rodId, parId] = vals.map(Number);
            return state.cartas
                .filter((c) => Number(c.rod_id) === rodId && Number(c.par_id) === parId)
                .sort((a, b) => a.car_ordem - b.car_ordem);
        }

        // TurnoRepository
        if (norm.startsWith('INSERT INTO tb_turno')) {
            const [somaCartas, status, parId, rodId] = vals;
            if (rodId === null || rodId === undefined) {
                throw new Error('INTEGRITY_VIOLATION: tb_turno.rod_id cannot be NULL');
            }
            const tur_id = ++state.nextTurId;
            state.turnos.push({
                tur_id,
                tur_somacartas: somaCartas,
                tur_status: status,
                par_id: parId === null || parId === undefined ? null : Number(parId),
                rod_id: Number(rodId)
            });
            return { insertId: tur_id, affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_turno') && norm.includes('par_id IS NULL')) {
            const [somaCartas, status, rodId] = vals;
            let affected = 0;
            for (const t of state.turnos) {
                if (Number(t.rod_id) === Number(rodId) && t.par_id === null) {
                    t.tur_somacartas = somaCartas;
                    t.tur_status = status;
                    affected += 1;
                }
            }
            return { affectedRows: affected };
        }
        if (norm.includes('UPDATE tb_turno') && norm.includes('WHERE rod_id = ? AND par_id = ?')) {
            const [somaCartas, status, rodId, parId] = vals;
            let affected = 0;
            for (const t of state.turnos) {
                if (Number(t.rod_id) === Number(rodId) && Number(t.par_id) === Number(parId)) {
                    t.tur_somacartas = somaCartas;
                    t.tur_status = status;
                    affected += 1;
                }
            }
            return { affectedRows: affected };
        }
        if (norm.includes('FROM tb_turno') && norm.includes('par_id IS NULL')) {
            const rodId = Number(vals[0]);
            return state.turnos.filter((t) => Number(t.rod_id) === rodId && t.par_id === null);
        }
        if (norm.includes('FROM tb_turno') && norm.includes('WHERE rod_id = ? AND par_id = ?')) {
            const [rodId, parId] = vals.map(Number);
            return state.turnos.filter(
                (t) => Number(t.rod_id) === rodId && Number(t.par_id) === parId
            );
        }

        return [];
    };

    return { state, handler };
}

function createMockIo({ salId = 10, connectedSockets = 1 } = {}) {
    const emitted = [];
    const rooms = new Map();
    const socketInstances = new Map();

    if (connectedSockets > 0) {
        const roomSet = new Set();
        for (let i = 1; i <= connectedSockets; i++) {
            roomSet.add(`sock_${i}`);
        }
        rooms.set(`sala_${salId}`, roomSet);
    }

    const middlewares = [];
    const connectionHandlers = [];

    const io = {
        emitted,
        sockets: {
            adapter: { rooms }
        },
        use(fn) {
            middlewares.push(fn);
        },
        on(event, fn) {
            if (event === 'connection') {
                connectionHandlers.push(fn);
            }
        },
        to(room) {
            return {
                emit(event, data) {
                    emitted.push({ room, event, data });
                }
            };
        },
        emit(event, data) {
            emitted.push({ room: null, event, data });
        },
        in(room) {
            return {
                async fetchSockets() {
                    const set = rooms.get(room);
                    if (!set) return [];
                    return Array.from(set)
                        .map((id) => socketInstances.get(id))
                        .filter(Boolean);
                },
                socketsLeave(r) {
                    rooms.delete(r);
                }
            };
        },
        connectMockSocket({ id, usuId, usuNome }) {
            const socket = new EventEmitter();
            socket.id = id;
            socket.usuario = { id: usuId, nome: usuNome };
            socket.handshake = { auth: {}, query: {} };
            socket.salIdAtual = null;
            socket.emittedSelf = [];
            const origEmit = socket.emit.bind(socket);
            socket.join = (room) => {
                if (!rooms.has(room)) {
                    rooms.set(room, new Set());
                }
                rooms.get(room).add(socket.id);
            };
            socket.leave = (room) => {
                const set = rooms.get(room);
                if (set) {
                    set.delete(socket.id);
                    if (set.size === 0) rooms.delete(room);
                }
            };
            socket.emitClient = (event, data) => {
                socket.emittedSelf.push({ event, data });
            };
            socket.triggerClientEvent = async (event, payload) => {
                const listeners = socket.listeners(event);
                for (const fn of listeners) {
                    await fn(payload);
                }
            };
            socket.triggerDisconnect = async () => {
                for (const [room, set] of rooms.entries()) {
                    set.delete(socket.id);
                    if (set.size === 0) rooms.delete(room);
                }
                const listeners = socket.listeners('disconnect');
                for (const fn of listeners) {
                    await fn();
                }
            };
            socketInstances.set(socket.id, socket);
            for (const h of connectionHandlers) {
                h(socket);
            }
            // Intercept outgoing socket.emit only after handlers attach? Keep EventEmitter.emit intact for trigger
            const rawEmit = socket.emit;
            socket.emit = (event, ...args) => {
                if (event === 'erro_jogo' || event === 'sala_encerrada') {
                    socket.emittedSelf.push({ event, data: args[0] });
                    return true;
                }
                return rawEmit.call(socket, event, ...args);
            };
            return socket;
        }
    };

    return io;
}

async function flushAsync(cycles = 10) {
    for (let i = 0; i < cycles; i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
}

describe('[SONNET-AUDIT] Gameplay, FSM, Concurrency, Payouts & Shared Math', () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
        BlackjackManager.resetarEstadoSala(10);
        MockConnectionPool.allLogs = [];
        MockConnectionPool.lastInsertId = 0;
        MockConnectionPool.customHandler = null;
        global.fetch = async () => {
            throw new Error('Real network disabled in NODE_ENV=test');
        };
    });

    afterEach((t) => {
        BlackjackManager.resetarEstadoSala(10);
        MockConnectionPool.customHandler = null;
        t.mock.restoreAll();
        global.fetch = originalFetch;
    });

    // =========================================================================
    // 1. FSM & CONCORRÊNCIA CRÍTICA
    // =========================================================================
    describe('1. FSM & Concorrência Crítica', () => {
        it('FSM-01: Entrada dupla concorrente (StrictMode/F5) cria apenas 1 rodada, 1 evento e 1 timer', async (t) => {
            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            MockConnectionPool.customHandler = db.handler;
            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const timerSpy = t.mock.method(BlackjackManager, 'agendarTimer');

            await Promise.all([
                BlackjackManager.jogadorEntrou(io, 10),
                BlackjackManager.jogadorEntrou(io, 10)
            ]);

            const estado = BlackjackManager.obterEstadoSala(10);
            const eventosAposta = io.emitted.filter((e) => e.event === 'fase_apostas_iniciada');

            assert.strictEqual(db.state.rodadas.length, 1, 'Deve criar exatamente 1 rodada em tb_rodada');
            assert.strictEqual(eventosAposta.length, 1, 'Deve emitir exatamente 1 evento fase_apostas_iniciada');
            assert.strictEqual(timerSpy.mock.callCount(), 1, 'Deve agendar exatamente 1 timer de apostas');
            assert.strictEqual(estado.fase, 'APOSTAS');
            assert.ok(estado.timer !== null, 'Timer ativo deve estar presente');
            assert.strictEqual(eventosAposta[0].data.rodId, estado.rodId);
            assert.strictEqual(eventosAposta[0].data.tempoSegundos, 15);
            assert.strictEqual(typeof eventosAposta[0].data.deadlineMs, 'number');
        });

        it('FSM-02: finalizarFaseApostas com 0 apostadores finaliza rodId, define rodId=null, muda para AGUARDANDO_REINICIO e rejeita aposta posterior', async () => {
            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 500, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({
                rod_id: 42,
                rod_codigobaralho: 'local_deck_42',
                rod_dtinicio: new Date(),
                rod_dtfim: null,
                sal_id: 10
            });
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'APOSTAS';
            estado.rodId = 42;
            estado.deckId = 'local_deck_42';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 500 }];

            await BlackjackManager.finalizarFaseApostas(io, 10);

            assert.ok(db.state.rodadas[0].rod_dtfim !== null, 'Rodada deve ser finalizada no banco');
            assert.strictEqual(estado.rodId, null, 'rodId deve ser limpo para null');
            assert.strictEqual(estado.deckId, null, 'deckId deve ser limpo para null');
            assert.strictEqual(estado.fase, 'AGUARDANDO_REINICIO', 'Fase deve ir para AGUARDANDO_REINICIO e nunca APOSTAS');

            const msgMesa = io.emitted.find((e) => e.event === 'mensagem_mesa');
            assert.ok(msgMesa, 'Deve emitir mensagem_mesa');
            assert.strictEqual(msgMesa.data.rodId, null);

            await assert.rejects(
                () => BlackjackManager.registrarAposta(io, 10, 1, 50),
                (err) => err.message.includes('fase de apostas não está ativa')
            );
            assert.strictEqual(db.state.participantes[0].par_saldo, 500, 'Saldo não pode ser debitado');
        });

        it('FSM-03: Sala vazia no Socket.IO v4 (rooms.get === undefined) volta para AGUARDANDO_JOGADORES sem loop infinito', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 500, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({
                rod_id: 77,
                rod_codigobaralho: 'local_deck_77',
                rod_dtinicio: new Date(),
                rod_dtfim: null,
                sal_id: 10
            });
            MockConnectionPool.customHandler = db.handler;

            // Sala vazia -> rooms.get('sala_10') === undefined
            const io = createMockIo({ salId: 10, connectedSockets: 0 });
            assert.strictEqual(io.sockets.adapter.rooms.get('sala_10'), undefined);

            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'APOSTAS';
            estado.rodId = 77;
            estado.deckId = 'local_deck_77';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 500 }];

            await BlackjackManager.finalizarFaseApostas(io, 10);
            assert.strictEqual(estado.fase, 'AGUARDANDO_JOGADORES');
            assert.strictEqual(estado.rodId, null);
            assert.strictEqual(estado.timer, null, 'Não deve agendar timer de reinício quando sala está vazia');

            // Também valida timer de 5s após FINALIZADA com sala vazia
            db.state.rodadas.push({
                rod_id: 78,
                rod_codigobaralho: 'local_deck_78',
                rod_dtinicio: new Date(),
                rod_dtfim: null,
                sal_id: 10
            });
            estado.rodId = 78;
            estado.jogadores = [];
            await BlackjackManager.apurarResultados(io, 10, 18, false, false);
            assert.strictEqual(estado.fase, 'FINALIZADA');

            t.mock.timers.tick(5000);
            await flushAsync();

            assert.strictEqual(estado.fase, 'AGUARDANDO_JOGADORES');
            assert.strictEqual(estado.rodId, null);
            assert.strictEqual(db.state.rodadas.length, 2, 'Não deve criar nova rodada com sala vazia');
            t.mock.timers.reset();
        });

        it('FSM-04: Entrante tardio durante APOSTAS é bloqueado sem perder saldo nem inserir aposta', async () => {
            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 800, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            MockConnectionPool.customHandler = db.handler;
            const io = createMockIo({ salId: 10, connectedSockets: 2 });

            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'APOSTAS';
            estado.rodId = 101;
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 1000 }]; // Bob entrou tarde

            await assert.rejects(
                () => BlackjackManager.registrarAposta(io, 10, 2, 100),
                (err) => err.message.includes('Rodada de apostas já iniciada')
            );

            const bob = db.state.participantes.find((p) => p.usu_id === 2);
            assert.strictEqual(bob.par_saldo, 800, 'Saldo do entrante tardio não deve ser debitado');
            assert.strictEqual(db.state.apostas.length, 0, 'Nenhuma aposta deve ser inserida');
        });

        it('FSM-05: Arredondamento de aposta para 2 casas decimais e rejeição de valores inválidos', async () => {
            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 1000, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            MockConnectionPool.customHandler = db.handler;
            const io = createMockIo({ salId: 10, connectedSockets: 2 });

            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'APOSTAS';
            estado.rodId = 102;
            estado.jogadores = [
                { id: 1, usuId: 1, usuNome: 'Alice', saldo: 1000 },
                { id: 2, usuId: 2, usuNome: 'Bob', saldo: 1000 }
            ];

            for (const invalido of [9.999, 0, -20, NaN, Infinity, -Infinity, 'abc', null, '']) {
                await assert.rejects(() => BlackjackManager.registrarAposta(io, 10, 1, invalido));
            }
            assert.strictEqual(db.state.participantes[0].par_saldo, 1000);

            await BlackjackManager.registrarAposta(io, 10, 1, 25.556);
            assert.strictEqual(db.state.apostas[0].apo_valor, 25.56);
            assert.strictEqual(db.state.participantes[0].par_saldo, 974.44);
            const ev = io.emitted.find((e) => e.event === 'aposta_registrada');
            assert.strictEqual(ev.data.valor, 25.56);
            assert.strictEqual(ev.data.novoSaldo, 974.44);
        });
    });

    // =========================================================================
    // 2. TURNOS, BUST, AUTO-STAND E LOCK DE ERRO
    // =========================================================================
    describe('2. Turnos, Bust (5+9+2+K=26), Auto-Stand e Lock de Erro', () => {
        it('TURN-06: 5+9+2+K=26 mantém Estourou, limpa timer imediatamente e bloqueia auto-stand atrasado sem TypeError', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({
                rod_id: 201,
                rod_codigobaralho: 'mock_deck_bust',
                rod_dtinicio: new Date(),
                rod_dtfim: null,
                sal_id: 10
            });
            db.state.apostas.push({ apo_id: 1, apo_valor: 100, par_id: 1, rod_id: 201 });
            db.state.turnos.push(
                { tur_id: 1, tur_somacartas: 16, tur_status: 'Jogando', par_id: 1, rod_id: 201 },
                { tur_id: 2, tur_somacartas: 10, tur_status: 'Jogando', par_id: null, rod_id: 201 }
            );
            db.state.cartas.push(
                { car_id: 1, car_codigo: '5S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 5, car_naipe: 'SPADES', par_id: 1, rod_id: 201 },
                { car_id: 2, car_codigo: '9H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 9, car_naipe: 'HEARTS', par_id: 1, rod_id: 201 },
                { car_id: 3, car_codigo: '2D', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 2, car_naipe: 'DIAMONDS', par_id: 1, rod_id: 201 },
                { car_id: 4, car_codigo: 'KH', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 10, car_naipe: 'HEARTS', par_id: null, rod_id: 201 },
                { car_id: 5, car_codigo: '7S', car_imagem: '', car_ordem: 5, car_visivel: 'N', car_valor: 7, car_naipe: 'SPADES', par_id: null, rod_id: 201 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.rodId = 201;
            estado.deckId = 'mock_deck_bust';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 900 }];
            estado.apostas.set(1, 100);

            await BlackjackManager.avancarParaProximoTurno(io, 10, 0);
            assert.ok(estado.timer !== null, 'Timer de auto-stand (20s) deve estar ativo');

            let timerEstavaLimpoAntesDoAwait = false;
            t.mock.method(DeckService, 'comprarCartas', async () => {
                timerEstavaLimpoAntesDoAwait = estado.timer === null;
                return [createCardFromCode('KC')];
            });

            // Simula quase o estouro dos 20s antes de pedir carta
            t.mock.timers.tick(19999);
            await BlackjackManager.pedirCarta(io, 10, 1);

            assert.strictEqual(timerEstavaLimpoAntesDoAwait, true, 'Timer antigo deve ser limpo imediatamente antes de qualquer await');
            assert.strictEqual(estado.statusJogadores.get(1), 'Estourou');

            const evCarta = io.emitted.find((e) => e.event === 'carta_distribuida');
            assert.strictEqual(evCarta.data.rodId, 201);
            assert.strictEqual(evCarta.data.soma, 26);
            assert.strictEqual(evCarta.data.estourou, true);
            assert.strictEqual(evCarta.data.pontuacaoInfo.estourou, true);
            assert.strictEqual(evCarta.data.podeDobrar, false);

            const evBust = io.emitted.find((e) => e.event === 'jogador_estourou');
            assert.ok(evBust, 'Deve emitir jogador_estourou');
            assert.strictEqual(evBust.data.rodId, 201);
            assert.strictEqual(evBust.data.usuNome, 'Alice');
            assert.strictEqual(evBust.data.soma, 26);

            // Avança 20s: timer antigo NÃO pode emitir jogador_autostand nem sobrescrever 'Estourou'
            t.mock.timers.tick(20000);
            await flushAsync();

            const autostands = io.emitted.filter((e) => e.event === 'jogador_autostand');
            assert.strictEqual(autostands.length, 0, 'Timer antigo NÃO pode disparar jogador_autostand após bust');
            assert.strictEqual(estado.statusJogadores.get(1), 'Estourou', 'Status Estourou não pode ser sobrescrito');
            t.mock.timers.reset();
        });

        it('TURN-07: Erro no catch de pedirCarta desbloqueia jogadorTurnoAtual.bloqueado e permite nova ação', async (t) => {
            let falharInsert = true;
            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }],
                faultInjector: {
                    onInsertCarta: () => {
                        if (falharInsert) {
                            throw new Error('Simulated DB insert failure');
                        }
                    }
                }
            });
            db.state.rodadas.push({ rod_id: 202, rod_codigobaralho: 'd202', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.turnos.push({ tur_id: 1, tur_somacartas: 11, tur_status: 'Jogando', par_id: 1, rod_id: 202 });
            db.state.cartas.push(
                { car_id: 1, car_codigo: '5S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 5, car_naipe: 'SPADES', par_id: 1, rod_id: 202 },
                { car_id: 2, car_codigo: '6H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 6, car_naipe: 'HEARTS', par_id: 1, rod_id: 202 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 202;
            estado.deckId = 'd202';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 1000 }];
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };

            t.mock.method(DeckService, 'comprarCartas', async () => [createCardFromCode('8D')]);

            await assert.rejects(
                () => BlackjackManager.pedirCarta(io, 10, 1),
                (err) => err.message === 'Simulated DB insert failure'
            );

            assert.strictEqual(estado.jogadorTurnoAtual.bloqueado, false, 'finally deve desbloquear jogador após falha');

            falharInsert = false;
            await BlackjackManager.pedirCarta(io, 10, 1);
            const evCarta = io.emitted.find((e) => e.event === 'carta_distribuida');
            assert.strictEqual(evCarta.data.soma, 19);
        });

        it('TURN-08: Cravar 21 no Hit (3+ cartas) grava status "21!" e emite jogador_stand com motivo "21"', async (t) => {
            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({ rod_id: 203, rod_codigobaralho: 'd203', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.turnos.push({ tur_id: 1, tur_somacartas: 13, tur_status: 'Jogando', par_id: 1, rod_id: 203 });
            db.state.cartas.push(
                { car_id: 1, car_codigo: '7S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 7, car_naipe: 'SPADES', par_id: 1, rod_id: 203 },
                { car_id: 2, car_codigo: '6H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 6, car_naipe: 'HEARTS', par_id: 1, rod_id: 203 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 203;
            estado.deckId = 'd203';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 1000 }];
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };

            t.mock.method(DeckService, 'comprarCartas', async () => [createCardFromCode('8C')]);

            await BlackjackManager.pedirCarta(io, 10, 1);

            assert.strictEqual(estado.statusJogadores.get(1), '21!');
            const evCarta = io.emitted.find((e) => e.event === 'carta_distribuida');
            assert.strictEqual(evCarta.data.soma, 21);
            assert.strictEqual(evCarta.data.pontuacaoInfo.blackjack, false, '21 de 3 cartas NÃO é Blackjack Natural');
            const evStand = io.emitted.find((e) => e.event === 'jogador_stand');
            assert.strictEqual(evStand.data.motivo, '21');
            assert.strictEqual(evStand.data.rodId, 203);
        });
    });

    // =========================================================================
    // 3. BOTÃO DOBRAR (dobrarAposta)
    // =========================================================================
    describe('3. Botão Dobrar (dobrarAposta)', () => {
        it('DBL-01: Bloqueia dobrar fora de turno, com 3+ cartas ou com saldo insuficiente sem debitar nem travar jogador', async () => {
            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 50, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 1000, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            db.state.rodadas.push({ rod_id: 301, rod_codigobaralho: 'd301', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.apostas.push({ apo_id: 1, apo_valor: 100, par_id: 1, rod_id: 301 });
            db.state.cartas.push(
                { car_id: 1, car_codigo: '5S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 5, car_naipe: 'SPADES', par_id: 1, rod_id: 301 },
                { car_id: 2, car_codigo: '6H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 6, car_naipe: 'HEARTS', par_id: 1, rod_id: 301 },
                { car_id: 3, car_codigo: '2D', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 2, car_naipe: 'DIAMONDS', par_id: 1, rod_id: 301 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 2 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 301;
            estado.deckId = 'd301';
            estado.jogadores = [
                { id: 1, usuId: 1, usuNome: 'Alice', saldo: 50 },
                { id: 2, usuId: 2, usuNome: 'Bob', saldo: 1000 }
            ];
            estado.apostas.set(1, 100);
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: false };

            // Fora da fase TURNOS
            estado.fase = 'APOSTAS';
            await assert.rejects(
                () => BlackjackManager.dobrarAposta(io, 10, 1),
                (err) => err.message.includes('Não está na fase de turnos')
            );
            estado.fase = 'TURNOS';

            // Bob tentando dobrar fora do turno
            await assert.rejects(
                () => BlackjackManager.dobrarAposta(io, 10, 2),
                (err) => err.message.includes('Não é o seu turno')
            );

            // Alice com 3 cartas
            await assert.rejects(
                () => BlackjackManager.dobrarAposta(io, 10, 1),
                (err) => err.message.includes('exatamente 2 cartas')
            );
            assert.strictEqual(estado.jogadorTurnoAtual.bloqueado, false);

            // Remove a 3ª carta, mas saldo é 50 < aposta 100
            db.state.cartas.pop();
            await assert.rejects(
                () => BlackjackManager.dobrarAposta(io, 10, 1),
                (err) => err.message.includes('Saldo insuficiente')
            );
            assert.strictEqual(estado.jogadorTurnoAtual.bloqueado, false);
            assert.strictEqual(db.state.participantes[0].par_saldo, 50);
            assert.strictEqual(db.state.apostas[0].apo_valor, 100);
        });

        it('DBL-02: Caso válido (<= 21) debita +1x, soma em tb_aposta, compra 1 carta, emite dobrada:true e encerra turno', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 950, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 1000, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            db.state.rodadas.push({ rod_id: 302, rod_codigobaralho: 'd302', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.apostas.push({ apo_id: 1, apo_valor: 50, par_id: 1, rod_id: 302 });
            db.state.turnos.push(
                { tur_id: 1, tur_somacartas: 11, tur_status: 'Jogando', par_id: 1, rod_id: 302 },
                { tur_id: 2, tur_somacartas: 18, tur_status: 'Jogando', par_id: 2, rod_id: 302 }
            );
            db.state.cartas.push(
                { car_id: 1, car_codigo: '6S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 6, car_naipe: 'SPADES', par_id: 1, rod_id: 302 },
                { car_id: 2, car_codigo: '5H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 5, car_naipe: 'HEARTS', par_id: 1, rod_id: 302 },
                { car_id: 3, car_codigo: '10S', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 2, rod_id: 302 },
                { car_id: 4, car_codigo: '8C', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 8, car_naipe: 'CLUBS', par_id: 2, rod_id: 302 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 2 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 302;
            estado.deckId = 'd302';
            estado.jogadores = [
                { id: 1, usuId: 1, usuNome: 'Alice', saldo: 950 },
                { id: 2, usuId: 2, usuNome: 'Bob', saldo: 1000 }
            ];
            estado.apostas.set(1, 50);
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };

            const comprarSpy = t.mock.method(DeckService, 'comprarCartas', async () => [createCardFromCode('9D')]);

            await BlackjackManager.dobrarAposta(io, 10, 1);

            assert.strictEqual(comprarSpy.mock.callCount(), 1);
            assert.strictEqual(comprarSpy.mock.calls[0].arguments[1], 1);
            assert.strictEqual(db.state.participantes[0].par_saldo, 900, 'Saldo deve ser debitado em +50');
            assert.strictEqual(db.state.apostas[0].apo_valor, 100, 'tb_aposta deve somar para 100');
            assert.strictEqual(estado.apostas.get(1), 100);

            const somarQuery = MockConnectionPool.allLogs.find((l) =>
                l.sql.includes('UPDATE tb_aposta') && l.sql.includes('apo_valor = apo_valor + ?')
            );
            assert.ok(somarQuery, 'Deve executar UPDATE tb_aposta SET apo_valor = apo_valor + ?');

            const evAposta = io.emitted.find((e) => e.event === 'aposta_registrada');
            assert.strictEqual(evAposta.data.dobrada, true);
            assert.strictEqual(evAposta.data.valor, 100);
            assert.strictEqual(evAposta.data.novoSaldo, 900);

            const evCarta = io.emitted.find((e) => e.event === 'carta_distribuida');
            assert.strictEqual(evCarta.data.soma, 20);
            assert.strictEqual(evCarta.data.podeDobrar, false);

            const evStand = io.emitted.find((e) => e.event === 'jogador_stand');
            assert.strictEqual(evStand.data.motivo, 'dobrar');
            assert.strictEqual(estado.statusJogadores.get(1), 'Dobrou');

            // Avança 900ms para confirmar transição automática para Bob
            t.mock.timers.tick(900);
            await flushAsync();
            assert.strictEqual(estado.jogadorTurnoAtual.usuId, 2);
            t.mock.timers.reset();
        });

        it('DBL-03: Caso estourando (> 21) ao dobrar emite jogador_estourou e atualiza status para Estourou', async (t) => {
            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 950, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({ rod_id: 303, rod_codigobaralho: 'd303', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.apostas.push({ apo_id: 1, apo_valor: 50, par_id: 1, rod_id: 303 });
            db.state.turnos.push({ tur_id: 1, tur_somacartas: 16, tur_status: 'Jogando', par_id: 1, rod_id: 303 });
            db.state.cartas.push(
                { car_id: 1, car_codigo: '10S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 303 },
                { car_id: 2, car_codigo: '6H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 6, car_naipe: 'HEARTS', par_id: 1, rod_id: 303 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 303;
            estado.deckId = 'd303';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 950 }];
            estado.apostas.set(1, 50);
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };

            t.mock.method(DeckService, 'comprarCartas', async () => [createCardFromCode('KC')]);

            await BlackjackManager.dobrarAposta(io, 10, 1);

            const evBust = io.emitted.find((e) => e.event === 'jogador_estourou');
            assert.ok(evBust, 'Deve emitir jogador_estourou ao estourar no Double Down');
            assert.strictEqual(evBust.data.soma, 26);
            assert.strictEqual(estado.statusJogadores.get(1), 'Estourou');
            assert.strictEqual(db.state.turnos[0].tur_status, 'Estourou');
        });
    });

    // =========================================================================
    // 4. TURNO DO DEALER, LOOP INFINITO, NONCES E TABELA DE PAGAMENTOS
    // =========================================================================
    describe('4. Turno do Dealer, Segurança contra Loop Infinito & Tabela de Pagamentos', () => {
        it('DLR-01: Execução concorrente de iniciarTurnoDealer (Promise.all) não gera pagamento duplo', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({ rod_id: 401, rod_codigobaralho: 'd401', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.apostas.push({ apo_id: 1, apo_valor: 100, par_id: 1, rod_id: 401 });
            db.state.turnos.push(
                { tur_id: 1, tur_somacartas: 19, tur_status: 'Jogando', par_id: 1, rod_id: 401 },
                { tur_id: 2, tur_somacartas: 10, tur_status: 'Jogando', par_id: null, rod_id: 401 }
            );
            db.state.cartas.push(
                { car_id: 1, car_codigo: '10S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 401 },
                { car_id: 2, car_codigo: '9H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 9, car_naipe: 'HEARTS', par_id: 1, rod_id: 401 },
                { car_id: 3, car_codigo: 'KH', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 10, car_naipe: 'HEARTS', par_id: null, rod_id: 401 },
                { car_id: 4, car_codigo: '7S', car_imagem: '', car_ordem: 4, car_visivel: 'N', car_valor: 7, car_naipe: 'SPADES', par_id: null, rod_id: 401 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 401;
            estado.deckId = 'd401';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 900 }];
            estado.apostas.set(1, 100);

            const pAll = Promise.all([
                BlackjackManager.iniciarTurnoDealer(io, 10),
                BlackjackManager.iniciarTurnoDealer(io, 10)
            ]);

            await flushAsync();
            t.mock.timers.tick(650);
            await flushAsync();
            await pAll;

            assert.strictEqual(db.state.participantes[0].par_saldo, 1100, 'Prêmio deve ser creditado apenas 1 vez (+200)');
            assert.strictEqual(io.emitted.filter((e) => e.event === 'dealer_carta_revelada').length, 1);
            assert.strictEqual(io.emitted.filter((e) => e.event === 'rodada_finalizada').length, 1);
            t.mock.timers.reset();
        });

        it('DLR-02: Proteção contra rodId=null e cancelamento por roundNonce aborta dealer imediatamente sem gravar rod_id NULL', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            MockConnectionPool.customHandler = db.handler;
            const io = createMockIo({ salId: 10, connectedSockets: 1 });

            // Caso A: rodId = null
            const estadoA = BlackjackManager.obterEstadoSala(10);
            estadoA.rodId = null;
            await BlackjackManager.iniciarTurnoDealer(io, 10);
            assert.strictEqual(MockConnectionPool.allLogs.length, 0, 'Não deve executar queries se rodId === null');

            // Caso B: resetarEstadoSala durante delay(650) do dealer
            db.state.rodadas.push({ rod_id: 402, rod_codigobaralho: 'd402', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.cartas.push(
                { car_id: 1, car_codigo: '10S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 402 },
                { car_id: 2, car_codigo: '8H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 8, car_naipe: 'HEARTS', par_id: 1, rod_id: 402 },
                { car_id: 3, car_codigo: '5H', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 5, car_naipe: 'HEARTS', par_id: null, rod_id: 402 },
                { car_id: 4, car_codigo: '6S', car_imagem: '', car_ordem: 4, car_visivel: 'N', car_valor: 6, car_naipe: 'SPADES', par_id: null, rod_id: 402 }
            );
            estadoA.fase = 'TURNOS';
            estadoA.rodId = 402;
            estadoA.deckId = 'd402';
            estadoA.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 900 }];
            const comprarSpy = t.mock.method(DeckService, 'comprarCartas', async () => [createCardFromCode('9D')]);

            const pDealer = BlackjackManager.iniciarTurnoDealer(io, 10);
            await flushAsync();

            // Reseta a sala no meio do await delay(650) do dealer
            BlackjackManager.resetarEstadoSala(10);
            t.mock.timers.tick(2000);
            await flushAsync();
            await pDealer;

            assert.strictEqual(comprarSpy.mock.callCount(), 0, 'Dealer cancelado por roundNonce não deve comprar cartas');
            assert.strictEqual(io.emitted.filter((e) => e.event === 'rodada_finalizada').length, 0);
            assert.strictEqual(db.state.cartas.length, 4, 'Nenhuma carta adicional deve ser inserida');
            t.mock.timers.reset();
        });

        it('DLR-03: Teto de segurança (cartasDealer.length < 15) impede loop infinito do dealer', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            db.state.rodadas.push({ rod_id: 403, rod_codigobaralho: 'd403', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.apostas.push({ apo_id: 1, apo_valor: 100, par_id: 1, rod_id: 403 });
            db.state.turnos.push(
                { tur_id: 1, tur_somacartas: 18, tur_status: 'Jogando', par_id: 1, rod_id: 403 },
                { tur_id: 2, tur_somacartas: 2, tur_status: 'Jogando', par_id: null, rod_id: 403 }
            );
            db.state.cartas.push(
                { car_id: 1, car_codigo: '10S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 403 },
                { car_id: 2, car_codigo: '8H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 8, car_naipe: 'HEARTS', par_id: 1, rod_id: 403 },
                { car_id: 3, car_codigo: '2H', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 2, car_naipe: 'HEARTS', par_id: null, rod_id: 403 },
                { car_id: 4, car_codigo: '2S', car_imagem: '', car_ordem: 4, car_visivel: 'N', car_valor: 2, car_naipe: 'SPADES', par_id: null, rod_id: 403 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 1 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 403;
            estado.deckId = 'd403';
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 900 }];
            estado.apostas.set(1, 100);

            // Cartas patológicas valor 0 para testar teto < 15
            const comprarSpy = t.mock.method(DeckService, 'comprarCartas', async () => [
                { codigo: '0X', imagem: '', valor: 0, valorOriginal: '0', naipe: 'SPADES' }
            ]);

            const pDealer = BlackjackManager.iniciarTurnoDealer(io, 10);
            for (let i = 0; i < 20; i++) {
                await flushAsync();
                t.mock.timers.tick(650);
            }
            await flushAsync();
            await pDealer;

            const dealerCards = db.state.cartas.filter((c) => c.par_id === null);
            assert.strictEqual(dealerCards.length, 15, 'Loop do dealer deve parar no teto máximo de 15 cartas');
            assert.strictEqual(comprarSpy.mock.callCount(), 13, 'Deve comprar no máximo 13 cartas extras (2 + 13 = 15)');
            t.mock.timers.reset();
        });

        it('DLR-04: Todos os jogadores estourados -> dealer revela carta oculta mas NÃO compra cartas extras', async (t) => {
            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 900, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            db.state.rodadas.push({ rod_id: 404, rod_codigobaralho: 'd404', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.apostas.push(
                { apo_id: 1, apo_valor: 100, par_id: 1, rod_id: 404 },
                { apo_id: 2, apo_valor: 100, par_id: 2, rod_id: 404 }
            );
            db.state.turnos.push(
                { tur_id: 1, tur_somacartas: 26, tur_status: 'Estourou', par_id: 1, rod_id: 404 },
                { tur_id: 2, tur_somacartas: 23, tur_status: 'Estourou', par_id: 2, rod_id: 404 },
                { tur_id: 3, tur_somacartas: 5, tur_status: 'Jogando', par_id: null, rod_id: 404 }
            );
            db.state.cartas.push(
                { car_id: 1, car_codigo: '10S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 404 },
                { car_id: 2, car_codigo: '6H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 6, car_naipe: 'HEARTS', par_id: 1, rod_id: 404 },
                { car_id: 3, car_codigo: 'KD', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 10, car_naipe: 'DIAMONDS', par_id: 1, rod_id: 404 },
                { car_id: 4, car_codigo: '10C', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 10, car_naipe: 'CLUBS', par_id: 2, rod_id: 404 },
                { car_id: 5, car_codigo: '6D', car_imagem: '', car_ordem: 5, car_visivel: 'S', car_valor: 6, car_naipe: 'DIAMONDS', par_id: 2, rod_id: 404 },
                { car_id: 6, car_codigo: '7H', car_imagem: '', car_ordem: 6, car_visivel: 'S', car_valor: 7, car_naipe: 'HEARTS', par_id: 2, rod_id: 404 },
                { car_id: 7, car_codigo: '5S', car_imagem: '', car_ordem: 7, car_visivel: 'S', car_valor: 5, car_naipe: 'SPADES', par_id: null, rod_id: 404 },
                { car_id: 8, car_codigo: '4H', car_imagem: '', car_ordem: 8, car_visivel: 'N', car_valor: 4, car_naipe: 'HEARTS', par_id: null, rod_id: 404 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 2 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 404;
            estado.deckId = 'd404';
            estado.jogadores = [
                { id: 1, usuId: 1, usuNome: 'Alice', saldo: 900 },
                { id: 2, usuId: 2, usuNome: 'Bob', saldo: 900 }
            ];
            estado.statusJogadores.set(1, 'Estourou');
            estado.statusJogadores.set(2, 'Estourou');

            const comprarSpy = t.mock.method(DeckService, 'comprarCartas', async () => [createCardFromCode('KS')]);

            await BlackjackManager.iniciarTurnoDealer(io, 10);

            assert.strictEqual(comprarSpy.mock.callCount(), 0, 'Dealer NÃO deve comprar cartas quando todos estouraram');
            assert.strictEqual(io.emitted.filter((e) => e.event === 'dealer_hit').length, 0);
            const evReveal = io.emitted.find((e) => e.event === 'dealer_carta_revelada');
            assert.strictEqual(evReveal.data.soma, 9);
            const evFim = io.emitted.find((e) => e.event === 'rodada_finalizada');
            assert.strictEqual(evFim.data.somaDealer, 9);
            assert.ok(evFim.data.resultados.every((r) => r.resultadoTipo === 'estourou' && r.premio === 0));
        });

        it('PAY-01: Tabela de pagamentos (BJ Natural vs 21 de 3+ nos dois sentidos, ambos BJ, empate, vitória 1:1, centavos, liberarBaralho)', async (t) => {
            const liberarSpy = t.mock.method(DeckService, 'liberarBaralho');

            // Cenário 1: Jogador1 BJ Natural (aposta 10.33 -> 25.83), Jogador2 20 (vitória 1:1), Jogador3 19 (empate) vs Dealer 21 de 3 cartas (7+7+7)
            {
                const db = createInMemoryDb({
                    participantes: [
                        { par_id: 1, par_ordem: 1, par_saldo: 100, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                        { par_id: 2, par_ordem: 2, par_saldo: 100, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                    ]
                });
                db.state.rodadas.push({ rod_id: 501, rod_codigobaralho: 'd501', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
                db.state.apostas.push(
                    { apo_id: 1, apo_valor: 10.33, par_id: 1, rod_id: 501 },
                    { apo_id: 2, apo_valor: 50, par_id: 2, rod_id: 501 }
                );
                db.state.turnos.push(
                    { tur_id: 1, tur_somacartas: 21, tur_status: 'Jogando', par_id: 1, rod_id: 501 },
                    { tur_id: 2, tur_somacartas: 21, tur_status: 'Jogando', par_id: 2, rod_id: 501 }
                );
                db.state.cartas.push(
                    // Alice BJ Natural
                    { car_id: 1, car_codigo: 'AS', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 11, car_naipe: 'SPADES', par_id: 1, rod_id: 501 },
                    { car_id: 2, car_codigo: 'KH', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 10, car_naipe: 'HEARTS', par_id: 1, rod_id: 501 },
                    // Bob 21 de 3 cartas
                    { car_id: 3, car_codigo: '7S', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 7, car_naipe: 'SPADES', par_id: 2, rod_id: 501 },
                    { car_id: 4, car_codigo: '7H', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 7, car_naipe: 'HEARTS', par_id: 2, rod_id: 501 },
                    { car_id: 5, car_codigo: '7D', car_imagem: '', car_ordem: 5, car_visivel: 'S', car_valor: 7, car_naipe: 'DIAMONDS', par_id: 2, rod_id: 501 }
                );
                MockConnectionPool.customHandler = db.handler;
                const io = createMockIo({ salId: 10, connectedSockets: 2 });
                const estado = BlackjackManager.obterEstadoSala(10);
                estado.rodId = 501;
                estado.deckId = 'd501';
                estado.jogadores = [
                    { id: 1, usuId: 1, usuNome: 'Alice', saldo: 100 },
                    { id: 2, usuId: 2, usuNome: 'Bob', saldo: 100 }
                ];

                // Dealer tem 21 com 3 cartas (dealerBlackjack = false)
                await BlackjackManager.apurarResultados(io, 10, 21, false, false);
                const fim = io.emitted.find((e) => e.event === 'rodada_finalizada').data;
                assert.strictEqual(fim.tempoProximaRodada, 5);
                assert.strictEqual(typeof fim.deadlineMs, 'number');
                assert.ok(liberarSpy.mock.callCount() >= 1, 'DeckService.liberarBaralho deve ser chamado');

                const resAlice = fim.resultados.find((r) => r.parId === 1);
                assert.strictEqual(resAlice.resultadoTipo, 'blackjack');
                assert.strictEqual(resAlice.status, 'Ganhou');
                assert.strictEqual(resAlice.premio, 25.83, '10.33 * 2.5 arredondado = 25.83');
                assert.strictEqual(resAlice.lucroLiquido, 15.5, '10.33 * 1.5 arredondado = 15.50');

                const resBob = fim.resultados.find((r) => r.parId === 2);
                assert.strictEqual(resBob.resultadoTipo, 'empate');
                assert.strictEqual(resBob.status, 'Ganhou');
                assert.strictEqual(resBob.premio, 50);
                assert.strictEqual(resBob.lucroLiquido, 0);
            }

            // Cenário 2: Dealer BJ Natural vs Jogador 21 de 3+ cartas (derrota) & Ambos BJ (empate)
            BlackjackManager.resetarEstadoSala(10);
            {
                const db = createInMemoryDb({
                    participantes: [
                        { par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                        { par_id: 2, par_ordem: 2, par_saldo: 900, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                    ]
                });
                db.state.rodadas.push({ rod_id: 502, rod_codigobaralho: 'd502', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
                db.state.apostas.push(
                    { apo_id: 1, apo_valor: 100, par_id: 1, rod_id: 502 },
                    { apo_id: 2, apo_valor: 100, par_id: 2, rod_id: 502 }
                );
                db.state.turnos.push(
                    { tur_id: 1, tur_somacartas: 21, tur_status: 'Jogando', par_id: 1, rod_id: 502 },
                    { tur_id: 2, tur_somacartas: 21, tur_status: 'Jogando', par_id: 2, rod_id: 502 }
                );
                db.state.cartas.push(
                    // Alice 21 de 3 cartas
                    { car_id: 1, car_codigo: '7S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 7, car_naipe: 'SPADES', par_id: 1, rod_id: 502 },
                    { car_id: 2, car_codigo: '7H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 7, car_naipe: 'HEARTS', par_id: 1, rod_id: 502 },
                    { car_id: 3, car_codigo: '7D', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 7, car_naipe: 'DIAMONDS', par_id: 1, rod_id: 502 },
                    // Bob BJ Natural
                    { car_id: 4, car_codigo: 'AD', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 11, car_naipe: 'DIAMONDS', par_id: 2, rod_id: 502 },
                    { car_id: 5, car_codigo: 'QS', car_imagem: '', car_ordem: 5, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 2, rod_id: 502 }
                );
                MockConnectionPool.customHandler = db.handler;
                const io = createMockIo({ salId: 10, connectedSockets: 2 });
                const estado = BlackjackManager.obterEstadoSala(10);
                estado.rodId = 502;
                estado.deckId = 'd502';
                estado.jogadores = [
                    { id: 1, usuId: 1, usuNome: 'Alice', saldo: 900 },
                    { id: 2, usuId: 2, usuNome: 'Bob', saldo: 900 }
                ];

                await BlackjackManager.apurarResultados(io, 10, 21, false, true);
                const fim = io.emitted.find((e) => e.event === 'rodada_finalizada').data;

                const resAlice = fim.resultados.find((r) => r.parId === 1);
                assert.strictEqual(resAlice.resultadoTipo, 'derrota');
                assert.strictEqual(resAlice.status, 'Perdeu');
                assert.strictEqual(resAlice.premio, 0);
                assert.strictEqual(resAlice.lucroLiquido, -100);

                const resBob = fim.resultados.find((r) => r.parId === 2);
                assert.strictEqual(resBob.resultadoTipo, 'empate');
                assert.strictEqual(resBob.status, 'Ganhou');
                assert.strictEqual(resBob.premio, 100);
                assert.strictEqual(resBob.lucroLiquido, 0);
                assert.strictEqual(db.state.turnos[1].tur_status, 'Ganhou');
            }

            // Cenário 3: Vitória regular (20 vs 18) e Empate regular (19 vs 19)
            BlackjackManager.resetarEstadoSala(10);
            {
                const db = createInMemoryDb({
                    participantes: [
                        { par_id: 1, par_ordem: 1, par_saldo: 950, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                        { par_id: 2, par_ordem: 2, par_saldo: 950, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                    ]
                });
                db.state.rodadas.push({ rod_id: 503, rod_codigobaralho: 'd503', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
                db.state.apostas.push(
                    { apo_id: 1, apo_valor: 50, par_id: 1, rod_id: 503 },
                    { apo_id: 2, apo_valor: 50, par_id: 2, rod_id: 503 }
                );
                db.state.turnos.push(
                    { tur_id: 1, tur_somacartas: 20, tur_status: 'Jogando', par_id: 1, rod_id: 503 },
                    { tur_id: 2, tur_somacartas: 19, tur_status: 'Jogando', par_id: 2, rod_id: 503 }
                );
                db.state.cartas.push(
                    { car_id: 1, car_codigo: 'KS', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 503 },
                    { car_id: 2, car_codigo: 'QD', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 10, car_naipe: 'DIAMONDS', par_id: 1, rod_id: 503 },
                    { car_id: 3, car_codigo: '10C', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 10, car_naipe: 'CLUBS', par_id: 2, rod_id: 503 },
                    { car_id: 4, car_codigo: '9H', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 9, car_naipe: 'HEARTS', par_id: 2, rod_id: 503 }
                );
                MockConnectionPool.customHandler = db.handler;
                const io = createMockIo({ salId: 10, connectedSockets: 2 });
                const estado = BlackjackManager.obterEstadoSala(10);
                estado.rodId = 503;
                estado.deckId = 'd503';
                estado.jogadores = [
                    { id: 1, usuId: 1, usuNome: 'Alice', saldo: 950 },
                    { id: 2, usuId: 2, usuNome: 'Bob', saldo: 950 }
                ];

                await BlackjackManager.apurarResultados(io, 10, 19, false, false);
                const fim = io.emitted.find((e) => e.event === 'rodada_finalizada').data;
                const resAlice = fim.resultados.find((r) => r.parId === 1);
                assert.strictEqual(resAlice.resultadoTipo, 'vitoria');
                assert.strictEqual(resAlice.premio, 100);
                assert.strictEqual(resAlice.lucroLiquido, 50);

                const resBob = fim.resultados.find((r) => r.parId === 2);
                assert.strictEqual(resBob.resultadoTipo, 'empate');
                assert.strictEqual(resBob.premio, 50);
                assert.strictEqual(resBob.lucroLiquido, 0);
            }
        });
    });

    // =========================================================================
    // 5. SAÍDA DE JOGADOR, DESCONEXÃO MULTI-ABA, PRÓXIMA RODADA & REST
    // =========================================================================
    describe('5. Saída, Desconexão Multi-Aba, solicitarProximaRodada & SalaController', () => {
        it('FLOW-01: jogadorSaiu destrava APOSTAS e avança TURNOS imediatamente quando jogador da vez sai', async () => {
            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 950, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 1000, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            db.state.rodadas.push({ rod_id: 601, rod_codigobaralho: 'd601', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
            db.state.cartas.push(
                { car_id: 1, car_codigo: '10S', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'SPADES', par_id: 1, rod_id: 601 },
                { car_id: 2, car_codigo: '8H', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 8, car_naipe: 'HEARTS', par_id: 1, rod_id: 601 },
                { car_id: 3, car_codigo: '9D', car_imagem: '', car_ordem: 3, car_visivel: 'S', car_valor: 9, car_naipe: 'DIAMONDS', par_id: 2, rod_id: 601 },
                { car_id: 4, car_codigo: '9C', car_imagem: '', car_ordem: 4, car_visivel: 'S', car_valor: 9, car_naipe: 'CLUBS', par_id: 2, rod_id: 601 }
            );
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 2 });
            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'APOSTAS';
            estado.rodId = 601;
            estado.deckId = 'local_deck_601';
            estado.jogadores = [
                { id: 1, usuId: 1, usuNome: 'Alice', saldo: 950 },
                { id: 2, usuId: 2, usuNome: 'Bob', saldo: 1000 }
            ];
            estado.apostas.set(1, 50);

            // Bob sai durante APOSTAS -> Alice já apostou -> inicia DISTRIBUICAO imediatamente
            await BlackjackManager.jogadorSaiu(io, 10, 2);
            assert.ok(
                io.emitted.some((e) => e.event === 'fase_distribuicao_iniciada'),
                'Saída do pendente deve destravar apostas e iniciar distribuição'
            );

            // Agora testa saída do jogador da vez durante TURNOS
            BlackjackManager.resetarEstadoSala(10);
            const estado2 = BlackjackManager.obterEstadoSala(10);
            estado2.fase = 'TURNOS';
            estado2.rodId = 601;
            estado2.deckId = 'd601';
            estado2.jogadores = [
                { id: 1, usuId: 1, usuNome: 'Alice', saldo: 950 },
                { id: 2, usuId: 2, usuNome: 'Bob', saldo: 1000 }
            ];
            estado2.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };

            await BlackjackManager.jogadorSaiu(io, 10, 1);
            const evStand = io.emitted.find((e) => e.event === 'jogador_stand' && e.data.motivo === 'saida');
            assert.ok(evStand, 'Deve emitir jogador_stand com motivo saida');
            assert.strictEqual(estado2.jogadorTurnoAtual.usuId, 2, 'Turno deve avançar imediatamente para Bob');
        });

        it('FLOW-02: Múltiplas abas no disconnect preservam turno; aba única após grace period de 3s para turno', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            const db = createInMemoryDb({
                participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 950, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
            });
            MockConnectionPool.customHandler = db.handler;

            const io = createMockIo({ salId: 10, connectedSockets: 0 });
            jogoSocket(io);

            const tab1 = io.connectMockSocket({ id: 'tab1', usuId: 1, usuNome: 'Alice' });
            const tab2 = io.connectMockSocket({ id: 'tab2', usuId: 1, usuNome: 'Alice' });
            tab1.join('sala_10');
            tab1.salIdAtual = 10;
            tab2.join('sala_10');
            tab2.salIdAtual = 10;

            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'TURNOS';
            estado.rodId = 701;
            estado.jogadores = [{ id: 1, usuId: 1, usuNome: 'Alice', saldo: 950 }];
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };

            // Fecha tab1 enquanto tab2 ainda está na sala
            await tab1.triggerDisconnect();
            t.mock.timers.tick(3500);
            await flushAsync();

            assert.strictEqual(
                io.emitted.filter((e) => e.event === 'jogador_stand').length,
                0,
                'Com outra aba aberta, disconnect NÃO pode parar o turno'
            );
            assert.strictEqual(estado.jogadorTurnoAtual.usuId, 1);

            // Fecha a última aba (tab2): aguarda grace period de 3s e então dispara pararTurno('desconexao')
            await tab2.triggerDisconnect();
            t.mock.timers.tick(2500);
            await flushAsync();
            assert.strictEqual(
                io.emitted.filter((e) => e.event === 'jogador_stand').length,
                0,
                'Antes de completar 3s de grace period não deve encerrar turno'
            );

            t.mock.timers.tick(600);
            await flushAsync();
            const evDescon = io.emitted.find((e) => e.event === 'jogador_stand' && e.data.motivo === 'desconexao');
            assert.ok(evDescon, 'Após grace period de 3s sem abas abertas deve emitir jogador_stand com motivo desconexao');

            // Reconexão antes de 3s cancela desconexão
            io.emitted.length = 0;
            estado.fase = 'TURNOS';
            estado.jogadorTurnoAtual = { indice: 0, parId: 1, usuId: 1, usuNome: 'Alice', bloqueado: false, podeDobrar: true };
            const tab3 = io.connectMockSocket({ id: 'tab3', usuId: 1, usuNome: 'Alice' });
            tab3.join('sala_10');
            tab3.salIdAtual = 10;
            await tab3.triggerDisconnect();
            t.mock.timers.tick(1000);
            const tab4 = io.connectMockSocket({ id: 'tab4', usuId: 1, usuNome: 'Alice' });
            tab4.join('sala_10');
            tab4.salIdAtual = 10;
            t.mock.timers.tick(3000);
            await flushAsync();
            assert.strictEqual(
                io.emitted.filter((e) => e.event === 'jogador_stand').length,
                0,
                'Reconexão dentro do grace period deve preservar turno'
            );
            t.mock.timers.reset();
        });

        it('FLOW-03: solicitarProximaRodada em FINALIZADA cancela timer de 5s e antecipa próxima rodada (solo e multi)', async (t) => {
            t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1765165920000 });

            // Caso solo
            {
                const dbSolo = createInMemoryDb({
                    participantes: [{ par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }]
                });
                MockConnectionPool.customHandler = dbSolo.handler;
                const ioSolo = createMockIo({ salId: 10, connectedSockets: 1 });
                const estadoSolo = BlackjackManager.obterEstadoSala(10);
                estadoSolo.fase = 'FINALIZADA';
                estadoSolo.rodId = 800;
                estadoSolo.timer = setTimeout(() => {}, 5000);

                await BlackjackManager.solicitarProximaRodada(ioSolo, 10, 1);
                assert.strictEqual(estadoSolo.fase, 'APOSTAS');
                assert.ok(estadoSolo.rodId !== null && estadoSolo.rodId !== 800);
                assert.strictEqual(ioSolo.emitted.filter((e) => e.event === 'fase_apostas_iniciada').length, 1);
            }

            BlackjackManager.resetarEstadoSala(10);

            const db = createInMemoryDb({
                participantes: [
                    { par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                    { par_id: 2, par_ordem: 2, par_saldo: 1000, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
                ]
            });
            MockConnectionPool.customHandler = db.handler;
            const io = createMockIo({ salId: 10, connectedSockets: 2 });

            const estado = BlackjackManager.obterEstadoSala(10);
            estado.fase = 'FINALIZADA';
            estado.rodId = 801;
            estado.timer = setTimeout(() => {}, 5000);

            // Primeiro jogador pronto: permanece FINALIZADA e informa 1/2
            await BlackjackManager.solicitarProximaRodada(io, 10, 1);
            assert.strictEqual(estado.fase, 'FINALIZADA');
            const infoMsg = io.emitted.find((e) => e.event === 'mensagem_mesa');
            assert.ok(infoMsg.data.texto.includes('1/2'));

            // Segundo jogador pronto: antecipa imediatamente para APOSTAS com novo rodId
            await BlackjackManager.solicitarProximaRodada(io, 10, 2);
            assert.strictEqual(estado.fase, 'APOSTAS');
            assert.ok(estado.rodId !== null && estado.rodId !== 801);
            assert.strictEqual(io.emitted.filter((e) => e.event === 'fase_apostas_iniciada').length, 1);
            t.mock.timers.reset();
        });

        it('REST-07: SalaController retorna HTTP 400 para :id inválido em obterPorId, entrar e sair', async () => {
            const db = createInMemoryDb();
            MockConnectionPool.customHandler = db.handler;

            for (const badId of ['abc', '0', '-5', '1.5']) {
                for (const metodo of ['obterPorId', 'entrar', 'sair']) {
                    const req = { params: { id: badId }, usuario: { id: 1 }, app: null };
                    let statusCode = null;
                    let jsonBody = null;
                    const res = {
                        status(code) {
                            statusCode = code;
                            return this;
                        },
                        json(body) {
                            jsonBody = body;
                            return this;
                        }
                    };

                    await SalaController[metodo](req, res, (err) => {
                        throw err;
                    });

                    assert.strictEqual(statusCode, 400, `${metodo}(${badId}) deve retornar HTTP 400`);
                    assert.strictEqual(jsonBody.sucesso, false);
                    assert.strictEqual(jsonBody.mensagem, 'Identificador de sala inválido.');
                }
            }
            assert.strictEqual(MockConnectionPool.allLogs.length, 0, 'Nenhuma consulta ao banco deve ocorrer para ID inválido');
        });
    });

    // =========================================================================
    // 6. MATEMÁTICA COMPARTILHADA (DeckService + app/utils/blackjackMath.js)
    // =========================================================================
    describe('6. Matemática Compartilhada (DeckService + app/utils/blackjackMath.js)', () => {
        it('MATH-01: DeckService.calcularPontos cobre Soft/Hard, múltiplos Ases, Blackjack Natural, Estourou e carta oculta', () => {
            // Soft hand: A + 6 -> 17 (min 7)
            assert.deepStrictEqual(
                DeckService.calcularPontos([createCardFromCode('AS'), createCardFromCode('6H')]),
                { soma: 17, somaMinima: 7, isSoft: true, estourou: false, blackjack: false, temOculta: false }
            );

            // Múltiplos Ases: A + A + 9 -> 21 Soft (não blackjack, pois 3 cartas)
            assert.deepStrictEqual(
                DeckService.calcularPontos([
                    createCardFromCode('AS'),
                    createCardFromCode('AH'),
                    createCardFromCode('9D')
                ]),
                { soma: 21, somaMinima: 11, isSoft: true, estourou: false, blackjack: false, temOculta: false }
            );

            // A + 6 + K -> 17 Hard
            assert.deepStrictEqual(
                DeckService.calcularPontos([
                    createCardFromCode('AS'),
                    createCardFromCode('6H'),
                    createCardFromCode('KD')
                ]),
                { soma: 17, somaMinima: 17, isSoft: false, estourou: false, blackjack: false, temOculta: false }
            );

            // Blackjack Natural: A + K
            assert.deepStrictEqual(
                DeckService.calcularPontos([createCardFromCode('AS'), createCardFromCode('KH')]),
                { soma: 21, somaMinima: 11, isSoft: true, estourou: false, blackjack: true, temOculta: false }
            );

            // Estourou: 10 + 9 + 7 = 26
            assert.deepStrictEqual(
                DeckService.calcularPontos([
                    createCardFromCode('10S'),
                    createCardFromCode('9H'),
                    createCardFromCode('7D')
                ]),
                { soma: 26, somaMinima: 26, isSoft: false, estourou: true, blackjack: false, temOculta: false }
            );

            // Dealer com carta oculta: K (S) + A (N) -> zero vazamento
            assert.deepStrictEqual(
                DeckService.calcularPontos([
                    createCardFromCode('KH', 'S'),
                    createCardFromCode('AS', 'N')
                ]),
                { soma: 10, somaMinima: 10, isSoft: false, estourou: false, blackjack: false, temOculta: true }
            );

            // Dealer com Ás visível e carta oculta: A (S) + K (N)
            assert.deepStrictEqual(
                DeckService.calcularPontos([
                    createCardFromCode('AS', 'S'),
                    createCardFromCode('KH', 'N')
                ]),
                { soma: 11, somaMinima: 1, isSoft: true, estourou: false, blackjack: false, temOculta: true }
            );
        });

        it('MATH-02: app/utils/blackjackMath.js — calcularPontuacaoCartas e formatarSomaBadge', async () => {
            const { calcularPontuacaoCartas, formatarSomaBadge } = await import('../app/utils/blackjackMath.js');

            const soft = calcularPontuacaoCartas([createCardFromCode('AS'), createCardFromCode('6H')]);
            assert.deepStrictEqual(soft, {
                soma: 17,
                somaMinima: 7,
                isSoft: true,
                estourou: false,
                blackjack: false,
                temOculta: false
            });
            assert.strictEqual(formatarSomaBadge(soft), '7 / 17');

            const multiAs = calcularPontuacaoCartas([
                createCardFromCode('AS'),
                createCardFromCode('AH'),
                createCardFromCode('9D')
            ]);
            assert.strictEqual(multiAs.soma, 21);
            assert.strictEqual(multiAs.isSoft, true);
            assert.strictEqual(multiAs.blackjack, false);

            const hard = calcularPontuacaoCartas([
                createCardFromCode('AS'),
                createCardFromCode('6H'),
                createCardFromCode('KD')
            ]);
            assert.strictEqual(hard.soma, 17);
            assert.strictEqual(hard.isSoft, false);

            const bj = calcularPontuacaoCartas([createCardFromCode('AS'), createCardFromCode('KH')]);
            assert.strictEqual(bj.blackjack, true);
            assert.strictEqual(formatarSomaBadge(bj), 'BJ 21');

            const bust = calcularPontuacaoCartas([
                createCardFromCode('10S'),
                createCardFromCode('9H'),
                createCardFromCode('7D')
            ]);
            assert.strictEqual(bust.estourou, true);
            assert.strictEqual(formatarSomaBadge(bust), '26 • Estourou');

            const dealerK = calcularPontuacaoCartas([
                createCardFromCode('KH', 'S'),
                { codigo: 'CARD_BACK', valor: 0, visivel: 'N' }
            ]);
            assert.strictEqual(formatarSomaBadge(dealerK), '10 + ?');

            const dealerA = calcularPontuacaoCartas([
                createCardFromCode('AS', 'S'),
                { codigo: 'CARD_BACK', valor: 0, visivel: 'N' }
            ]);
            assert.strictEqual(formatarSomaBadge(dealerA), '1 / 11 + ?');
        });

        it('MATH-03: app/utils/blackjackMath.js — parseValorAposta', async () => {
            const { parseValorAposta } = await import('../app/utils/blackjackMath.js');

            assert.strictEqual(parseValorAposta('85,50'), 85.5);
            assert.strictEqual(parseValorAposta('R$ 100'), 100);
            assert.strictEqual(parseValorAposta('10.999'), 11);
            assert.strictEqual(parseValorAposta(''), 0);
        });
    });
});
