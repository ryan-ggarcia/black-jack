import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import EventEmitter from 'node:events';
import jwt from 'jsonwebtoken';

import { app, io as serverIo } from '../server.js';
import BlackjackManager from '../sockets/blackjackManager.js';
import jogoSocket from '../sockets/jogoSocket.js';
import EconomiaService from '../services/economiaService.js';
import SalaMetaService from '../services/salaMetaService.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import { MockConnectionPool } from './mockPool.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';
const DOZE_HORAS_MS = 12 * 60 * 60 * 1000;
const round2 = (v) => Math.round(Number(v) * 100) / 100;

function signToken(usuario, expiresIn = '1h') {
    return jwt.sign(
        { id: usuario.id, nome: usuario.nome, email: `u${usuario.id}@fipp21.com` },
        JWT_SECRET,
        { expiresIn }
    );
}

function createFullInMemoryDb({ usuarios = [] } = {}) {
    const state = {
        usuarios: usuarios.map((u) => ({ ...u })),
        salas: [],
        participantes: [],
        rodadas: [],
        apostas: [],
        cartas: [],
        turnos: [],
        nextSalId: 1,
        nextParId: 1,
        nextRodId: 1,
        nextApoId: 1,
        nextCarId: 1,
        nextTurId: 1
    };

    const nomeUsuario = (usuId) => {
        const u = state.usuarios.find((x) => Number(x.usu_id) === Number(usuId));
        return u ? u.usu_nome : `User${usuId}`;
    };

    const contarAtivos = (salId) =>
        state.participantes.filter((p) => Number(p.sal_id) === Number(salId) && p.par_dtsaida === null).length;

    const handler = (sql, vals = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();

        if (norm.includes('FROM ( SELECT s.sal_id') && norm.includes('TIMESTAMPDIFF')) {
            return [];
        }

        // SalaRepository
        if (norm.startsWith('INSERT INTO tb_sala')) {
            const [nome, usuId] = vals;
            const sal_id = state.nextSalId++;
            state.salas.push({
                sal_id,
                sal_nome: nome,
                usu_id: Number(usuId),
                criador_nome: nomeUsuario(usuId)
            });
            return { insertId: sal_id, affectedRows: 1 };
        }
        if (norm.includes('FROM tb_sala s') && norm.includes('WHERE s.usu_id = ?') && norm.includes('EXISTS')) {
            const usuId = Number(vals[0]);
            return state.salas
                .filter((s) => {
                    const criador = Number(s.usu_id) === usuId;
                    const ativo = state.participantes.some(
                        (p) => Number(p.sal_id) === Number(s.sal_id) && Number(p.usu_id) === usuId && p.par_dtsaida === null
                    );
                    return criador || ativo;
                })
                .sort((a, b) => Number(b.sal_id) - Number(a.sal_id))
                .map((s) => ({ ...s, total_jogadores: contarAtivos(s.sal_id) }));
        }
        if (norm.includes('FROM tb_sala s') && norm.includes('ORDER BY s.sal_id DESC')) {
            return [...state.salas]
                .sort((a, b) => Number(b.sal_id) - Number(a.sal_id))
                .map((s) => ({ ...s, total_jogadores: contarAtivos(s.sal_id) }));
        }
        if (norm.includes('FROM tb_sala s') && norm.includes('WHERE s.sal_id = ?')) {
            const salId = Number(vals[0]);
            return state.salas.filter((s) => Number(s.sal_id) === salId);
        }
        if (norm.startsWith('DELETE c FROM tb_carta')) {
            const salId = Number(vals[0]);
            const rids = new Set(state.rodadas.filter((r) => Number(r.sal_id) === salId).map((r) => r.rod_id));
            state.cartas = state.cartas.filter((c) => !rids.has(Number(c.rod_id)));
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE t FROM tb_turno')) {
            const salId = Number(vals[0]);
            const rids = new Set(state.rodadas.filter((r) => Number(r.sal_id) === salId).map((r) => r.rod_id));
            state.turnos = state.turnos.filter((t) => !rids.has(Number(t.rod_id)));
            return { affectedRows: 1 };
        }
        if (norm.startsWith('DELETE a FROM tb_aposta')) {
            const salId = Number(vals[0]);
            const rids = new Set(state.rodadas.filter((r) => Number(r.sal_id) === salId).map((r) => r.rod_id));
            state.apostas = state.apostas.filter((a) => !rids.has(Number(a.rod_id)));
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
            const par_id = state.nextParId++;
            state.participantes.push({
                par_id,
                par_dtentrada: new Date(),
                par_dtsaida: null,
                par_ordem: ordem,
                par_saldo: round2(saldo ?? 1000),
                sal_id: Number(salId),
                usu_id: Number(usuId),
                usu_nome: nomeUsuario(usuId)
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
        if (norm.includes('FROM tb_participante p') && norm.includes('WHERE p.sal_id IN (')) {
            const ids = new Set(vals.map(Number));
            return state.participantes
                .filter((p) => ids.has(Number(p.sal_id)) && p.par_dtsaida === null)
                .sort((a, b) => Number(a.par_ordem) - Number(b.par_ordem));
        }
        if (norm.includes('FROM tb_participante p') && norm.includes('WHERE p.sal_id = ? AND p.par_dtsaida IS NULL')) {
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
            const rod_id = state.nextRodId++;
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
            const apo_id = state.nextApoId++;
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
            const car_id = state.nextCarId++;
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
            const tur_id = state.nextTurId++;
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

function createInteractiveMockIo() {
    const emitted = [];
    const rooms = new Map();
    const socketInstances = new Map();
    const connectionHandlers = [];

    const io = {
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
        emit(event, data) {
            emitted.push({ room: null, event, data });
        },
        in(room) {
            return {
                async fetchSockets() {
                    const set = rooms.get(room);
                    if (!set) return [];
                    return Array.from(set).map((id) => socketInstances.get(id)).filter(Boolean);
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
            socket.triggerClientEvent = async (event, payload) => {
                for (const fn of socket.listeners(event)) {
                    await fn(payload);
                }
            };
            socketInstances.set(socket.id, socket);
            for (const h of connectionHandlers) {
                h(socket);
            }
            return socket;
        }
    };

    return io;
}

async function requestJson(port, method, reqPath, { token = null, body = undefined } = {}) {
    return new Promise((resolve, reject) => {
        const payload = body !== undefined ? JSON.stringify(body) : null;
        const headers = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (payload !== null) {
            headers['Content-Type'] = 'application/json';
            headers['Content-Length'] = Buffer.byteLength(payload);
        }

        const req = http.request(
            { hostname: '127.0.0.1', port, path: reqPath, method, headers },
            (res) => {
                let raw = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => {
                    raw += chunk;
                });
                res.on('end', () => {
                    let parsed = null;
                    try {
                        parsed = raw ? JSON.parse(raw) : null;
                    } catch {
                        parsed = raw;
                    }
                    resolve({ status: res.statusCode, body: parsed });
                });
            }
        );

        req.on('error', reject);
        if (payload !== null) req.write(payload);
        req.end();
    });
}

describe('[ITER-1 E2E] Lobby, Presença, Limite de Rodadas, Moedas 21 & Economia', () => {
    let httpServer;
    let port;
    const originalFetch = global.fetch;
    const originalLimiteMs = process.env.SALA_LIMITE_ENCERRAMENTO_MS;

    before(async () => {
        httpServer = http.createServer(app);
        await new Promise((resolve) => {
            httpServer.listen(0, '127.0.0.1', () => {
                port = httpServer.address().port;
                resolve();
            });
        });
    });

    after(async () => {
        app.set('io', serverIo);
        if (httpServer) {
            httpServer.closeAllConnections?.();
            await new Promise((resolve) => httpServer.close(resolve));
        }
    });

    beforeEach(() => {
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
        for (let i = 1; i <= 10; i++) {
            BlackjackManager.resetarEstadoSala(i);
        }
        MockConnectionPool.customHandler = null;
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        app.set('io', serverIo);
        if (originalLimiteMs === undefined) {
            delete process.env.SALA_LIMITE_ENCERRAMENTO_MS;
        } else {
            process.env.SALA_LIMITE_ENCERRAMENTO_MS = originalLimiteMs;
        }
        t.mock.restoreAll();
        global.fetch = originalFetch;
    });

    it('E2E-01: Fluxo completo de criação de sala, presença em /api/salas/minhas, rodada com Moeda 21 e encerramento automático', async () => {
        process.env.SALA_LIMITE_ENCERRAMENTO_MS = '20';

        const db = createFullInMemoryDb({
            usuarios: [
                { usu_id: 1, usu_nome: 'Gui' },
                { usu_id: 2, usu_nome: 'Ana' },
                { usu_id: 3, usu_nome: 'Bia' }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        const io = createInteractiveMockIo();
        jogoSocket(io);
        app.set('io', io);

        const tokenGui = signToken({ id: 1, nome: 'Gui' });
        const tokenAna = signToken({ id: 2, nome: 'Ana' });
        const tokenBia = signToken({ id: 3, nome: 'Bia' });

        // Validações de maxRodadas em POST /api/salas
        const badRes = await requestJson(port, 'POST', '/api/salas', {
            token: tokenGui,
            body: { nome: 'Inválida', maxRodadas: -1 }
        });
        assert.strictEqual(badRes.status, 400);

        const bad101 = await requestJson(port, 'POST', '/api/salas', {
            token: tokenGui,
            body: { nome: 'Inválida 101', maxRodadas: 101 }
        });
        assert.strictEqual(bad101.status, 400);

        const badStr = await requestJson(port, 'POST', '/api/salas', {
            token: tokenGui,
            body: { nome: 'Inválida Str', maxRodadas: 'abc' }
        });
        assert.strictEqual(badStr.status, 400);

        // Gui cria sala de 1 rodada
        const criarRes = await requestJson(port, 'POST', '/api/salas', {
            token: tokenGui,
            body: { nome: 'Mesa Relâmpago', maxRodadas: 1 }
        });
        assert.strictEqual(criarRes.status, 201);
        const salId = criarRes.body.sala.id;
        assert.strictEqual(criarRes.body.sala.maxRodadas, 1);
        assert.strictEqual(criarRes.body.sala.rodadasRealizadas, 0);

        // Ana entra via REST (sem socket -> ausente); Bia entra e sai via REST (par_dtsaida preenchido)
        await requestJson(port, 'POST', `/api/salas/${salId}/entrar`, { token: tokenAna });
        await requestJson(port, 'POST', `/api/salas/${salId}/entrar`, { token: tokenBia });
        await requestJson(port, 'POST', `/api/salas/${salId}/sair`, { token: tokenBia });

        // Gui conecta socket -> inicia APOSTAS (Gui = jogando, Ana = ausente, Bia = excluída pois saiu)
        const sockGui = io.connectMockSocket({ id: 's_gui', usuId: 1, usuNome: 'Gui' });
        await sockGui.triggerClientEvent('entrar_sala', { salId });

        const minhasGui = await requestJson(port, 'GET', '/api/salas/minhas', { token: tokenGui });
        assert.strictEqual(minhasGui.status, 200);
        assert.strictEqual(minhasGui.body.salas.length, 1);
        assert.strictEqual(minhasGui.body.salas[0].maxRodadas, 1);
        assert.strictEqual(minhasGui.body.salas[0].rodadasRealizadas, 0);
        assert.deepStrictEqual(
            minhasGui.body.salas[0].participantes.map((p) => ({ usuId: p.usuId, statusPresenca: p.statusPresenca })),
            [
                { usuId: 1, statusPresenca: 'jogando' },
                { usuId: 2, statusPresenca: 'ausente' }
            ]
        );

        const minhasBia = await requestJson(port, 'GET', '/api/salas/minhas', { token: tokenBia });
        assert.strictEqual(minhasBia.body.salas.length, 0, 'Bia saiu e não é criadora -> não lista em minhas');

        // Prepara rodada com Gui somando 21 (AS + KH) e Ana somando 20 (10D + QD)
        const estado = BlackjackManager.obterEstadoSala(salId);
        const rodId = estado.rodId;
        db.state.apostas.push({ apo_id: ++db.state.nextApoId, apo_valor: 100, par_id: 1, rod_id: rodId });
        db.state.apostas.push({ apo_id: ++db.state.nextApoId, apo_valor: 100, par_id: 2, rod_id: rodId });
        db.state.cartas.push(
            { car_id: 1, car_codigo: 'AS', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 11, car_naipe: 'SPADES', par_id: 1, rod_id: rodId },
            { car_id: 2, car_codigo: 'KH', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 10, car_naipe: 'HEARTS', par_id: 1, rod_id: rodId },
            { car_id: 3, car_codigo: '10D', car_imagem: '', car_ordem: 1, car_visivel: 'S', car_valor: 10, car_naipe: 'DIAMONDS', par_id: 2, rod_id: rodId },
            { car_id: 4, car_codigo: 'QD', car_imagem: '', car_ordem: 2, car_visivel: 'S', car_valor: 10, car_naipe: 'DIAMONDS', par_id: 2, rod_id: rodId }
        );
        estado.fase = 'DEALER';
        await BlackjackManager.apurarResultados(io, salId, 18, false, false);

        const rodFin = io.emitted.find((e) => e.event === 'rodada_finalizada');
        assert.strictEqual(rodFin.data.limiteRodadasAtingido, true);
        assert.strictEqual(rodFin.data.rodadasRealizadas, 1);
        assert.strictEqual(rodFin.data.resultados.find((r) => r.usuId === 1).moeda21Ganha, 1);
        assert.strictEqual(rodFin.data.resultados.find((r) => r.usuId === 2).moeda21Ganha, 0);

        // Aguarda encerramento automático
        await new Promise((resolve) => setTimeout(resolve, 60));
        const enc = io.emitted.find((e) => e.event === 'sala_encerrada' && e.data.motivo === 'limite_rodadas');
        assert.ok(enc);
        assert.strictEqual(db.state.salas.length, 0);

        // Gui agora possui 1 Moeda 21 e está fora de mesa -> compra pack_pequeno (+250 fichas) e entra em nova sala
        const saldoAntesCompra = EconomiaService.obterFichas(1);
        const compraRes = await requestJson(port, 'POST', '/api/economia/comprar', {
            token: tokenGui,
            body: { pacoteId: 'pack_pequeno' }
        });
        assert.strictEqual(compraRes.status, 200);
        assert.strictEqual(compraRes.body.economia.moedas21, 0);
        assert.strictEqual(compraRes.body.economia.fichas, round2(saldoAntesCompra + 250));

        // Nova sala criada por Ana -> Gui entra via REST e ParticipanteRepository.entrar recebe o saldo atualizado
        const salaNova = await requestJson(port, 'POST', '/api/salas', {
            token: tokenAna,
            body: { nome: 'Mesa 2', maxRodadas: 10 }
        });
        const entraGui = await requestJson(port, 'POST', `/api/salas/${salaNova.body.sala.id}/entrar`, {
            token: tokenGui
        });
        assert.strictEqual(entraGui.status, 200);
        assert.strictEqual(entraGui.body.participante.saldo, round2(saldoAntesCompra + 250));
    });

    it('E2E-02: Ciclo completo de resgate 12h + compra em mesa ativa + fallback ParticipanteRepository.entrar(1000)', async (t) => {
        const baseNow = Date.UTC(2026, 11, 8, 15, 0, 0);
        t.mock.timers.enable({ apis: ['Date'], now: baseNow });

        const db = createFullInMemoryDb({
            usuarios: [{ usu_id: 5, usu_nome: 'Marina' }]
        });
        MockConnectionPool.customHandler = db.handler;

        const io = createInteractiveMockIo();
        app.set('io', io);
        const tokenMarina = signToken({ id: 5, nome: 'Marina' }, '48h');

        // Cria sala e mantém Marina ativa
        const salaRes = await requestJson(port, 'POST', '/api/salas', {
            token: tokenMarina,
            body: { nome: 'Sala Economia', maxRodadas: null }
        });
        const salId = salaRes.body.sala.id;
        assert.strictEqual(salaRes.body.participante.saldo, 1000);

        // 1º resgate (+400) sincroniza tb_participante e economia
        const r1 = await requestJson(port, 'POST', '/api/economia/resgatar', { token: tokenMarina });
        assert.strictEqual(r1.status, 200);
        assert.strictEqual(r1.body.economia.fichas, 1400);
        assert.strictEqual(db.state.participantes[0].par_saldo, 1400);

        // Bloqueio imediato (429)
        const rBlocked = await requestJson(port, 'POST', '/api/economia/resgatar', { token: tokenMarina });
        assert.strictEqual(rBlocked.status, 429);
        assert.ok(rBlocked.body.restanteMs > 0);
        assert.ok(rBlocked.body.proximoResgateEm);

        // Após 12h, libera novo resgate
        t.mock.timers.tick(DOZE_HORAS_MS);
        const r2 = await requestJson(port, 'POST', '/api/economia/resgatar', { token: tokenMarina });
        assert.strictEqual(r2.status, 200);
        assert.strictEqual(r2.body.economia.fichas, 1800);
        assert.strictEqual(db.state.participantes[0].par_saldo, 1800);

        // ParticipanteRepository.entrar mantém default 1000 quando chamado diretamente sem saldoInicial
        const partRepo = new ParticipanteRepository();
        const outro = await partRepo.entrar(salId, 99);
        assert.strictEqual(outro.saldo, 1000);
    });
});
