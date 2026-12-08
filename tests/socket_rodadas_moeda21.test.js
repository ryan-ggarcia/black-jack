import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import EventEmitter from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import BlackjackManager from '../sockets/blackjackManager.js';
import jogoSocket from '../sockets/jogoSocket.js';
import EconomiaService from '../services/economiaService.js';
import SalaMetaService from '../services/salaMetaService.js';
import SalaExpirationService from '../services/salaExpirationService.js';
import { MockConnectionPool } from './mockPool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_SALAS_META_PATH = path.resolve(__dirname, '../data/salas-meta.json');
const round2 = (v) => Math.round(Number(v) * 100) / 100;

function createInMemoryGameplayDb({
    salas = [{ sal_id: 10, sal_nome: 'Mesa Socket', usu_id: 1, criador_nome: 'Alice' }],
    participantes = []
} = {}) {
    const state = {
        salas: salas.map((s) => ({ ...s })),
        participantes: participantes.map((p) => ({
            par_dtentrada: new Date(),
            par_dtsaida: null,
            ...p,
            par_saldo: round2(p.par_saldo ?? 1000)
        })),
        rodadas: [],
        apostas: [],
        cartas: [],
        turnos: [],
        nextRodId: 100,
        nextApoId: 1,
        nextCarId: 1,
        nextTurId: 1,
        nextParId: 500
    };

    const handler = (sql, vals = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();

        // SalaRepository
        if (norm.includes('FROM ( SELECT s.sal_id') && norm.includes('TIMESTAMPDIFF')) {
            return state.inativas || [];
        }
        if (norm.includes('FROM tb_sala s') && norm.includes('WHERE s.sal_id = ?')) {
            const salId = Number(vals[0]);
            return state.salas.filter((s) => Number(s.sal_id) === salId);
        }
        if (norm.startsWith('DELETE c FROM tb_carta')) {
            const salId = Number(vals[0]);
            const rodIds = new Set(state.rodadas.filter((r) => Number(r.sal_id) === salId).map((r) => r.rod_id));
            state.cartas = state.cartas.filter((c) => !rodIds.has(Number(c.rod_id)));
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE t FROM tb_turno')) {
            const salId = Number(vals[0]);
            const rodIds = new Set(state.rodadas.filter((r) => Number(r.sal_id) === salId).map((r) => r.rod_id));
            state.turnos = state.turnos.filter((t) => !rodIds.has(Number(t.rod_id)));
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE a FROM tb_aposta')) {
            const salId = Number(vals[0]);
            const rodIds = new Set(state.rodadas.filter((r) => Number(r.sal_id) === salId).map((r) => r.rod_id));
            state.apostas = state.apostas.filter((a) => !rodIds.has(Number(a.rod_id)));
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE FROM tb_rodada WHERE sal_id = ?')) {
            const salId = Number(vals[0]);
            state.rodadas = state.rodadas.filter((r) => Number(r.sal_id) !== salId);
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE FROM tb_participante WHERE sal_id = ?')) {
            const salId = Number(vals[0]);
            state.participantes = state.participantes.filter((p) => Number(p.sal_id) !== salId);
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE FROM tb_sala WHERE sal_id = ?')) {
            const salId = Number(vals[0]);
            const beforeLen = state.salas.length;
            state.salas = state.salas.filter((s) => Number(s.sal_id) !== salId);
            return { affectedRows: beforeLen - state.salas.length };
        }

        // ParticipanteRepository
        if (norm.includes('COALESCE(MAX(par_ordem), 0) + 1 AS proxima_ordem')) {
            const salId = Number(vals[0]);
            const maxOrdem = state.participantes
                .filter((p) => Number(p.sal_id) === salId && p.par_dtsaida === null)
                .reduce((m, p) => Math.max(m, Number(p.par_ordem || 0)), 0);
            return [{ proxima_ordem: maxOrdem + 1 }];
        }
        if (norm.startsWith('INSERT INTO tb_participante')) {
            const [ordem, salId, usuId, saldo] = vals;
            const par_id = ++state.nextParId;
            state.participantes.push({
                par_id,
                par_dtentrada: new Date(),
                par_dtsaida: null,
                par_ordem: ordem,
                par_saldo: round2(saldo ?? 1000),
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
                .sort((a, b) => Number(a.par_ordem) - Number(b.par_ordem));
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('par_saldo = par_saldo - ?')) {
            const [debito, parId, cond] = vals.map(Number);
            const p = state.participantes.find((x) => Number(x.par_id) === parId);
            if (!p || p.par_saldo < cond) return { affectedRows: 0 };
            p.par_saldo = round2(p.par_saldo - debito);
            return { affectedRows: 1 };
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('WHERE usu_id = ? AND par_dtsaida IS NULL')) {
            const [delta, usuId] = vals.map(Number);
            let affected = 0;
            for (const p of state.participantes) {
                if (Number(p.usu_id) === usuId && p.par_dtsaida === null) {
                    p.par_saldo = round2(p.par_saldo + delta);
                    affected++;
                }
            }
            return { affectedRows: affected };
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('par_saldo = par_saldo + ?')) {
            const [credito, parId] = vals.map(Number);
            const p = state.participantes.find((x) => Number(x.par_id) === parId);
            if (!p) return { affectedRows: 0 };
            p.par_saldo = round2(p.par_saldo + credito);
            return { affectedRows: 1 };
        }
        if (norm.includes('SELECT DISTINCT sal_id FROM tb_participante')) {
            const usuId = Number(vals[0]);
            const seen = new Set();
            const rows = [];
            for (const p of state.participantes) {
                if (Number(p.usu_id) === usuId && p.par_dtsaida === null && !seen.has(Number(p.sal_id))) {
                    seen.add(Number(p.sal_id));
                    rows.push({ sal_id: Number(p.sal_id) });
                }
            }
            return rows;
        }
        if (norm.includes('UPDATE tb_participante') && norm.includes('WHERE usu_id = ? AND sal_id = ?')) {
            const [usuId, salId] = vals.map(Number);
            let affected = 0;
            for (const p of state.participantes) {
                if (Number(p.usu_id) === usuId && Number(p.sal_id) === salId && p.par_dtsaida === null) {
                    p.par_dtsaida = new Date();
                    affected++;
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
            const apo_id = ++state.nextApoId;
            state.apostas.push({
                apo_id,
                apo_valor: round2(valor),
                par_id: Number(parId),
                rod_id: Number(rodId)
            });
            return { insertId: apo_id, affectedRows: 1 };
        }
        if (norm.includes('FROM tb_aposta WHERE par_id = ? AND rod_id = ?')) {
            const [parId, rodId] = vals.map(Number);
            return state.apostas.filter((a) => Number(a.par_id) === parId && Number(a.rod_id) === rodId);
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
            const [codigo, imagem, ordem, visivel, valor, naipe, parId, rodId] = vals;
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
        if (norm.includes('UPDATE tb_turno') && norm.includes('WHERE rod_id = ? AND par_id = ?')) {
            const [somaCartas, status, rodId, parId] = vals;
            let affected = 0;
            for (const t of state.turnos) {
                if (Number(t.rod_id) === Number(rodId) && Number(t.par_id) === Number(parId)) {
                    t.tur_somacartas = somaCartas;
                    t.tur_status = status;
                    affected++;
                }
            }
            return { affectedRows: affected };
        }
        if (norm.includes('FROM tb_turno') && norm.includes('WHERE rod_id = ? AND par_id = ?')) {
            const [rodId, parId] = vals.map(Number);
            return state.turnos.filter((t) => Number(t.rod_id) === rodId && Number(t.par_id) === parId);
        }

        return [];
    };

    return { state, handler };
}

function createMockIo({ salId = 10, connectedSockets = 1 } = {}) {
    const emitted = [];
    const leftRooms = [];
    const rooms = new Map();
    const connectionHandlers = [];

    if (connectedSockets > 0) {
        const set = new Set();
        for (let i = 1; i <= connectedSockets; i++) {
            set.add(`sock_${i}`);
        }
        rooms.set(`sala_${salId}`, set);
    }

    const io = {
        emitted,
        leftRooms,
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
        emit(event, data) {
            emitted.push({ room: null, event, data });
        },
        in(room) {
            return {
                async fetchSockets() {
                    return [];
                },
                socketsLeave(r) {
                    leftRooms.push(r);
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
            const rawEmit = socket.emit;
            socket.emit = (event, data) => {
                if (event === 'sala_encerrada' || event === 'erro_jogo') {
                    socket.emittedSelf.push({ event, data });
                    return true;
                }
                return rawEmit.call(socket, event, data);
            };
            socket.triggerClientEvent = async (event, payload) => {
                for (const fn of socket.listeners(event)) {
                    await fn(payload);
                }
            };
            for (const h of connectionHandlers) {
                h(socket);
            }
            return socket;
        }
    };

    return io;
}

function addCarta(state, { rodId, parId, codigo, valor, naipe = 'SPADES', ordem = 1 }) {
    state.cartas.push({
        car_id: ++state.nextCarId,
        car_codigo: codigo,
        car_imagem: `https://deckofcardsapi.com/static/img/${codigo}.png`,
        car_ordem: ordem,
        car_visivel: 'S',
        car_valor: valor,
        car_naipe: naipe,
        par_id: parId,
        rod_id: rodId
    });
}

describe('[ITER-1] Socket.IO: Limite de Rodadas, Moedas 21 & sala_encerrada', () => {
    const originalFetch = global.fetch;
    const originalLimiteMs = process.env.SALA_LIMITE_ENCERRAMENTO_MS;

    beforeEach(() => {
        BlackjackManager.resetarEstadoSala(10);
        BlackjackManager.resetarEstadoSala(20);
        MockConnectionPool.allLogs = [];
        MockConnectionPool.lastInsertId = 0;
        MockConnectionPool.customHandler = null;
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        global.fetch = async () => {
            throw new Error('Real network disabled in NODE_ENV=test');
        };
    });

    afterEach((t) => {
        BlackjackManager.resetarEstadoSala(10);
        BlackjackManager.resetarEstadoSala(20);
        MockConnectionPool.customHandler = null;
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

    it('SOCK-01: sincronizar_mesa e fase_apostas_iniciada emitem maxRodadas, rodadasRealizadas, limiteRodadasAtingido e totalMoedas21', async () => {
        const db = createInMemoryGameplayDb({
            participantes: [
                { par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' },
                { par_id: 2, par_ordem: 2, par_saldo: 1000, sal_id: 10, usu_id: 2, usu_nome: 'Bob' }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        SalaMetaService.definirConfigSala(10, 4);
        SalaMetaService.incrementarRodada(10); // rodadasRealizadas = 1
        EconomiaService.adicionarMoedas21(1, 3);
        EconomiaService.adicionarMoedas21(2, 1);

        const io = createMockIo({ salId: 10, connectedSockets: 2 });

        await BlackjackManager.iniciarFaseApostas(io, 10);
        const faseApostas = io.emitted.find((e) => e.event === 'fase_apostas_iniciada');
        assert.ok(faseApostas);
        assert.strictEqual(faseApostas.data.maxRodadas, 4);
        assert.strictEqual(faseApostas.data.rodadasRealizadas, 1);
        assert.strictEqual(faseApostas.data.limiteRodadasAtingido, false);

        await BlackjackManager.emitirEstadoMesa(io, 10);
        const sync = io.emitted.find((e) => e.event === 'sincronizar_mesa');
        assert.ok(sync);
        assert.strictEqual(sync.data.maxRodadas, 4);
        assert.strictEqual(sync.data.rodadasRealizadas, 1);
        assert.strictEqual(sync.data.limiteRodadasAtingido, false);
        assert.deepStrictEqual(
            sync.data.jogadores.map((j) => ({ usuId: j.usuId, totalMoedas21: j.totalMoedas21 })),
            [
                { usuId: 1, totalMoedas21: 3 },
                { usuId: 2, totalMoedas21: 1 }
            ]
        );
    });

    it('SOCK-02: Ganho de Moeda 21 para Blackjack Natural e 21 com 3+ cartas, deduplicação (usuId, rodId) e zero para <21 ou >21', async () => {
        const db = createInMemoryGameplayDb({
            participantes: [
                { par_id: 1, par_ordem: 1, par_saldo: 900, sal_id: 10, usu_id: 1, usu_nome: 'AliceBJ' },
                { par_id: 2, par_ordem: 2, par_saldo: 900, sal_id: 10, usu_id: 2, usu_nome: 'Bob21_3Cartas' },
                { par_id: 3, par_ordem: 3, par_saldo: 900, sal_id: 10, usu_id: 3, usu_nome: 'Carol20' },
                { par_id: 4, par_ordem: 4, par_saldo: 900, sal_id: 10, usu_id: 4, usu_nome: 'DaveBust' }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        const rodId = 101;
        db.state.rodadas.push({ rod_id: rodId, rod_codigobaralho: 'd1', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 10 });
        for (const parId of [1, 2, 3, 4]) {
            db.state.apostas.push({ apo_id: parId, apo_valor: 100, par_id: parId, rod_id: rodId });
            db.state.turnos.push({ tur_id: parId, tur_somacartas: 0, tur_status: 'Jogando', par_id: parId, rod_id: rodId });
        }

        // Alice: Blackjack Natural (AS + KH = 21 em 2 cartas)
        addCarta(db.state, { rodId, parId: 1, codigo: 'AS', valor: 11, ordem: 1 });
        addCarta(db.state, { rodId, parId: 1, codigo: 'KH', valor: 10, ordem: 2 });

        // Bob: 21 com 3 cartas (7S + 7H + 7D = 21)
        addCarta(db.state, { rodId, parId: 2, codigo: '7S', valor: 7, ordem: 1 });
        addCarta(db.state, { rodId, parId: 2, codigo: '7H', valor: 7, ordem: 2 });
        addCarta(db.state, { rodId, parId: 2, codigo: '7D', valor: 7, ordem: 3 });

        // Carol: 20 pontos (< 21, ganha do dealer 19, mas NÃO ganha Moeda 21)
        addCarta(db.state, { rodId, parId: 3, codigo: 'QS', valor: 10, ordem: 1 });
        addCarta(db.state, { rodId, parId: 3, codigo: 'JD', valor: 10, ordem: 2 });

        // Dave: 23 pontos (> 21, estourou, NÃO ganha Moeda 21)
        addCarta(db.state, { rodId, parId: 4, codigo: '10C', valor: 10, ordem: 1 });
        addCarta(db.state, { rodId, parId: 4, codigo: '6H', valor: 6, ordem: 2 });
        addCarta(db.state, { rodId, parId: 4, codigo: '7C', valor: 7, ordem: 3 });

        const estado = BlackjackManager.obterEstadoSala(10);
        estado.rodId = rodId;
        estado.fase = 'DEALER';
        estado.jogadores = [
            { id: 1, usuId: 1, usuNome: 'AliceBJ', saldo: 900 },
            { id: 2, usuId: 2, usuNome: 'Bob21_3Cartas', saldo: 900 },
            { id: 3, usuId: 3, usuNome: 'Carol20', saldo: 900 },
            { id: 4, usuId: 4, usuNome: 'DaveBust', saldo: 900 }
        ];

        const io = createMockIo({ salId: 10, connectedSockets: 4 });
        await BlackjackManager.apurarResultados(io, 10, 19, false, false);

        const rodFin = io.emitted.find((e) => e.event === 'rodada_finalizada');
        assert.ok(rodFin);

        const byUsu = new Map(rodFin.data.resultados.map((r) => [r.usuId, r]));
        assert.strictEqual(byUsu.get(1).moeda21Ganha, 1);
        assert.strictEqual(byUsu.get(1).totalMoedas21, 1);
        assert.strictEqual(byUsu.get(2).moeda21Ganha, 1);
        assert.strictEqual(byUsu.get(2).totalMoedas21, 1);
        assert.strictEqual(byUsu.get(3).moeda21Ganha, 0);
        assert.strictEqual(byUsu.get(3).totalMoedas21, 0);
        assert.strictEqual(byUsu.get(4).moeda21Ganha, 0);
        assert.strictEqual(byUsu.get(4).totalMoedas21, 0);

        // Deduplicação por (usuId, rodId): tentar premiar novamente na mesma rodada NÃO credita 2x
        const dupAlice = EconomiaService.concederMoeda21PorRodada(1, rodId);
        assert.strictEqual(dupAlice.concedida, false);
        assert.strictEqual(dupAlice.moedas21, 1);

        // Re-executar apurarResultados com mesmo rodId também não duplica Moeda 21
        estado.rodId = rodId;
        db.state.rodadas[0].rod_dtfim = null;
        await BlackjackManager.apurarResultados(io, 10, 21, false, false);
        const rodFin2 = io.emitted.filter((e) => e.event === 'rodada_finalizada')[1];
        const byUsu2 = new Map(rodFin2.data.resultados.map((r) => [r.usuId, r]));
        assert.strictEqual(byUsu2.get(1).moeda21Ganha, 0);
        assert.strictEqual(byUsu2.get(1).totalMoedas21, 1);
        assert.strictEqual(byUsu2.get(2).moeda21Ganha, 0);
        assert.strictEqual(byUsu2.get(2).totalMoedas21, 1);

        // Em rodada diferente (rodId=102), mesmo usuário volta a poder ganhar Moeda 21 (inclusive em empate 21 vs 21)
        const rodId2 = 102;
        const novaPremiacao = EconomiaService.concederMoeda21PorRodada(2, rodId2);
        assert.strictEqual(novaPremiacao.concedida, true);
        assert.strictEqual(novaPremiacao.moedas21, 2);

        // Verifica sincronizar_mesa carregando totalMoedas21 atualizado
        await BlackjackManager.emitirEstadoMesa(io, 10);
        const sync = io.emitted.find((e) => e.event === 'sincronizar_mesa');
        assert.strictEqual(sync.data.jogadores.find((j) => j.usuId === 2).totalMoedas21, 2);
    });

    it('SOCK-03: Ciclo de limite de rodadas (maxRodadas: 2, SALA_LIMITE_ENCERRAMENTO_MS=20) finaliza rodada 1, encerra na rodada 2 e bloqueia novas rodadas', async () => {
        const existedMetaBefore = fs.existsSync(DATA_SALAS_META_PATH);
        process.env.SALA_LIMITE_ENCERRAMENTO_MS = '20';

        const db = createInMemoryGameplayDb({
            salas: [{ sal_id: 10, sal_nome: 'Mesa Curta', usu_id: 1, criador_nome: 'Alice' }],
            participantes: [
                { par_id: 1, par_ordem: 1, par_saldo: 1000, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        SalaMetaService.definirConfigSala(10, 2);
        const io = createMockIo({ salId: 10, connectedSockets: 1 });

        // Rodada 1
        await BlackjackManager.iniciarFaseApostas(io, 10);
        const estado = BlackjackManager.obterEstadoSala(10);
        const rod1 = estado.rodId;
        db.state.apostas.push({ apo_id: 1, apo_valor: 100, par_id: 1, rod_id: rod1 });
        addCarta(db.state, { rodId: rod1, parId: 1, codigo: '10S', valor: 10, ordem: 1 });
        addCarta(db.state, { rodId: rod1, parId: 1, codigo: '9H', valor: 9, ordem: 2 });
        estado.fase = 'DEALER';

        await BlackjackManager.apurarResultados(io, 10, 18, false, false);

        const fin1 = io.emitted.find((e) => e.event === 'rodada_finalizada');
        assert.ok(fin1);
        assert.strictEqual(fin1.data.maxRodadas, 2);
        assert.strictEqual(fin1.data.rodadasRealizadas, 1);
        assert.strictEqual(fin1.data.limiteRodadasAtingido, false);
        assert.strictEqual(fin1.data.tempoProximaRodada, 5);
        assert.strictEqual(typeof fin1.data.deadlineMs, 'number');

        // Antecipar próxima rodada ainda funciona após rodada 1
        await BlackjackManager.solicitarProximaRodada(io, 10, 1);
        assert.strictEqual(estado.fase, 'APOSTAS');
        assert.strictEqual(db.state.rodadas.length, 2);

        const rod2 = estado.rodId;
        assert.notStrictEqual(rod2, rod1);
        db.state.apostas.push({ apo_id: 2, apo_valor: 100, par_id: 1, rod_id: rod2 });
        addCarta(db.state, { rodId: rod2, parId: 1, codigo: 'AS', valor: 11, ordem: 1 });
        addCarta(db.state, { rodId: rod2, parId: 1, codigo: 'QD', valor: 10, ordem: 2 });
        estado.fase = 'DEALER';

        // Rodada 2 -> atinge maxRodadas=2
        await BlackjackManager.apurarResultados(io, 10, 17, false, false);

        const fins = io.emitted.filter((e) => e.event === 'rodada_finalizada');
        assert.strictEqual(fins.length, 2);
        const fin2 = fins[1];
        assert.strictEqual(fin2.data.maxRodadas, 2);
        assert.strictEqual(fin2.data.rodadasRealizadas, 2);
        assert.strictEqual(fin2.data.limiteRodadasAtingido, true);
        assert.strictEqual(fin2.data.tempoProximaRodada, 0);
        assert.strictEqual(fin2.data.deadlineMs, null);
        assert.strictEqual(fin2.data.resultados[0].moeda21Ganha, 1);

        // Tentativas de iniciar nova rodada são bloqueadas
        await BlackjackManager.solicitarProximaRodada(io, 10, 1);
        await BlackjackManager.iniciarFaseApostas(io, 10);
        await BlackjackManager.jogadorEntrou(io, 10);
        assert.strictEqual(db.state.rodadas.length, 2, 'Não deve criar rodada extra após atingir limite');

        // Aguarda timer SALA_LIMITE_ENCERRAMENTO_MS (20ms) disparar sala_encerrada e remover sala
        await new Promise((resolve) => setTimeout(resolve, 60));

        const encerrada = io.emitted.find((e) => e.event === 'sala_encerrada');
        assert.ok(encerrada, 'Deve emitir sala_encerrada após atingir limite_rodadas');
        assert.deepStrictEqual(encerrada.data, {
            salId: 10,
            motivo: 'limite_rodadas',
            maxRodadas: 2,
            rodadasRealizadas: 2,
            limiteRodadasAtingido: true,
            mensagem: 'Sala encerrada: o limite de 2 rodadas foi atingido.'
        });
        assert.ok(io.leftRooms.includes('sala_10'), 'Sockets devem sair da room sala_10');
        assert.strictEqual(db.state.salas.length, 0, 'Sala deve ser removida via SalaRepository.fecharERemover');
        assert.strictEqual(SalaMetaService.obterMetaSala(10).maxRodadas, null, 'Metadados da sala devem ser limpos');

        if (!existedMetaBefore) {
            assert.strictEqual(fs.existsSync(DATA_SALAS_META_PATH), false, 'NODE_ENV=test não pode gravar salas-meta.json');
        }
    });

    it('SOCK-04: Sala ilimitada (maxRodadas: null) nunca atinge limite e sala_encerrada preserva motivos inatividade e nao_encontrada', async () => {
        const db = createInMemoryGameplayDb({
            salas: [{ sal_id: 20, sal_nome: 'Sala Infinita', usu_id: 1, criador_nome: 'Alice' }],
            participantes: [{ par_id: 20, par_ordem: 1, par_saldo: 1000, sal_id: 20, usu_id: 1, usu_nome: 'Alice' }]
        });
        db.state.rodadas.push({ rod_id: 201, rod_codigobaralho: 'd2', rod_dtinicio: new Date(), rod_dtfim: null, sal_id: 20 });
        db.state.apostas.push({ apo_id: 20, apo_valor: 50, par_id: 20, rod_id: 201 });
        addCarta(db.state, { rodId: 201, parId: 20, codigo: '10D', valor: 10, ordem: 1 });
        addCarta(db.state, { rodId: 201, parId: 20, codigo: '8C', valor: 8, ordem: 2 });

        MockConnectionPool.customHandler = db.handler;
        SalaMetaService.definirConfigSala(20, null);

        const estado = BlackjackManager.obterEstadoSala(20);
        estado.rodId = 201;
        estado.fase = 'DEALER';
        estado.jogadores = [{ id: 20, usuId: 1, usuNome: 'Alice', saldo: 1000 }];

        const io = createMockIo({ salId: 20, connectedSockets: 1 });
        await BlackjackManager.apurarResultados(io, 20, 17, false, false);

        const rodFin = io.emitted.find((e) => e.event === 'rodada_finalizada');
        assert.strictEqual(rodFin.data.maxRodadas, null);
        assert.strictEqual(rodFin.data.rodadasRealizadas, 1);
        assert.strictEqual(rodFin.data.limiteRodadasAtingido, false);
        assert.strictEqual(rodFin.data.tempoProximaRodada, 5);

        // Verifica sala_encerrada motivo 'inatividade' via SalaExpirationService
        db.state.inativas = [{ sal_id: 20, sal_nome: 'Sala Infinita', ultima_movimentacao: null, segundos_inativa: 50000 }];
        BlackjackManager.resetarEstadoSala(20);
        const fechadas = await SalaExpirationService.fecharSalasExpiradas(io);
        assert.strictEqual(fechadas.length, 1);
        const encInat = io.emitted.find((e) => e.event === 'sala_encerrada' && e.data?.motivo === 'inatividade');
        assert.ok(encInat);
        assert.strictEqual(encInat.data.salId, 20);

        // Verifica sala_encerrada motivo 'nao_encontrada' via jogoSocket entrar_sala
        db.state.inativas = [];
        jogoSocket(io);
        const sock = io.connectMockSocket({ id: 'sock_missing', usuId: 1, usuNome: 'Alice' });
        await sock.triggerClientEvent('entrar_sala', { salId: 999 });
        const encMissing = sock.emittedSelf.find((e) => e.event === 'sala_encerrada');
        assert.ok(encMissing);
        assert.strictEqual(encMissing.data.salId, 999);
        assert.strictEqual(encMissing.data.motivo, 'nao_encontrada');
    });

    it('SOCK-05: sincronizarSaldoUsuarioEmSalas destrava sala em AGUARDANDO_JOGADORES quando saldo sobe para >= 10', async () => {
        const db = createInMemoryGameplayDb({
            salas: [{ sal_id: 10, sal_nome: 'Mesa Travada', usu_id: 1, criador_nome: 'Alice' }],
            participantes: [
                { par_id: 1, par_ordem: 1, par_saldo: 5.0, sal_id: 10, usu_id: 1, usu_nome: 'Alice' }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        const io = createMockIo({ salId: 10, connectedSockets: 1 });
        BlackjackManager.registrarConexaoSala(10, 1, 'sock_1');

        // Com saldo < 10, jogadorEntrou mantém AGUARDANDO_JOGADORES
        await BlackjackManager.jogadorEntrou(io, 10);
        const estado = BlackjackManager.obterEstadoSala(10);
        assert.strictEqual(estado.fase, 'AGUARDANDO_JOGADORES');
        assert.strictEqual(db.state.rodadas.length, 0);

        // Credita +400 no banco e sincroniza saldo via BlackjackManager
        db.state.participantes[0].par_saldo = 405.0;
        await BlackjackManager.sincronizarSaldoUsuarioEmSalas(io, 1, 400);

        const syncEvent = io.emitted.find((e) => e.event === 'sincronizar_mesa' && e.room === 'sala_10');
        assert.ok(syncEvent, 'Deve emitir sincronizar_mesa antes de iniciar apostas');
        assert.strictEqual(syncEvent.data.jogadores[0].saldo, 405);

        const faseApostas = io.emitted.find((e) => e.event === 'fase_apostas_iniciada' && e.room === 'sala_10');
        assert.ok(faseApostas, 'Deve destravar a mesa e emitir fase_apostas_iniciada');
        assert.strictEqual(estado.fase, 'APOSTAS');
        assert.strictEqual(db.state.rodadas.length, 1);
        assert.strictEqual(faseApostas.data.participantesElegiveis[0].saldo, 405);
    });

    it('SOCK-06: jogadorSaiu e sair_sala não criam estado fantasma após resetarEstadoSala/encerramento', async () => {
        const db = createInMemoryGameplayDb({
            salas: [],
            participantes: []
        });
        MockConnectionPool.customHandler = db.handler;

        const io = createMockIo({ salId: 10, connectedSockets: 0 });

        // Inicializa e depois reseta a sala (simulando sala encerrada)
        BlackjackManager.obterEstadoSala(10);
        BlackjackManager.registrarMovimentacao(10);
        assert.strictEqual(BlackjackManager.possuiEstadoSala(10), true);

        BlackjackManager.resetarEstadoSala(10);
        assert.strictEqual(BlackjackManager.possuiEstadoSala(10), false);
        assert.strictEqual(BlackjackManager.obterUltimaMovimentacao(10), null);

        // Chamada direta a jogadorSaiu em sala encerrada não recria estado nem emite eventos
        await BlackjackManager.jogadorSaiu(io, 10, 1);
        assert.strictEqual(BlackjackManager.possuiEstadoSala(10), false);
        assert.strictEqual(BlackjackManager.obterUltimaMovimentacao(10), null);
        assert.strictEqual(io.emitted.length, 0);

        // Chamada via evento sair_sala em sala inexistente no banco e sem estado em memória
        jogoSocket(io);
        const sock = io.connectMockSocket({ id: 'sock_ghost', usuId: 1, usuNome: 'Alice' });
        sock.salIdAtual = 10;
        sock.join('sala_10');
        BlackjackManager.registrarConexaoSala(10, 1, 'sock_ghost');

        await sock.triggerClientEvent('sair_sala', { salId: 10 });
        assert.strictEqual(sock.salIdAtual, null);
        assert.strictEqual(BlackjackManager.possuiEstadoSala(10), false);
        assert.strictEqual(BlackjackManager.obterUltimaMovimentacao(10), null);
        assert.strictEqual(io.emitted.length, 0);
    });
});
