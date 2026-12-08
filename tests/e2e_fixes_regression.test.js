import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';

import BlackjackManager from '../sockets/blackjackManager.js';
import DeckService from '../services/deckService.js';
import EconomiaService from '../services/economiaService.js';
import SalaController from '../controllers/salaController.js';
import docsRoute from '../routes/docsRoute.js';
import { MockConnectionPool } from './mockPool.js';

function createMockIo(salId = 900, connectedCount = 1) {
    const emitted = [];
    const rooms = new Map();
    if (connectedCount > 0) {
        const set = new Set();
        for (let i = 0; i < connectedCount; i++) set.add(`sock_${i}`);
        rooms.set(`sala_${salId}`, set);
    }

    return {
        emitted,
        sockets: { adapter: { rooms } },
        to(room) {
            return {
                emit(event, data) {
                    emitted.push({ room, event, data });
                }
            };
        },
        in() {
            return {
                async fetchSockets() {
                    return [];
                }
            };
        }
    };
}

describe('Regressão das Correções E2E (P1, P2, P4, P5, P9)', () => {
    const SAL_ID = 901;

    beforeEach(() => {
        MockConnectionPool.customHandler = null;
        MockConnectionPool.allLogs = [];
        BlackjackManager.resetarEstadoSala(SAL_ID);
    });

    afterEach(() => {
        MockConnectionPool.customHandler = null;
        BlackjackManager.resetarEstadoSala(SAL_ID);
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
        assert.ok(postSalaProps.maxRodadas, 'POST /api/salas deve documentar maxRodadas');
        assert.ok(spec.paths['/api/salas/{id}/entrar'].post.responses[409], 'POST /api/salas/{id}/entrar deve documentar 409');
    });
});
