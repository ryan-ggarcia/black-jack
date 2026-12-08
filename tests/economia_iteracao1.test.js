import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';

import { app, io as serverIo } from '../server.js';
import EconomiaService from '../services/economiaService.js';
import SalaMetaService from '../services/salaMetaService.js';
import BlackjackManager from '../sockets/blackjackManager.js';
import ParticipanteRepository from '../repositories/ParticipanteRepository.js';
import { MockConnectionPool } from './mockPool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_ECONOMIA_PATH = path.resolve(__dirname, '../data/economia.json');

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';
const DOZE_HORAS_MS = 12 * 60 * 60 * 1000;
const round2 = (v) => Math.round(Number(v) * 100) / 100;

function signToken(usuario, expiresIn = '1h') {
    return jwt.sign(
        { id: usuario.id, nome: usuario.nome, email: usuario.email || `u${usuario.id}@fipp21.com` },
        JWT_SECRET,
        { expiresIn }
    );
}

function createInMemoryEconomiaDb({ salas = [], participantes = [] } = {}) {
    const state = {
        salas: salas.map((s) => ({ ...s })),
        participantes: participantes.map((p) => ({
            par_dtentrada: new Date(),
            par_dtsaida: null,
            ...p,
            par_saldo: round2(p.par_saldo ?? 1000)
        })),
        nextParId: participantes.reduce((m, p) => Math.max(m, Number(p.par_id || 0)), 0) + 1
    };

    const handler = (sql, vals = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();

        if (norm.includes('FROM ( SELECT s.sal_id') && norm.includes('TIMESTAMPDIFF')) {
            return [];
        }

        if (norm.includes('FROM tb_sala s') && norm.includes('WHERE s.sal_id = ?')) {
            const salId = Number(vals[0]);
            return state.salas.filter((s) => Number(s.sal_id) === salId);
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

        return [];
    };

    return { state, handler };
}

function createMockIoCapture() {
    const emitted = [];
    return {
        emitted,
        to: (room) => ({
            emit: (event, data) => emitted.push({ room, event, data })
        }),
        emit: (event, data) => emitted.push({ room: null, event, data }),
        in: () => ({
            async fetchSockets() {
                return [];
            },
            socketsLeave() {}
        })
    };
}

async function requestJson(port, method, reqPath, { token = null, headers = {}, body = undefined } = {}) {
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
                path: reqPath,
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

describe('[ITER-1] Economia REST, Resgate 12h, Pacotes Moedas 21 & Integridade', () => {
    let httpServer;
    let port;
    const originalFetch = global.fetch;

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
        app.set('io', createMockIoCapture());
        global.fetch = async () => {
            throw new Error('Real network disabled in NODE_ENV=test');
        };
    });

    afterEach((t) => {
        BlackjackManager.resetarEstadoSala(55);
        MockConnectionPool.customHandler = null;
        EconomiaService.resetarParaTestes();
        SalaMetaService.resetarParaTestes();
        app.set('io', serverIo);
        t.mock.restoreAll();
        global.fetch = originalFetch;
    });

    it('ECON-01: Todas as rotas de /api/economia exigem JWT válido (HTTP 401 sem token, forjado ou expirado)', async () => {
        const forged = jwt.sign({ id: 1, nome: 'Fake' }, 'segredo_incorreto');
        const expired = jwt.sign(
            { id: 1, nome: 'Expired', exp: Math.floor(Date.now() / 1000) - 30 },
            JWT_SECRET
        );

        const endpoints = [
            ['GET', '/api/economia', undefined],
            ['POST', '/api/economia/resgatar', undefined],
            ['POST', '/api/economia/comprar', { pacoteId: 'pack_pequeno' }]
        ];

        for (const [method, endpoint, body] of endpoints) {
            const semToken = await requestJson(port, method, endpoint, { body });
            assert.strictEqual(semToken.status, 401);
            assert.strictEqual(semToken.body.sucesso, false);

            const tokenForjado = await requestJson(port, method, endpoint, { token: forged, body });
            assert.strictEqual(tokenForjado.status, 401);
            assert.strictEqual(tokenForjado.body.sucesso, false);

            const tokenExpirado = await requestJson(port, method, endpoint, { token: expired, body });
            assert.strictEqual(tokenExpirado.status, 401);
            assert.strictEqual(tokenExpirado.body.sucesso, false);
        }
    });

    it('ECON-02: GET /api/economia retorna contrato inicial completo sem gravar arquivos em disco', async () => {
        const existedBefore = fs.existsSync(DATA_ECONOMIA_PATH);
        const token = signToken({ id: 77, nome: 'Alice' });

        // Testa também x-access-token conforme contrato
        const res = await requestJson(port, 'GET', '/api/economia', {
            headers: { 'x-access-token': token }
        });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.sucesso, true);

        const eco = res.body.economia;
        assert.strictEqual(eco.usuId, 77);
        assert.strictEqual(eco.fichas, 1000);
        assert.strictEqual(eco.moedas21, 0);
        assert.strictEqual(eco.podeResgatar, true);
        assert.strictEqual(eco.valorResgate, 400);
        assert.strictEqual(eco.cooldownHoras, 12);
        assert.strictEqual(eco.ultimoResgateEm, null);
        assert.strictEqual(eco.proximoResgateEm, null);
        assert.strictEqual(eco.restanteMs, 0);

        assert.strictEqual(Array.isArray(eco.pacotes), true);
        assert.deepStrictEqual(
            eco.pacotes.map((p) => ({
                id: p.id,
                custoMoedas21: p.custoMoedas21,
                fichas: p.fichas,
                destaque: p.destaque
            })),
            [
                { id: 'pack_pequeno', custoMoedas21: 1, fichas: 250, destaque: false },
                { id: 'pack_medio', custoMoedas21: 3, fichas: 900, destaque: true },
                { id: 'pack_grande', custoMoedas21: 5, fichas: 1800, destaque: false }
            ]
        );

        if (!existedBefore) {
            assert.strictEqual(fs.existsSync(DATA_ECONOMIA_PATH), false, 'NODE_ENV=test não pode gravar economia.json');
        }
    });

    it('ECON-03: POST /api/economia/resgatar credita +400, bloqueia com 429 durante 12h e libera novamente após 12h', async (t) => {
        const baseNow = Date.UTC(2026, 11, 8, 12, 0, 0);
        t.mock.timers.enable({ apis: ['Date'], now: baseNow });

        const db = createInMemoryEconomiaDb();
        MockConnectionPool.customHandler = db.handler;
        const token = signToken({ id: 15, nome: 'Bruno' }, '48h');

        // 1º resgate liberado
        const r1 = await requestJson(port, 'POST', '/api/economia/resgatar', { token });
        assert.strictEqual(r1.status, 200);
        assert.strictEqual(r1.body.sucesso, true);
        assert.strictEqual(r1.body.valorResgatado, 400);
        assert.strictEqual(r1.body.restanteMs, DOZE_HORAS_MS);
        assert.strictEqual(r1.body.proximoResgateEm, new Date(baseNow + DOZE_HORAS_MS).toISOString());
        assert.strictEqual(r1.body.economia.fichas, 1400);
        assert.strictEqual(r1.body.economia.podeResgatar, false);

        // 2º resgate imediato -> HTTP 429 sem duplicar fichas
        const r2 = await requestJson(port, 'POST', '/api/economia/resgatar', { token });
        assert.strictEqual(r2.status, 429);
        assert.strictEqual(r2.body.sucesso, false);
        assert.ok(r2.body.restanteMs > 0);
        assert.strictEqual(r2.body.proximoResgateEm, new Date(baseNow + DOZE_HORAS_MS).toISOString());
        assert.strictEqual(r2.body.economia.fichas, 1400);
        assert.strictEqual(r2.body.economia.podeResgatar, false);

        // Avança 11h59m59.999s (ainda em cooldown por 1ms)
        t.mock.timers.tick(DOZE_HORAS_MS - 1);
        const rQuase = await requestJson(port, 'POST', '/api/economia/resgatar', { token });
        assert.strictEqual(rQuase.status, 429);
        assert.strictEqual(rQuase.body.restanteMs, 1);
        assert.strictEqual(rQuase.body.economia.fichas, 1400);

        // Avança o 1ms restante (completou exatamente 12h) -> volta a liberar
        t.mock.timers.tick(1);
        const getDepois = await requestJson(port, 'GET', '/api/economia', { token });
        assert.strictEqual(getDepois.status, 200);
        assert.strictEqual(getDepois.body.economia.podeResgatar, true);
        assert.strictEqual(getDepois.body.economia.restanteMs, 0);
        assert.strictEqual(getDepois.body.economia.proximoResgateEm, null);

        const r3 = await requestJson(port, 'POST', '/api/economia/resgatar', { token });
        assert.strictEqual(r3.status, 200);
        assert.strictEqual(r3.body.sucesso, true);
        assert.strictEqual(r3.body.valorResgatado, 400);
        assert.strictEqual(r3.body.economia.fichas, 1800);
        assert.strictEqual(r3.body.economia.podeResgatar, false);

        // Validação adicional direta no service com timestamp simulado após mais 12h
        const r4 = await EconomiaService.resgatarFichas(15, baseNow + DOZE_HORAS_MS * 2);
        assert.strictEqual(r4.sucesso, true);
        assert.strictEqual(r4.economia.fichas, 2200);
    });

    it('ECON-04: POST /api/economia/comprar valida pacoteId, bloqueia moedas insuficientes e executa troca válida', async () => {
        const db = createInMemoryEconomiaDb();
        MockConnectionPool.customHandler = db.handler;
        const token = signToken({ id: 22, nome: 'Carla' });

        // Pacote inexistente ou ausente -> HTTP 400
        for (const body of [{ pacoteId: 'pack_inexistente' }, { pacoteId: '' }, {}]) {
            const resInvalid = await requestJson(port, 'POST', '/api/economia/comprar', { token, body });
            assert.strictEqual(resInvalid.status, 400);
            assert.strictEqual(resInvalid.body.sucesso, false);
            assert.strictEqual(resInvalid.body.mensagem, 'Pacote inválido ou não encontrado.');
        }

        // Usuário com 2 moedas tentando pacote de 3 moedas -> HTTP 400 sem alterar saldos
        EconomiaService.adicionarMoedas21(22, 2);
        const resInsuf = await requestJson(port, 'POST', '/api/economia/comprar', {
            token,
            body: { pacoteId: 'pack_medio' }
        });
        assert.strictEqual(resInsuf.status, 400);
        assert.strictEqual(resInsuf.body.sucesso, false);
        assert.strictEqual(resInsuf.body.mensagem, 'Moedas 21 insuficientes para adquirir este pacote.');
        assert.strictEqual(resInsuf.body.economia.moedas21, 2);
        assert.strictEqual(resInsuf.body.economia.fichas, 1000);

        // Adiciona mais 7 moedas (total 9) e compra pack_pequeno (1->250), pack_medio (3->900) e pack_grande (5->1800)
        EconomiaService.adicionarMoedas21(22, 7);

        const c1 = await requestJson(port, 'POST', '/api/economia/comprar', {
            token,
            body: { pacoteId: 'pack_pequeno' }
        });
        assert.strictEqual(c1.status, 200);
        assert.strictEqual(c1.body.sucesso, true);
        assert.deepStrictEqual(c1.body.compra, {
            pacoteId: 'pack_pequeno',
            nome: 'Pacote Bronze',
            custoMoedas21: 1,
            fichasCreditadas: 250
        });
        assert.strictEqual(c1.body.economia.moedas21, 8);
        assert.strictEqual(c1.body.economia.fichas, 1250);

        const c2 = await requestJson(port, 'POST', '/api/economia/comprar', {
            token,
            body: { pacoteId: 'pack_medio' }
        });
        assert.strictEqual(c2.status, 200);
        assert.strictEqual(c2.body.compra.fichasCreditadas, 900);
        assert.strictEqual(c2.body.economia.moedas21, 5);
        assert.strictEqual(c2.body.economia.fichas, 2150);

        const c3 = await requestJson(port, 'POST', '/api/economia/comprar', {
            token,
            body: { pacoteId: 'pack_grande' }
        });
        assert.strictEqual(c3.status, 200);
        assert.strictEqual(c3.body.compra.fichasCreditadas, 1800);
        assert.strictEqual(c3.body.economia.moedas21, 0);
        assert.strictEqual(c3.body.economia.fichas, 3950);
    });

    it('ECON-05: Compra/resgate sincroniza mesa ativa (tb_participante + sincronizar_mesa) e aplica saldo ao entrar em nova sala', async () => {
        const db = createInMemoryEconomiaDb({
            salas: [
                { sal_id: 55, sal_nome: 'Mesa Ativa', usu_id: 33, criador_nome: 'Diego' },
                { sal_id: 56, sal_nome: 'Mesa Nova', usu_id: 1, criador_nome: 'Host' }
            ],
            participantes: [
                { par_id: 901, sal_id: 55, usu_id: 33, par_ordem: 1, par_saldo: 1000, par_dtsaida: null }
            ]
        });
        MockConnectionPool.customHandler = db.handler;

        const ioMock = createMockIoCapture();
        app.set('io', ioMock);

        const estado55 = BlackjackManager.obterEstadoSala(55);
        estado55.fase = 'APOSTAS';
        estado55.jogadores = [{ id: 901, usuId: 33, usuNome: 'Diego', saldo: 1000 }];

        EconomiaService.adicionarMoedas21(33, 1);
        const tokenDiego = signToken({ id: 33, nome: 'Diego' });

        // Compra em mesa ativa: credita tb_participante e emite sincronizar_mesa
        const resCompra = await requestJson(port, 'POST', '/api/economia/comprar', {
            token: tokenDiego,
            body: { pacoteId: 'pack_pequeno' }
        });
        assert.strictEqual(resCompra.status, 200);
        assert.strictEqual(resCompra.body.economia.fichas, 1250);
        assert.strictEqual(db.state.participantes[0].par_saldo, 1250);
        assert.strictEqual(estado55.jogadores[0].saldo, 1250);

        const syncEvent = ioMock.emitted.find((e) => e.event === 'sincronizar_mesa' && e.room === 'sala_55');
        assert.ok(syncEvent, 'Deve emitir sincronizar_mesa para atualizar saldo em tempo real');
        assert.strictEqual(syncEvent.data.jogadores[0].saldo, 1250);

        // Resgate para outro usuário sem mesa ativa -> próxima entrada em sala usa saldo atualizado (1000 + 400)
        const tokenElena = signToken({ id: 44, nome: 'Elena' });
        const resResgate = await requestJson(port, 'POST', '/api/economia/resgatar', { token: tokenElena });
        assert.strictEqual(resResgate.status, 200);
        assert.strictEqual(resResgate.body.economia.fichas, 1400);

        const resEntrar = await requestJson(port, 'POST', '/api/salas/56/entrar', { token: tokenElena });
        assert.strictEqual(resEntrar.status, 200);
        assert.strictEqual(resEntrar.body.participante.saldo, 1400);

        // ParticipanteRepository.entrar direto também preserva saldoInicial customizado e fallback 1000
        const partRepo = new ParticipanteRepository();
        const partCustom = await partRepo.entrar(55, 45, EconomiaService.obterFichas(45));
        assert.strictEqual(partCustom.saldo, 1000);
    });

    it('ECON-06: Lock por usuário evita double-spend concorrente e erro no banco executa rollback atômico', async () => {
        const db = createInMemoryEconomiaDb();
        MockConnectionPool.customHandler = db.handler;

        EconomiaService.adicionarMoedas21(60, 1);
        const token = signToken({ id: 60, nome: 'Fabio' });

        // Concorrência em /resgatar -> apenas 1 sucesso (200) e demais 429
        const resgates = await Promise.all([
            requestJson(port, 'POST', '/api/economia/resgatar', { token }),
            requestJson(port, 'POST', '/api/economia/resgatar', { token }),
            requestJson(port, 'POST', '/api/economia/resgatar', { token })
        ]);
        const sucessosResgate = resgates.filter((r) => r.status === 200);
        const bloqueiosResgate = resgates.filter((r) => r.status === 429);
        assert.strictEqual(sucessosResgate.length, 1);
        assert.strictEqual(bloqueiosResgate.length, 2);
        assert.strictEqual(EconomiaService.obterFichas(60), 1400);

        // Concorrência em /comprar com apenas 1 moeda -> apenas 1 sucesso (200) e demais 400
        const compras = await Promise.all([
            requestJson(port, 'POST', '/api/economia/comprar', { token, body: { pacoteId: 'pack_pequeno' } }),
            requestJson(port, 'POST', '/api/economia/comprar', { token, body: { pacoteId: 'pack_pequeno' } }),
            requestJson(port, 'POST', '/api/economia/comprar', { token, body: { pacoteId: 'pack_pequeno' } })
        ]);
        const sucessosCompra = compras.filter((r) => r.status === 200);
        const rejeicoesCompra = compras.filter((r) => r.status === 400);
        assert.strictEqual(sucessosCompra.length, 1);
        assert.strictEqual(rejeicoesCompra.length, 2);
        assert.strictEqual(EconomiaService.obterMoedas21(60), 0);
        assert.strictEqual(EconomiaService.obterFichas(60), 1650);

        // Rollback atômico quando posProcessar falha
        EconomiaService.adicionarMoedas21(61, 1);
        await assert.rejects(
            () =>
                EconomiaService.comprarPacote(61, 'pack_pequeno', Date.now(), {
                    posProcessar: async () => {
                        throw new Error('DB_FAILURE');
                    }
                }),
            /DB_FAILURE/
        );
        assert.strictEqual(EconomiaService.obterMoedas21(61), 1, 'Moedas 21 devem ser revertidas em erro');
        assert.strictEqual(EconomiaService.obterFichas(61), 1000, 'Fichas devem ser revertidas em erro');

        await assert.rejects(
            () =>
                EconomiaService.resgatarFichas(61, Date.now(), {
                    posProcessar: async () => {
                        throw new Error('DB_FAILURE');
                    }
                }),
            /DB_FAILURE/
        );
        assert.strictEqual(EconomiaService.obterFichas(61), 1000);
        assert.strictEqual(EconomiaService.obterEconomia(61).podeResgatar, true);
    });

    it('ECON-07: GET /api/economia mantém total21s cumulativo após compras e expõe historico para moeda21, compra e resgate', async () => {
        const db = createInMemoryEconomiaDb();
        MockConnectionPool.customHandler = db.handler;

        const usuId = 88;
        const token = signToken({ id: usuId, nome: 'Helena' });

        // 1. Ganho de Moeda 21 na rodada 501
        const resMoeda = EconomiaService.concederMoeda21PorRodada(usuId, 501);
        assert.strictEqual(resMoeda.concedida, true);
        assert.strictEqual(resMoeda.moedas21, 1);
        assert.strictEqual(resMoeda.total21s, 1);

        // 2. Compra de pacote zerando moedas21 -> total21s deve permanecer 1 (cumulativo)
        const resCompra = await requestJson(port, 'POST', '/api/economia/comprar', {
            token,
            body: { pacoteId: 'pack_pequeno' }
        });
        assert.strictEqual(resCompra.status, 200);
        assert.strictEqual(resCompra.body.economia.moedas21, 0);
        assert.strictEqual(resCompra.body.economia.total21s, 1);

        // 3. Resgate gratuito de +400 fichas
        const resResgate = await requestJson(port, 'POST', '/api/economia/resgatar', { token });
        assert.strictEqual(resResgate.status, 200);
        assert.strictEqual(resResgate.body.economia.fichas, 1650);

        // 4. Consulta GET /api/economia e valida total21s cumulativo + historico ordenado (mais recente primeiro)
        const resGet = await requestJson(port, 'GET', '/api/economia', { token });
        assert.strictEqual(resGet.status, 200);

        const eco = resGet.body.economia;
        assert.strictEqual(eco.moedas21, 0);
        assert.ok(eco.total21s >= 1 && eco.total21s === 1, 'total21s deve permanecer cumulativo mesmo após gastar Moedas 21');
        assert.strictEqual(Array.isArray(eco.historico), true);
        assert.strictEqual(eco.historico.length, 3);

        const [itemResgate, itemCompra, itemMoeda21] = eco.historico;
        assert.strictEqual(itemResgate.tipo, 'resgate');
        assert.strictEqual(itemResgate.deltaFichas, 400);
        assert.strictEqual(itemResgate.deltaMoedas21, 0);
        assert.ok(itemResgate.id && itemResgate.criadoEm && itemResgate.descricao);

        assert.strictEqual(itemCompra.tipo, 'compra');
        assert.strictEqual(itemCompra.deltaFichas, 250);
        assert.strictEqual(itemCompra.deltaMoedas21, -1);
        assert.ok(itemCompra.id && itemCompra.criadoEm && itemCompra.descricao);

        assert.strictEqual(itemMoeda21.tipo, 'moeda21');
        assert.strictEqual(itemMoeda21.deltaFichas, 0);
        assert.strictEqual(itemMoeda21.deltaMoedas21, 1);
        assert.ok(itemMoeda21.descricao.includes('501'));

        // 5. Rollback em erro de banco não deve deixar entradas fantasmas no histórico
        await assert.rejects(
            () =>
                EconomiaService.resgatarFichas(89, Date.now(), {
                    posProcessar: async () => {
                        throw new Error('DB_ROLLBACK');
                    }
                }),
            /DB_ROLLBACK/
        );
        assert.strictEqual(EconomiaService.obterEconomia(89).historico.length, 0);
    });
});
