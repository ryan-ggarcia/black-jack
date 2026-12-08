import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
const SALAS_META_FILE = path.join(DATA_DIR, 'salas-meta.json');

export const MAX_RODADAS_MIN = 1;
export const MAX_RODADAS_MAX = 50;
export const MAX_JOGADORES_MIN = 1;
export const MAX_JOGADORES_MAX = 12;
export const MAX_JOGADORES_PADRAO = 12;
const MSG_MAX_RODADAS_INVALIDO = 'O limite de rodadas deve ser um número inteiro entre 1 e 50, ou vazio para ilimitado.';
const MSG_MAX_JOGADORES_INVALIDO = 'O limite de jogadores deve ser um número inteiro entre 1 e 12.';

const salasMem = new Map();
const salasDisk = new Map();
let diskLoaded = false;

const isTestEnv = () => process.env.NODE_ENV === 'test';

function normalizarSalId(salId) {
    const id = Number(salId);
    if (!Number.isInteger(id) || id <= 0) {
        return null;
    }
    return id;
}

function normalizarMetaRegistro(raw) {
    if (!raw || typeof raw !== 'object') {
        return { maxRodadas: null, rodadasRealizadas: 0, maxJogadores: MAX_JOGADORES_PADRAO };
    }

    let maxRodadas = null;
    if (raw.maxRodadas !== null && raw.maxRodadas !== undefined) {
        const num = Number(raw.maxRodadas);
        if (Number.isInteger(num) && num >= MAX_RODADAS_MIN && num <= MAX_RODADAS_MAX) {
            maxRodadas = num;
        }
    }

    let maxJogadores = MAX_JOGADORES_PADRAO;
    if (raw.maxJogadores !== null && raw.maxJogadores !== undefined) {
        const numJog = Number(raw.maxJogadores);
        if (Number.isInteger(numJog) && numJog >= MAX_JOGADORES_MIN && numJog <= MAX_JOGADORES_MAX) {
            maxJogadores = numJog;
        }
    }

    const realizadas = Math.floor(Number(raw.rodadasRealizadas || 0));
    return {
        maxRodadas,
        rodadasRealizadas: Number.isFinite(realizadas) && realizadas >= 0 ? realizadas : 0,
        maxJogadores
    };
}

function garantirStoreCarregado() {
    if (isTestEnv()) {
        return salasMem;
    }

    if (!diskLoaded) {
        diskLoaded = true;
        salasDisk.clear();
        try {
            if (fs.existsSync(SALAS_META_FILE)) {
                const raw = fs.readFileSync(SALAS_META_FILE, 'utf8');
                const parsed = JSON.parse(raw);
                const salasObj = parsed?.salas || parsed;
                if (salasObj && typeof salasObj === 'object') {
                    for (const [k, v] of Object.entries(salasObj)) {
                        const id = normalizarSalId(k);
                        if (id) {
                            salasDisk.set(id, normalizarMetaRegistro(v));
                        }
                    }
                }
            }
        } catch (err) {
            console.warn('[SalaMetaService] Falha ao carregar metadados das salas, iniciando estado limpo:', err.message);
        }
    }

    return salasDisk;
}

function persistirStoreSeNecessario() {
    if (isTestEnv()) return;

    const store = garantirStoreCarregado();
    fs.mkdirSync(DATA_DIR, { recursive: true });

    const salas = {};
    for (const [id, meta] of store.entries()) {
        salas[String(id)] = meta;
    }

    const tmpPath = `${SALAS_META_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ salas }, null, 2), 'utf8');
    fs.renameSync(tmpPath, SALAS_META_FILE);
}

function montarResposta(reg) {
    const maxRodadas = reg ? reg.maxRodadas : null;
    const rodadasRealizadas = reg ? reg.rodadasRealizadas : 0;
    const maxJogadores = reg && reg.maxJogadores ? reg.maxJogadores : MAX_JOGADORES_PADRAO;
    const limiteRodadasAtingido = Boolean(maxRodadas !== null && rodadasRealizadas >= maxRodadas);
    return {
        maxRodadas,
        rodadasRealizadas,
        maxJogadores,
        limiteRodadasAtingido
    };
}

function criarErroValidacao(mensagem) {
    const err = new Error(mensagem);
    err.statusCode = 400;
    return err;
}

export default class SalaMetaService {
    static resetarParaTestes() {
        salasMem.clear();
        diskLoaded = false;
    }

    static validarMaxRodadas(valor) {
        if (valor === undefined || valor === null) {
            return null;
        }

        if (typeof valor === 'string') {
            const trimmed = valor.trim();
            if (trimmed === '') {
                return null;
            }
            const num = Number(trimmed);
            if (!Number.isInteger(num) || num < MAX_RODADAS_MIN || num > MAX_RODADAS_MAX) {
                throw criarErroValidacao(MSG_MAX_RODADAS_INVALIDO);
            }
            return num;
        }

        if (typeof valor === 'number') {
            if (!Number.isInteger(valor) || valor < MAX_RODADAS_MIN || valor > MAX_RODADAS_MAX) {
                throw criarErroValidacao(MSG_MAX_RODADAS_INVALIDO);
            }
            return valor;
        }

        throw criarErroValidacao(MSG_MAX_RODADAS_INVALIDO);
    }

    static validarMaxJogadores(valor) {
        if (valor === undefined || valor === null) {
            return MAX_JOGADORES_PADRAO;
        }

        if (typeof valor === 'string') {
            const trimmed = valor.trim();
            if (trimmed === '') {
                return MAX_JOGADORES_PADRAO;
            }
            const num = Number(trimmed);
            if (!Number.isInteger(num) || num < MAX_JOGADORES_MIN || num > MAX_JOGADORES_MAX) {
                throw criarErroValidacao(MSG_MAX_JOGADORES_INVALIDO);
            }
            return num;
        }

        if (typeof valor === 'number') {
            if (!Number.isInteger(valor) || valor < MAX_JOGADORES_MIN || valor > MAX_JOGADORES_MAX) {
                throw criarErroValidacao(MSG_MAX_JOGADORES_INVALIDO);
            }
            return valor;
        }

        throw criarErroValidacao(MSG_MAX_JOGADORES_INVALIDO);
    }

    static definirConfigSala(salId, configOuMaxRodadas = null, maxJogadoresArg = undefined) {
        const id = normalizarSalId(salId);
        if (!id) {
            throw criarErroValidacao('Identificador de sala inválido.');
        }

        const isObj =
            configOuMaxRodadas &&
            typeof configOuMaxRodadas === 'object' &&
            !Array.isArray(configOuMaxRodadas);

        const rawMaxRodadas = isObj ? configOuMaxRodadas.maxRodadas : configOuMaxRodadas;
        const rawMaxJogadores = isObj ? configOuMaxRodadas.maxJogadores : maxJogadoresArg;

        const limiteRodadas = this.validarMaxRodadas(rawMaxRodadas);
        const limiteJogadores = this.validarMaxJogadores(rawMaxJogadores);
        const store = garantirStoreCarregado();
        const reg = {
            maxRodadas: limiteRodadas,
            rodadasRealizadas: 0,
            maxJogadores: limiteJogadores
        };
        store.set(id, reg);
        persistirStoreSeNecessario();
        return montarResposta(reg);
    }

    static obterMetaSala(salId) {
        const id = normalizarSalId(salId);
        if (!id) {
            return montarResposta(null);
        }
        const store = garantirStoreCarregado();
        return montarResposta(store.get(id));
    }

    static incrementarRodada(salId) {
        const id = normalizarSalId(salId);
        if (!id) {
            return montarResposta(null);
        }
        const store = garantirStoreCarregado();
        const atual = store.get(id) || {
            maxRodadas: null,
            rodadasRealizadas: 0,
            maxJogadores: MAX_JOGADORES_PADRAO
        };
        atual.rodadasRealizadas = Number(atual.rodadasRealizadas || 0) + 1;
        store.set(id, atual);
        persistirStoreSeNecessario();
        return montarResposta(atual);
    }

    static removerSala(salId) {
        const id = normalizarSalId(salId);
        if (!id) return false;
        const store = garantirStoreCarregado();
        const removeu = store.delete(id);
        if (removeu) {
            persistirStoreSeNecessario();
        }
        return removeu;
    }
}
