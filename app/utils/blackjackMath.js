/**
 * Utilitários puros de pontuação e apostas de Blackjack (ES Module sem JSX/DOM).
 */

/**
 * Arredonda um valor numérico para exatamente 2 casas decimais.
 * @param {number|string} valor
 * @returns {number}
 */
export function round2(valor) {
    const num = Number(valor);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Formata um valor numérico no padrão monetário brasileiro (ex.: 1.250,75).
 * @param {number|string} valor
 * @returns {string}
 */
export function formatarMoedaBRL(valor) {
    const num = round2(valor);
    return num.toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function extrairValorCarta(carta) {
    if (!carta) return { base: 0, isAce: false };

    const code = String(carta.codigo || carta.car_codigo || '').trim().toUpperCase();
    const orig = String(carta.valorOriginal || '').trim().toUpperCase();
    const rawVal = carta.valor ?? carta.car_valor;
    const numVal = Number(rawVal);

    const isAce =
        orig === 'ACE' ||
        orig === 'A' ||
        code.startsWith('A') ||
        String(rawVal || '').trim().toUpperCase() === 'ACE' ||
        numVal === 11;

    if (isAce) {
        return { base: 11, isAce: true };
    }

    if (Number.isFinite(numVal) && numVal > 0) {
        return { base: numVal, isAce: false };
    }

    const rank = orig || (code.length >= 2 ? code.slice(0, -1) : code);
    if (['K', 'Q', 'J', 'KING', 'QUEEN', 'JACK', '10', '0'].includes(rank)) {
        return { base: 10, isAce: false };
    }

    const parsed = parseInt(rank, 10);
    return {
        base: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
        isAce: false
    };
}

/**
 * Calcula a pontuação de uma mão de Blackjack com suporte completo a Ás Soft/Hard.
 * Cartas ocultas (visivel === 'N' ou codigo === 'CARD_BACK') nunca vazam na soma.
 *
 * @param {Array<object>} cartas
 * @returns {{ soma: number, somaMinima: number, isSoft: boolean, estourou: boolean, blackjack: boolean, temOculta: boolean }}
 */
export function calcularPontuacaoCartas(cartas) {
    if (!Array.isArray(cartas) || cartas.length === 0) {
        return {
            soma: 0,
            somaMinima: 0,
            isSoft: false,
            estourou: false,
            blackjack: false,
            temOculta: false
        };
    }

    const temOculta = cartas.some((c) => !c || c.visivel === 'N' || c.codigo === 'CARD_BACK');
    const visiveis = cartas.filter((c) => c && c.visivel !== 'N' && c.codigo !== 'CARD_BACK');

    if (visiveis.length === 0) {
        return {
            soma: 0,
            somaMinima: 0,
            isSoft: false,
            estourou: false,
            blackjack: false,
            temOculta
        };
    }

    let soma = 0;
    let somaMinima = 0;
    let asesComoOnze = 0;

    for (const carta of visiveis) {
        const { base, isAce } = extrairValorCarta(carta);
        if (isAce) {
            soma += 11;
            somaMinima += 1;
            asesComoOnze += 1;
        } else {
            soma += base;
            somaMinima += base;
        }
    }

    while (soma > 21 && asesComoOnze > 0) {
        soma -= 10;
        asesComoOnze -= 1;
    }

    const estourou = soma > 21;
    const isSoft = soma <= 21 && asesComoOnze > 0;
    const blackjack = !temOculta && visiveis.length === 2 && soma === 21;

    return {
        soma,
        somaMinima,
        isSoft,
        estourou,
        blackjack,
        temOculta
    };
}

/**
 * Formata o texto exibido no badge de pontuação de uma mão.
 * @param {{ soma: number, somaMinima: number, isSoft: boolean, estourou: boolean, blackjack: boolean, temOculta: boolean } | null | undefined} info
 * @returns {string}
 */
export function formatarSomaBadge(info) {
    if (!info || (info.soma === 0 && !info.temOculta)) {
        return '';
    }

    if (info.temOculta) {
        if (info.isSoft) {
            return `${info.somaMinima} / ${info.soma} + ?`;
        }
        return `${info.soma} + ?`;
    }

    if (info.blackjack) {
        return 'BJ 21';
    }

    if (info.estourou) {
        return `${info.soma} • Estourou`;
    }

    if (info.isSoft && info.soma < 21) {
        return `${info.somaMinima} / ${info.soma}`;
    }

    return String(info.soma);
}

/**
 * Sanitiza entradas de aposta (ex.: '85,50', 'R$ 100', '1.250,75', '85.50')
 * e retorna valor numérico arredondado a 2 casas decimais (0 se inválido).
 *
 * @param {number|string|null|undefined} raw
 * @returns {number}
 */
export function parseValorAposta(raw) {
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw) || raw <= 0) return 0;
        return round2(raw);
    }

    if (raw === null || raw === undefined) return 0;

    const str = String(raw).trim();
    if (!str || str.includes('-')) return 0;

    const cleaned = str.replace(/[^\d.,]/g, '');
    if (!cleaned) return 0;

    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    let normalized = cleaned;

    if (lastComma !== -1 && lastDot !== -1) {
        if (lastComma > lastDot) {
            // Formato pt-BR: 1.250,75
            normalized = cleaned.replace(/\./g, '').replace(',', '.');
        } else {
            // Formato en-US: 1,250.75
            normalized = cleaned.replace(/,/g, '');
        }
    } else if (lastComma !== -1) {
        const commaCount = (cleaned.match(/,/g) || []).length;
        if (commaCount === 1) {
            normalized = cleaned.replace(',', '.');
        } else {
            const parts = cleaned.split(',');
            const decimal = parts.pop();
            if (decimal.length <= 2) {
                normalized = `${parts.join('')}.${decimal}`;
            } else {
                normalized = `${parts.join('')}${decimal}`;
            }
        }
    } else if (lastDot !== -1) {
        const dotCount = (cleaned.match(/\./g) || []).length;
        if (dotCount > 1) {
            const parts = cleaned.split('.');
            const decimal = parts.pop();
            if (decimal.length <= 2) {
                normalized = `${parts.join('')}.${decimal}`;
            } else {
                normalized = `${parts.join('')}${decimal}`;
            }
        }
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return round2(parsed);
}
