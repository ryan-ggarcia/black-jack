import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
const ECONOMIA_FILE = path.join(DATA_DIR, 'economia.json');

export const SALDO_INICIAL_FICHAS = 1000;
export const RESGATE_VALOR = 400;
export const RESGATE_COOLDOWN_HORAS = 12;
export const RESGATE_COOLDOWN_MS = RESGATE_COOLDOWN_HORAS * 60 * 60 * 1000; // 43200000 ms

export const PACOTES_MOEDA21 = Object.freeze([
    Object.freeze({
        id: 'pack_pequeno',
        nome: 'Pacote Bronze',
        descricao: 'Troque 1 Moeda 21 por 250 fichas.',
        custoMoedas21: 1,
        fichas: 250,
        destaque: false
    }),
    Object.freeze({
        id: 'pack_medio',
        nome: 'Pacote Prata',
        descricao: 'Troque 3 Moedas 21 por 900 fichas (+20% bônus).',
        custoMoedas21: 3,
        fichas: 900,
        destaque: true
    }),
    Object.freeze({
        id: 'pack_grande',
        nome: 'Pacote Ouro',
        descricao: 'Troque 5 Moedas 21 por 1.800 fichas (+44% bônus).',
        custoMoedas21: 5,
        fichas: 1800,
        destaque: false
    })
]);

const usuariosMem = new Map();
const usuariosDisk = new Map();
const userLocks = new Map();
let diskLoaded = false;

const HISTORICO_MAX = 30;
const isTestEnv = () => process.env.NODE_ENV === 'test';
const round2 = (valor) => Math.round(Number(valor) * 100) / 100;

function obterCooldownHoras() {
    const cfg = Number(process.env.RESGATE_COOLDOWN_HORAS);
    return Number.isFinite(cfg) && cfg > 0 ? cfg : RESGATE_COOLDOWN_HORAS;
}

function obterCooldownMs() {
    return Math.round(obterCooldownHoras() * 60 * 60 * 1000);
}

function normalizarUsuId(usuId) {
    const id = Number(usuId);
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error('Identificador de usuário inválido.');
    }
    return id;
}

function normalizarAgoraMs(agoraMs) {
    if (agoraMs === undefined || agoraMs === null) {
        return Date.now();
    }
    const num = Number(agoraMs);
    return Number.isFinite(num) ? num : Date.now();
}

function criarRegistroInicial() {
    return {
        fichas: SALDO_INICIAL_FICHAS,
        moedas21: 0,
        total21s: 0,
        ultimoResgateEm: null,
        rodadasPremiadas21: [],
        historico: []
    };
}

function normalizarHistoricoItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const tipo = ['resgate', 'compra', 'moeda21'].includes(raw.tipo) ? raw.tipo : 'resgate';
    const deltaFichasNum = Number(raw.deltaFichas ?? 0);
    const deltaMoedasNum = Math.trunc(Number(raw.deltaMoedas21 ?? 0));
    return {
        id: String(raw.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
        tipo,
        descricao: String(raw.descricao || ''),
        deltaFichas: Number.isFinite(deltaFichasNum) ? round2(deltaFichasNum) : 0,
        deltaMoedas21: Number.isFinite(deltaMoedasNum) ? deltaMoedasNum : 0,
        criadoEm: raw.criadoEm ? String(raw.criadoEm) : new Date().toISOString()
    };
}

function registrarHistorico(reg, { tipo, descricao, deltaFichas = 0, deltaMoedas21 = 0, criadoEm = Date.now() }) {
    const dtMs = Number.isFinite(Number(criadoEm)) ? Number(criadoEm) : Date.now();
    const item = {
        id: `${dtMs}-${Math.random().toString(36).slice(2, 8)}`,
        tipo,
        descricao: String(descricao || ''),
        deltaFichas: round2(deltaFichas),
        deltaMoedas21: Math.trunc(Number(deltaMoedas21 || 0)),
        criadoEm: new Date(dtMs).toISOString()
    };
    const atual = Array.isArray(reg.historico) ? reg.historico : [];
    reg.historico = [item, ...atual].slice(0, HISTORICO_MAX);
}

function normalizarRegistro(raw) {
    const base = criarRegistroInicial();
    if (!raw || typeof raw !== 'object') return base;

    const fichasNum = Number(raw.fichas);
    const moedasNum = Math.floor(Number(raw.moedas21));
    const moedasVal = Number.isFinite(moedasNum) && moedasNum >= 0 ? moedasNum : 0;
    const total21sNum = raw.total21s !== undefined && raw.total21s !== null
        ? Math.floor(Number(raw.total21s))
        : moedasVal;
    const ultimoNum = raw.ultimoResgateEm !== null && raw.ultimoResgateEm !== undefined
        ? Number(raw.ultimoResgateEm)
        : null;

    return {
        fichas: Number.isFinite(fichasNum) && fichasNum >= 0 ? round2(fichasNum) : SALDO_INICIAL_FICHAS,
        moedas21: moedasVal,
        total21s: Number.isFinite(total21sNum) && total21sNum >= 0 ? total21sNum : moedasVal,
        ultimoResgateEm: ultimoNum !== null && Number.isFinite(ultimoNum) ? ultimoNum : null,
        rodadasPremiadas21: Array.isArray(raw.rodadasPremiadas21)
            ? raw.rodadasPremiadas21.map(String).slice(-200)
            : [],
        historico: Array.isArray(raw.historico)
            ? raw.historico.map(normalizarHistoricoItem).filter(Boolean).slice(0, HISTORICO_MAX)
            : []
    };
}

function garantirStoreCarregado() {
    if (isTestEnv()) {
        return usuariosMem;
    }

    if (!diskLoaded) {
        diskLoaded = true;
        usuariosDisk.clear();
        try {
            if (fs.existsSync(ECONOMIA_FILE)) {
                const raw = fs.readFileSync(ECONOMIA_FILE, 'utf8');
                const parsed = JSON.parse(raw);
                const usuariosObj = parsed?.usuarios || parsed;
                if (usuariosObj && typeof usuariosObj === 'object') {
                    for (const [k, v] of Object.entries(usuariosObj)) {
                        const id = Number(k);
                        if (Number.isInteger(id) && id > 0) {
                            usuariosDisk.set(id, normalizarRegistro(v));
                        }
                    }
                }
            }
        } catch (err) {
            console.warn('[EconomiaService] Falha ao carregar economia do disco, iniciando estado limpo:', err.message);
        }
    }

    return usuariosDisk;
}

function persistirStoreSeNecessario() {
    if (isTestEnv()) return;

    const store = garantirStoreCarregado();
    fs.mkdirSync(DATA_DIR, { recursive: true });

    const usuarios = {};
    for (const [id, reg] of store.entries()) {
        usuarios[String(id)] = reg;
    }

    const tmpPath = `${ECONOMIA_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ usuarios }, null, 2), 'utf8');
    fs.renameSync(tmpPath, ECONOMIA_FILE);
}

function obterOuCriarRegistro(usuId) {
    const id = normalizarUsuId(usuId);
    const store = garantirStoreCarregado();
    if (!store.has(id)) {
        store.set(id, criarRegistroInicial());
    }
    return { id, reg: store.get(id), store };
}

function withUserLock(usuId, fn) {
    const id = normalizarUsuId(usuId);
    const anterior = userLocks.get(id) || Promise.resolve();

    let liberar;
    const atual = new Promise((resolve) => {
        liberar = resolve;
    });

    const proximo = anterior.then(() => atual);
    userLocks.set(id, proximo);

    return anterior.then(async () => {
        try {
            return await fn(id);
        } finally {
            liberar();
            if (userLocks.get(id) === proximo) {
                userLocks.delete(id);
            }
        }
    });
}

export default class EconomiaService {
    static RESGATE_VALOR = RESGATE_VALOR;
    static RESGATE_COOLDOWN_HORAS = RESGATE_COOLDOWN_HORAS;
    static RESGATE_COOLDOWN_MS = RESGATE_COOLDOWN_MS;
    static PACOTES_MOEDA21 = PACOTES_MOEDA21;

    static resetarParaTestes() {
        usuariosMem.clear();
        userLocks.clear();
        diskLoaded = false;
    }

    static obterEconomia(usuId, agoraMs = Date.now()) {
        const { id, reg } = obterOuCriarRegistro(usuId);
        const agora = normalizarAgoraMs(agoraMs);
        const cooldownHoras = obterCooldownHoras();
        const cooldownMs = obterCooldownMs();

        const ultimo = typeof reg.ultimoResgateEm === 'number' && Number.isFinite(reg.ultimoResgateEm)
            ? reg.ultimoResgateEm
            : null;

        let podeResgatar = true;
        let proximoResgateEm = null;
        let restanteMs = 0;

        if (ultimo !== null) {
            const proximoTs = ultimo + cooldownMs;
            const diff = proximoTs - agora;
            if (diff > 0) {
                podeResgatar = false;
                restanteMs = diff;
                proximoResgateEm = new Date(proximoTs).toISOString();
            }
        }

        return {
            usuId: id,
            fichas: round2(reg.fichas),
            moedas21: Math.max(0, Math.floor(Number(reg.moedas21 || 0))),
            total21s: Math.max(0, Math.floor(Number(reg.total21s || 0))),
            podeResgatar,
            valorResgate: RESGATE_VALOR,
            cooldownHoras,
            ultimoResgateEm: ultimo !== null ? new Date(ultimo).toISOString() : null,
            proximoResgateEm,
            restanteMs,
            pacotes: PACOTES_MOEDA21.map((p) => ({ ...p })),
            historico: (Array.isArray(reg.historico) ? reg.historico : []).slice(0, HISTORICO_MAX).map((h) => ({ ...h }))
        };
    }

    static obterFichas(usuId) {
        const { reg } = obterOuCriarRegistro(usuId);
        return round2(reg.fichas);
    }

    static obterMoedas21(usuId) {
        const { reg } = obterOuCriarRegistro(usuId);
        return Math.max(0, Math.floor(Number(reg.moedas21 || 0)));
    }

    static definirFichas(usuId, novoSaldo) {
        const valor = Number(novoSaldo);
        if (!Number.isFinite(valor)) {
            throw new Error('Saldo inválido para atualização de economia.');
        }

        const { reg } = obterOuCriarRegistro(usuId);
        reg.fichas = Math.max(0, round2(valor));
        persistirStoreSeNecessario();
        return reg.fichas;
    }

    static adicionarMoedas21(usuId, quantidade = 1) {
        const qtd = Math.floor(Number(quantidade));
        const { reg } = obterOuCriarRegistro(usuId);
        if (!Number.isFinite(qtd) || qtd <= 0) {
            return reg.moedas21;
        }

        reg.moedas21 = Math.max(0, Math.floor(Number(reg.moedas21 || 0))) + qtd;
        persistirStoreSeNecessario();
        return reg.moedas21;
    }

    static concederMoeda21PorRodada(usuId, rodId) {
        const { reg } = obterOuCriarRegistro(usuId);
        if (rodId !== null && rodId !== undefined && rodId !== '') {
            const chave = String(rodId);
            if (reg.rodadasPremiadas21.includes(chave)) {
                return {
                    concedida: false,
                    moedas21: reg.moedas21
                };
            }
            reg.rodadasPremiadas21.push(chave);
            if (reg.rodadasPremiadas21.length > 200) {
                reg.rodadasPremiadas21 = reg.rodadasPremiadas21.slice(-200);
            }
        }

        reg.moedas21 = Math.max(0, Math.floor(Number(reg.moedas21 || 0))) + 1;
        reg.total21s = Math.max(0, Math.floor(Number(reg.total21s || 0))) + 1;
        const descricao21 = rodId !== null && rodId !== undefined && rodId !== ''
            ? `21 pontos na rodada #${rodId}`
            : '21 pontos completado na mesa';
        registrarHistorico(reg, {
            tipo: 'moeda21',
            descricao: descricao21,
            deltaFichas: 0,
            deltaMoedas21: 1,
            criadoEm: Date.now()
        });
        persistirStoreSeNecessario();
        return {
            concedida: true,
            moedas21: reg.moedas21,
            total21s: reg.total21s
        };
    }

    static async resgatarFichas(usuId, agoraMs = Date.now(), { posProcessar = null } = {}) {
        const agora = normalizarAgoraMs(agoraMs);

        return withUserLock(usuId, async (id) => {
            const { reg } = obterOuCriarRegistro(id);
            const atual = this.obterEconomia(id, agora);

            if (!atual.podeResgatar) {
                return {
                    sucesso: false,
                    statusCode: 429,
                    mensagem: 'Resgate em espera. Aguarde o término do intervalo de 12 horas.',
                    proximoResgateEm: atual.proximoResgateEm,
                    restanteMs: atual.restanteMs,
                    economia: atual
                };
            }

            const prevFichas = reg.fichas;
            const prevUltimo = reg.ultimoResgateEm;
            const prevHistorico = [...(reg.historico || [])];

            reg.fichas = round2(reg.fichas + RESGATE_VALOR);
            reg.ultimoResgateEm = agora;
            registrarHistorico(reg, {
                tipo: 'resgate',
                descricao: `Resgate gratuito de +${RESGATE_VALOR} fichas`,
                deltaFichas: RESGATE_VALOR,
                deltaMoedas21: 0,
                criadoEm: agora
            });

            try {
                persistirStoreSeNecessario();
                const economiaAtual = this.obterEconomia(id, agora);

                if (typeof posProcessar === 'function') {
                    await posProcessar(RESGATE_VALOR, economiaAtual);
                }

                return {
                    sucesso: true,
                    statusCode: 200,
                    mensagem: `Resgate de +${RESGATE_VALOR} fichas realizado com sucesso!`,
                    valorResgatado: RESGATE_VALOR,
                    proximoResgateEm: economiaAtual.proximoResgateEm,
                    restanteMs: economiaAtual.restanteMs,
                    economia: economiaAtual
                };
            } catch (err) {
                reg.fichas = prevFichas;
                reg.ultimoResgateEm = prevUltimo;
                reg.historico = prevHistorico;
                persistirStoreSeNecessario();
                throw err;
            }
        });
    }

    static async comprarPacote(usuId, pacoteId, agoraMs = Date.now(), { posProcessar = null } = {}) {
        const agora = normalizarAgoraMs(agoraMs);

        return withUserLock(usuId, async (id) => {
            const pacote = PACOTES_MOEDA21.find((p) => p.id === pacoteId);
            if (!pacote) {
                return {
                    sucesso: false,
                    statusCode: 400,
                    mensagem: 'Pacote inválido ou não encontrado.'
                };
            }

            const { reg } = obterOuCriarRegistro(id);
            const economiaAntes = this.obterEconomia(id, agora);

            if (reg.moedas21 < pacote.custoMoedas21) {
                return {
                    sucesso: false,
                    statusCode: 400,
                    mensagem: 'Moedas 21 insuficientes para adquirir este pacote.',
                    economia: economiaAntes
                };
            }

            const prevMoedas = reg.moedas21;
            const prevFichas = reg.fichas;
            const prevHistorico = [...(reg.historico || [])];

            reg.moedas21 -= pacote.custoMoedas21;
            reg.fichas = round2(reg.fichas + pacote.fichas);
            registrarHistorico(reg, {
                tipo: 'compra',
                descricao: `${pacote.nome} (${pacote.custoMoedas21} ${pacote.custoMoedas21 === 1 ? 'Moeda 21' : 'Moedas 21'})`,
                deltaFichas: pacote.fichas,
                deltaMoedas21: -pacote.custoMoedas21,
                criadoEm: agora
            });

            try {
                persistirStoreSeNecessario();
                const economiaAtual = this.obterEconomia(id, agora);

                if (typeof posProcessar === 'function') {
                    await posProcessar(pacote.fichas, economiaAtual);
                }

                return {
                    sucesso: true,
                    statusCode: 200,
                    mensagem: `${pacote.nome} adquirido! +${pacote.fichas} fichas creditadas.`,
                    compra: {
                        pacoteId: pacote.id,
                        nome: pacote.nome,
                        custoMoedas21: pacote.custoMoedas21,
                        fichasCreditadas: pacote.fichas
                    },
                    economia: economiaAtual
                };
            } catch (err) {
                reg.moedas21 = prevMoedas;
                reg.fichas = prevFichas;
                reg.historico = prevHistorico;
                persistirStoreSeNecessario();
                throw err;
            }
        });
    }
}
