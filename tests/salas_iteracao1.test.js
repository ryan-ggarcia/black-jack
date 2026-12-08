import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import jwt from 'jsonwebtoken';

import { app, io as serverIo } from '../server.js';
import BlackjackManager from '../sockets/blackjackManager.js';
import EconomiaService from '../services/economiaService.js';
import SalaMetaService from '../services/salaMetaService.js';
import SalaRepository from '../repositories/SalaRepository.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import { MockConnectionPool } from './mockPool.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';
const round2 = (v) => Math.round(Number(v) * 100) / 100;

function signToken(usuario) {
    return jwt.sign(
        { id: usuario.id, nome: usuario.nome, email: usuario.email || `u${usuario.id}@fipp21.com` },
        JWT_SECRET,
        { expiresIn: '1h' }
    );
}

function createInMemorySalasDb({ usuarios = [], salas = [], participantes = [] } = {}) {
    const state = {
        usuarios: usuarios.map((u) => ({ ...u })),
        salas: salas.map((s) => ({ ...s })),
        participantes: participantes.map((p) => ({
            par_dtentrada: new Date(),
            par_dtsaida: null,
            ...p,
            par_saldo: round2(p.par_saldo ?? 1000)
        })),
        nextSalId: salas.reduce((m, s) => Math.max(m, Number(s.sal_id || 0)), 0) + 1,
        nextParId: participantes.reduce((m, p) => Math.max(m, Number(p.par_id || 0)), 0) + 1
    };

    const nomeUsuario = (usuId) => {
        const u = state.usuarios.find((item) => Number(item.usu_id) === Number(usuId));
        return u ? u.usu_nome : `Usuario${usuId}`;
    };

    const contarAtivosSala = (salId) =>
        state.participantes.filter((p) => Number(p.sal_id) === Number(salId) && p.par_dtsaida === null).length;

    const handler = (sql, vals = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();

        // SalaExpirationService.listarInativas -> nenhuma sala expirada por padrão
        if (norm.includes('FROM ( SELECT s.sal_id') && norm.includes('TIMESTAMPDIFF')) {
            return [];
        }

        // SalaRepository.criar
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

        // SalaRepository.listarMinhas
        if (
            norm.includes('FROM tb_sala s') &&
            norm.includes('WHERE s.usu_id = ?') &&
            norm.includes('EXISTS')
        ) {
            const usuId = Number(vals[0]);
            return state.salas
                .filter((s) => {
                    const ehCriador = Number(s.usu_id) === usuId;
                    const participaAtivo = state.participantes.some(
                        (p) =>
                            Number(p.sal_id) === Number(s.sal_id) &&
                            Number(p.usu_id) === usuId &&
                            p.par_dtsaida === null
                    );
                    return ehCriador || participaAtivo;
                })
                .sort((a, b) => Number(b.sal_id) - Number(a.sal_id))
                .map((s) => ({
                    sal_id: s.sal_id,
                    sal_nome: s.sal_nome,
                    usu_id: s.usu_id,
                    criador_nome: s.criador_nome || nomeUsuario(s.usu_id),
                    total_jogadores: contarAtivosSala(s.sal_id)
                }));
        }

        // SalaRepository.listar
        if (norm.includes('FROM tb_sala s') && norm.includes('ORDER BY s.sal_id DESC')) {
            return [...state.salas]
                .sort((a, b) => Number(b.sal_id) - Number(a.sal_id))
                .map((s) => ({
                    sal_id: s.sal_id,
                    sal_nome: s.sal_nome,
                    usu_id: s.usu_id,
                    criador_nome: s.criador_nome || nomeUsuario(s.usu_id),
                    total_jogadores: contarAtivosSala(s.sal_id)
                }));
        }

        // SalaRepository.buscarPorId
        if (norm.includes('FROM tb_sala s') && norm.includes('WHERE s.sal_id = ?')) {
            const salId = Number(vals[0]);
            return state.salas
                .filter((s) => Number(s.sal_id) === salId)
                .map((s) => ({
                    sal_id: s.sal_id,
                    sal_nome: s.sal_nome,
                    usu_id: s.usu_id,
                    criador_nome: s.criador_nome || nomeUsuario(s.usu_id)
                }));
        }

        // ParticipanteRepository.entrar -> próxima ordem
        if (norm.includes('COALESCE(MAX(par_ordem), 0) + 1 AS proxima_ordem')) {
            const salId = Number(vals[0]);
            const maxOrdem = state.participantes
                .filter((p) => Number(p.sal_id) === salId && p.par_dtsaida === null)
                .reduce((m, p) => Math.max(m, Number(p.par_ordem || 0)), 0);
            return [{ proxima_ordem: maxOrdem + 1 }];
        }

        // ParticipanteRepository.entrar -> INSERT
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

        // ParticipanteRepository.buscarPorId
        if (norm.includes('FROM tb_participante p') && norm.includes('WHERE p.par_id = ?')) {
            const parId = Number(vals[0]);
            return state.participantes
                .filter((p) => Number(p.par_id) === parId)
                .map((p) => ({ ...p, usu_nome: p.usu_nome || nomeUsuario(p.usu_id) }));
        }

        // ParticipanteRepository.buscarAtivoPorUsuarioESala
        if (
            norm.includes('FROM tb_participante p') &&
            norm.includes('WHERE p.sal_id = ? AND p.usu_id = ? AND p.par_dtsaida IS NULL')
        ) {
            const [salId, usuId] = vals.map(Number);
            return state.participantes
                .filter(
                    (p) => Number(p.sal_id) === salId && Number(p.usu_id) === usuId && p.par_dtsaida === null
                )
                .map((p) => ({ ...p, usu_nome: p.usu_nome || nomeUsuario(p.usu_id) }));
        }

        // ParticipanteRepository.listarAtivosPorSalas
        if (norm.includes('FROM tb_participante p') && norm.includes('WHERE p.sal_id IN (')) {
            const salIds = new Set(vals.map(Number));
            return state.participantes
                .filter((p) => salIds.has(Number(p.sal_id)) && p.par_dtsaida === null)
                .sort((a, b) => {
                    if (Number(b.sal_id) !== Number(a.sal_id)) return Number(b.sal_id) - Number(a.sal_id);
                    if (Number(a.par_ordem) !== Number(b.par_ordem)) return Number(a.par_ordem) - Number(b.par_ordem);
                    return Number(a.par_id) - Number(b.par_id);
                })
                .map((p) => ({ ...p, usu_nome: p.usu_nome || nomeUsuario(p.usu_id) }));
        }

        // ParticipanteRepository.listarAtivosPorSala
        if (
            norm.includes('FROM tb_participante p') &&
            norm.includes('WHERE p.sal_id = ? AND p.par_dtsaida IS NULL')
        ) {
            const salId = Number(vals[0]);
            return state.participantes
                .filter((p) => Number(p.sal_id) === salId && p.par_dtsaida === null)
                .sort((a, b) => Number(a.par_ordem) - Number(b.par_ordem))
                .map((p) => ({ ...p, usu_nome: p.usu_nome || nomeUsuario(p.usu_id) }));
        }

        // ParticipanteRepository.sairPorUsuarioESala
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

        return [];
    };

    return { state, handler };
}

function createMockIoForPresence(socketConnections = {}) {
    return {
        to: () => ({ emit: () => {} }),
        emit: () => {},
        in: (room) => ({
            async fetchSockets() {
                const usuIds = socketConnections[room] || [];
                return usuIds.map((usuId, idx) => ({
                    id: `sock_${room}_${usuId}_${idx}`,
                    usuario: { id: usuId }
                }));
            },
            socketsLeave() {}
        })
    };
}

async function requestJson(port, method, path, { token = null, headers = {}, body = undefined } = {}) {
    return new Promise((resolve, reject) => {
        const payload = body !== undefined ? JSON.stringify(body) : null;
        const reqHeaders = { ...headers };
        if (token) {
            reqHeaders.Authorization = `Bearer ${token}`;
        }
        if (payload !== null) {
            reqHeaders['Content-Type'] = 'application/json';
            reqHeaders['Content-Length'] = Buffer.byteLength(payload);
        }

        const req = http.request(
            {
                hostname: '127.0.0.1',
                port,
                path,
                method,
                headers: reqHeaders
            },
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
        if (payload !== null) {
            req.write(payload);
        }
        req.end();
    });
}

describe('[ITER-1] Salas REST, Limite de Rodadas, Minhas Salas & Presença', () => {
    let httpServer;
    let port;
    const originalFetch = global.fetch;
    const createdSalIds = new Set();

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
        createdSalIds.clear();
        MockConnectionPool.allLogs = [];
        MockConnectionPool.lastInsertId = 0;
        MockConnectionPool.customHandler = null;
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        app.set('io', createMockIoForPresence());
        global.fetch = async () => {
            throw new Error('Real network disabled in NODE_ENV=test');
        };
    });

    afterEach((t) => {
        for (const id of createdSalIds) {
            BlackjackManager.resetarEstadoSala(id);
        }
        for (const id of [1, 2, 3, 10, 11, 12, 20, 30, 40]) {
            BlackjackManager.resetarEstadoSala(id);
        }
        MockConnectionPool.customHandler = null;
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        app.set('io', serverIo);
        t.mock.restoreAll();
        global.fetch = originalFetch;
    });

    it('SALA-01: POST /api/salas cria sala com maxRodadas válido (5, 10, null, "") e rejeita inválidos (0, -1, -2, 51, 101, 2.5, "abc", "dez")', async () => {
        const db = createInMemorySalasDb({
            usuarios: [{ usu_id: 1, usu_nome: 'Gui' }]
        });
        MockConnectionPool.customHandler = db.handler;
        const token = signToken({ id: 1, nome: 'Gui' });

        // Válido: maxRodadas = 5
        const res5 = await requestJson(port, 'POST', '/api/salas', {
            token,
            body: { nome: 'Mesa VIP', maxRodadas: 5 }
        });
        assert.strictEqual(res5.status, 201);
        assert.strictEqual(res5.body.sucesso, true);
        assert.strictEqual(res5.body.sala.maxRodadas, 5);
        assert.strictEqual(res5.body.sala.rodadasRealizadas, 0);
        assert.strictEqual(res5.body.sala.usuId, 1);
        assert.strictEqual(res5.body.participante.saldo, 1000);
        createdSalIds.add(res5.body.sala.id);

        // Válido: maxRodadas = 10
        const res10 = await requestJson(port, 'POST', '/api/salas', {
            token,
            body: { nome: 'Mesa 10', maxRodadas: 10 }
        });
        assert.strictEqual(res10.status, 201);
        assert.strictEqual(res10.body.sala.maxRodadas, 10);
        createdSalIds.add(res10.body.sala.id);

        // Válido: maxRodadas omitido / null / string vazia -> null (ilimitada)
        for (const payload of [
            { nome: 'Sem Limite Omitido' },
            { nome: 'Sem Limite Null', maxRodadas: null },
            { nome: 'Sem Limite Vazio', maxRodadas: '' }
        ]) {
            const resInf = await requestJson(port, 'POST', '/api/salas', { token, body: payload });
            assert.strictEqual(resInf.status, 201);
            assert.strictEqual(resInf.body.sala.maxRodadas, null);
            assert.strictEqual(resInf.body.sala.rodadasRealizadas, 0);
            createdSalIds.add(resInf.body.sala.id);
        }

        const totalSalasValidas = db.state.salas.length;
        assert.strictEqual(totalSalasValidas, 5);

        // Inválidos -> HTTP 400 sem inserir sala no banco
        for (const invalido of [0, -1, -2, 51, 101, 2.5, 'abc', 'dez', true, {}]) {
            const resBad = await requestJson(port, 'POST', '/api/salas', {
                token,
                body: { nome: 'Mesa Inválida', maxRodadas: invalido }
            });
            assert.strictEqual(
                resBad.status,
                400,
                `Esperado HTTP 400 para maxRodadas=${JSON.stringify(invalido)}`
            );
            assert.strictEqual(resBad.body.sucesso, false);
            assert.ok(
                resBad.body.mensagem.includes('entre 1 e 50'),
                `Mensagem inesperada: ${resBad.body.mensagem}`
            );
        }
        assert.strictEqual(db.state.salas.length, totalSalasValidas, 'Nenhuma sala inválida pode ser criada');
    });

    it('SALA-02: GET /api/salas/minhas roteia corretamente (HTTP 200, não cai em /:id) e filtra por criador OU participante ativo sem duplicatas', async () => {
        const db = createInMemorySalasDb({
            usuarios: [
                { usu_id: 1, usu_nome: 'Gui' },
                { usu_id: 2, usu_nome: 'Ana' },
                { usu_id: 3, usu_nome: 'Carlos' }
            ],
            salas: [
                { sal_id: 10, sal_nome: 'Sala do Gui (Criador + Ativo)', usu_id: 1, criador_nome: 'Gui' },
                { sal_id: 11, sal_nome: 'Sala do Gui (Criador Saiu)', usu_id: 1, criador_nome: 'Gui' },
                { sal_id: 12, sal_nome: 'Sala da Ana (Gui Participa)', usu_id: 2, criador_nome: 'Ana' },
                { sal_id: 13, sal_nome: 'Sala da Ana (Gui Já Saiu)', usu_id: 2, criador_nome: 'Ana' },
                { sal_id: 14, sal_nome: 'Sala Exclusiva do Carlos', usu_id: 3, criador_nome: 'Carlos' }
            ],
            participantes: [
                { par_id: 1, sal_id: 10, usu_id: 1, par_ordem: 1, par_saldo: 1000, par_dtsaida: null },
                { par_id: 2, sal_id: 11, usu_id: 1, par_ordem: 1, par_saldo: 1000, par_dtsaida: new Date() },
                { par_id: 3, sal_id: 12, usu_id: 2, par_ordem: 1, par_saldo: 1200, par_dtsaida: null },
                { par_id: 4, sal_id: 12, usu_id: 1, par_ordem: 2, par_saldo: 950, par_dtsaida: null },
                { par_id: 5, sal_id: 13, usu_id: 2, par_ordem: 1, par_saldo: 1000, par_dtsaida: null },
                { par_id: 6, sal_id: 13, usu_id: 1, par_ordem: 2, par_saldo: 800, par_dtsaida: new Date() },
                { par_id: 7, sal_id: 14, usu_id: 3, par_ordem: 1, par_saldo: 1000, par_dtsaida: null }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        SalaMetaService.definirConfigSala(10, 5);
        SalaMetaService.incrementarRodada(10);
        SalaMetaService.definirConfigSala(12, null);

        const tokenGui = signToken({ id: 1, nome: 'Gui' });
        const res = await requestJson(port, 'GET', '/api/salas/minhas', { token: tokenGui });

        assert.strictEqual(res.status, 200, 'GET /api/salas/minhas deve retornar 200 e não cair em /:id');
        assert.strictEqual(res.body.sucesso, true);

        const ids = res.body.salas.map((s) => s.id);
        assert.deepStrictEqual(
            ids,
            [12, 11, 10],
            'Deve retornar salas onde Gui é criador (10, 11) ou participante ativo (12), em ordem sal_id DESC, sem duplicatas'
        );

        const sala10 = res.body.salas.find((s) => s.id === 10);
        assert.strictEqual(sala10.ehCriador, true);
        assert.strictEqual(sala10.usuarioParticipando, true);
        assert.strictEqual(sala10.maxRodadas, 5);
        assert.strictEqual(sala10.rodadasRealizadas, 1);
        assert.strictEqual(sala10.fase, 'AGUARDANDO_JOGADORES');

        const sala11 = res.body.salas.find((s) => s.id === 11);
        assert.strictEqual(sala11.ehCriador, true);
        assert.strictEqual(sala11.usuarioParticipando, false);
        assert.strictEqual(sala11.participantes.length, 0);

        const sala12 = res.body.salas.find((s) => s.id === 12);
        assert.strictEqual(sala12.ehCriador, false);
        assert.strictEqual(sala12.usuarioParticipando, true);
        assert.strictEqual(sala12.maxRodadas, null);
    });

    it('SALA-03: participantes[] classifica corretamente statusPresenca ("jogando", "aguardando", "ausente") e jogandoAgora', async () => {
        const db = createInMemorySalasDb({
            usuarios: [
                { usu_id: 1, usu_nome: 'Gui' },
                { usu_id: 2, usu_nome: 'Ana' },
                { usu_id: 3, usu_nome: 'Bia' },
                { usu_id: 4, usu_nome: 'Leo' }
            ],
            salas: [
                { sal_id: 20, sal_nome: 'Mesa Ativa', usu_id: 1, criador_nome: 'Gui' },
                { sal_id: 21, sal_nome: 'Mesa Espera', usu_id: 1, criador_nome: 'Gui' }
            ],
            participantes: [
                // Sala 20 em TURNOS: Gui jogando na mão, Ana conectada mas entrante tardia (aguardando), Bia sem socket (ausente), Leo já saiu (excluído)
                { par_id: 101, sal_id: 20, usu_id: 1, par_ordem: 1, par_saldo: 1100, par_dtsaida: null },
                { par_id: 102, sal_id: 20, usu_id: 2, par_ordem: 2, par_saldo: 1000, par_dtsaida: null },
                { par_id: 103, sal_id: 20, usu_id: 3, par_ordem: 3, par_saldo: 900, par_dtsaida: null },
                { par_id: 104, sal_id: 20, usu_id: 4, par_ordem: 4, par_saldo: 500, par_dtsaida: new Date() },
                // Sala 21 em AGUARDANDO_JOGADORES: Gui conectado (aguardando)
                { par_id: 201, sal_id: 21, usu_id: 1, par_ordem: 1, par_saldo: 1000, par_dtsaida: null }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        // Configura estado em memória da Sala 20 (TURNOS com apenas Gui na rodada atual)
        const estado20 = BlackjackManager.obterEstadoSala(20);
        estado20.fase = 'TURNOS';
        estado20.rodId = 777;
        estado20.jogadores = [{ id: 101, usuId: 1, usuNome: 'Gui', saldo: 1100 }];

        // Simula conexões: Gui via BlackjackManager (2 abas, depois remove 1 aba) e Ana via io.in().fetchSockets()
        BlackjackManager.registrarConexaoSala(20, 1, 'sock_gui_1');
        BlackjackManager.registrarConexaoSala(20, 1, 'sock_gui_2');
        BlackjackManager.removerConexaoSala(20, 1, 'sock_gui_1'); // Ainda fica sock_gui_2 conectado!

        BlackjackManager.registrarConexaoSala(21, 1, 'sock_gui_s21');
        app.set('io', createMockIoForPresence({ sala_20: [2] }));

        const tokenGui = signToken({ id: 1, nome: 'Gui' });

        // Verifica /api/salas/minhas
        const resMinhas = await requestJson(port, 'GET', '/api/salas/minhas', { token: tokenGui });
        assert.strictEqual(resMinhas.status, 200);

        const sala20 = resMinhas.body.salas.find((s) => s.id === 20);
        assert.ok(sala20);
        assert.strictEqual(sala20.fase, 'TURNOS');
        assert.strictEqual(sala20.totalJogadores, 3);
        assert.deepStrictEqual(
            sala20.participantes.map((p) => ({
                usuId: p.usuId,
                jogandoAgora: p.jogandoAgora,
                statusPresenca: p.statusPresenca
            })),
            [
                { usuId: 1, jogandoAgora: true, statusPresenca: 'jogando' },
                { usuId: 2, jogandoAgora: false, statusPresenca: 'aguardando' },
                { usuId: 3, jogandoAgora: false, statusPresenca: 'ausente' }
            ]
        );

        const sala21 = resMinhas.body.salas.find((s) => s.id === 21);
        assert.strictEqual(sala21.fase, 'AGUARDANDO_JOGADORES');
        assert.strictEqual(sala21.participantes[0].jogandoAgora, false);
        assert.strictEqual(sala21.participantes[0].statusPresenca, 'aguardando');

        // Quando última aba de Gui fecha na sala 20, statusPresenca vira 'ausente'
        BlackjackManager.removerConexaoSala(20, 1, 'sock_gui_2');
        const resDetalhe = await requestJson(port, 'GET', '/api/salas/20', { token: tokenGui });
        assert.strictEqual(resDetalhe.status, 200);
        assert.strictEqual(resDetalhe.body.sala.fase, 'TURNOS');
        assert.strictEqual(resDetalhe.body.participantes[0].statusPresenca, 'ausente');
        assert.strictEqual(resDetalhe.body.participantes[0].jogandoAgora, false);
    });

    it('SALA-04: GET /api/salas, GET /api/salas/:id e POST /api/salas/:id/entrar retornam metadados e usam saldo da economia', async () => {
        const db = createInMemorySalasDb({
            usuarios: [
                { usu_id: 1, usu_nome: 'Gui' },
                { usu_id: 2, usu_nome: 'Ana' }
            ],
            salas: [{ sal_id: 30, sal_nome: 'Mesa Aberta', usu_id: 1, criador_nome: 'Gui' }],
            participantes: [{ par_id: 301, sal_id: 30, usu_id: 1, par_ordem: 1, par_saldo: 1000, par_dtsaida: null }]
        });
        MockConnectionPool.customHandler = db.handler;

        SalaMetaService.definirConfigSala(30, 8);
        SalaMetaService.incrementarRodada(30);
        EconomiaService.definirFichas(2, 1650);

        const tokenAna = signToken({ id: 2, nome: 'Ana' });
        const resLista = await requestJson(port, 'GET', '/api/salas', { token: tokenAna });
        assert.strictEqual(resLista.status, 200);
        assert.strictEqual(resLista.body.salas[0].maxRodadas, 8);
        assert.strictEqual(resLista.body.salas[0].rodadasRealizadas, 1);
        assert.strictEqual(resLista.body.salas[0].ehCriador, false);
        assert.strictEqual(resLista.body.salas[0].usuarioParticipando, false);

        const resEntrar = await requestJson(port, 'POST', '/api/salas/30/entrar', { token: tokenAna });
        assert.strictEqual(resEntrar.status, 200);
        assert.strictEqual(resEntrar.body.participante.saldo, 1650);
        assert.strictEqual(resEntrar.body.sala.maxRodadas, 8);
        assert.strictEqual(resEntrar.body.sala.rodadasRealizadas, 1);
        assert.strictEqual(resEntrar.body.sala.fase, 'AGUARDANDO_JOGADORES');
        assert.strictEqual(resEntrar.body.participantes.length, 2);
        assert.ok(['jogando', 'aguardando', 'ausente'].includes(resEntrar.body.participantes[1].statusPresenca));
    });

    it('SALA-05: Proteção JWT (401 sem token) e resistência a SQL Injection nos novos métodos de repositório', async () => {
        // Sem token -> HTTP 401
        const unauthMinhas = await requestJson(port, 'GET', '/api/salas/minhas');
        assert.strictEqual(unauthMinhas.status, 401);
        assert.strictEqual(unauthMinhas.body.sucesso, false);

        const unauthCriar = await requestJson(port, 'POST', '/api/salas', { body: { nome: 'Sem Auth' } });
        assert.strictEqual(unauthCriar.status, 401);

        // SQL Injection em SalaRepository.listarMinhas e novos métodos de ParticipanteRepository
        const sqliPayloads = [
            `' OR '1'='1`,
            `1 UNION SELECT * FROM tb_usuario--`,
            `'; DROP TABLE tb_sala; --`
        ];

        const salaRepo = new SalaRepository();
        const partRepo = new ParticipanteRepository();

        for (const payload of sqliPayloads) {
            MockConnectionPool.customHandler = (sql, vals) => {
                assert.ok(!sql.includes(payload), `SQL Injection detectado na query: ${sql}`);
                assert.ok(vals.includes(payload), `Payload deve ir exclusivamente nos parâmetros vinculados: ${vals}`);
                return [];
            };

            await salaRepo.listarMinhas(payload);
            await partRepo.listarAtivosPorSalas([payload, 2]);
            await partRepo.listarSalasAtivasPorUsuario(payload);
        }

        MockConnectionPool.customHandler = (sql, vals) => {
            assert.ok(!sql.includes(`' OR '1'='1`));
            assert.strictEqual(vals[0], 250);
            assert.strictEqual(vals[1], `' OR '1'='1`);
            return { affectedRows: 1 };
        };
        await partRepo.creditarSaldoAtivoPorUsuario(`' OR '1'='1`, 250);
    });
});
