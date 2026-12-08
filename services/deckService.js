/**
 * DeckService - Integração robusta com Deck of Cards API e Fallback autônomo Fisher-Yates
 */

const SUITS = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS'];
const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'JACK', 'QUEEN', 'KING', 'ACE'];

// Armazenamento em memória para baralhos locais / offline e rastreamento por rodada
const localDecks = new Map();
const usedCodesByDeck = new Map();

export default class DeckService {
    /**
     * Gera um novo baralho embaralhado (remoto com fallback local)
     */
    static async gerarNovoBaralho() {
        try {
            const data = await this.#fetchComTimeout(
                'https://deckofcardsapi.com/api/deck/new/shuffle/?deck_count=6',
                {},
                1800,
                0
            );

            if (data && data.success && data.deck_id) {
                usedCodesByDeck.set(data.deck_id, new Set());
                return data.deck_id;
            }
        } catch (err) {
            console.warn('[DeckService] Falha ao comunicar com Deck of Cards API, ativando fallback em memória:', err.message);
        }

        // Fallback autônomo
        return this.#criarBaralhoLocal();
    }

    /**
     * Libera recursos em memória associados a um deckId ao final da rodada
     */
    static liberarBaralho(deckId) {
        if (!deckId) return;
        localDecks.delete(deckId);
        usedCodesByDeck.delete(deckId);
    }

    /**
     * Compra 'count' cartas de um baralho existente
     */
    static async comprarCartas(deckId, count = 1) {
        const qtd = Math.max(1, Number(count) || 1);
        let usedSet = deckId ? usedCodesByDeck.get(deckId) : null;
        if (deckId && !usedSet) {
            usedSet = new Set();
            usedCodesByDeck.set(deckId, usedSet);
        }

        if (!deckId || deckId.startsWith('local_deck_') || localDecks.has(deckId)) {
            return this.#comprarDoBaralhoLocal(deckId, qtd);
        }

        try {
            const data = await this.#fetchComTimeout(
                `https://deckofcardsapi.com/api/deck/${deckId}/draw/?count=${qtd}`,
                {},
                1800,
                0
            );

            if (data && data.success && Array.isArray(data.cards) && data.cards.length > 0) {
                const compradas = data.cards.map((c) => {
                    if (usedSet && c.code) {
                        usedSet.add(c.code);
                    }
                    return {
                        codigo: c.code,
                        imagem: c.image || `https://deckofcardsapi.com/static/img/${c.code}.png`,
                        valor: this.converterValorParaNumero(c.value),
                        valorOriginal: c.value,
                        naipe: c.suit
                    };
                });

                if (compradas.length < qtd) {
                    const complemento = this.#comprarDoBaralhoLocal(deckId, qtd - compradas.length);
                    return compradas.concat(complemento);
                }

                return compradas;
            }
        } catch (err) {
            console.warn(`[DeckService] Falha ao comprar cartas do deck ${deckId}, utilizando baralho local:`, err.message);
        }

        return this.#comprarDoBaralhoLocal(deckId, qtd);
    }

    /**
     * Calcula a pontuação de Blackjack com regra inteligente de Ás (11 ou 1)
     */
    static calcularPontos(cartas, temOculta = false) {
        const lista = Array.isArray(cartas) ? cartas : [];
        const possuiOculta =
            Boolean(temOculta) || lista.some((c) => (c?.visivel ?? c?.car_visivel) === 'N');
        const cartasVisiveis = lista.filter((c) => (c?.visivel ?? c?.car_visivel) !== 'N');

        if (cartasVisiveis.length === 0) {
            return {
                soma: 0,
                somaMinima: 0,
                isSoft: false,
                estourou: false,
                blackjack: false,
                temOculta: possuiOculta
            };
        }

        let soma = 0;
        let somaMinima = 0;
        let asesComoOnze = 0;

        for (const c of cartasVisiveis) {
            const valor = Number(c.valor ?? c.car_valor ?? 0);
            const codigo = String(c.codigo ?? c.car_codigo ?? '').toUpperCase();
            const valorOrig = String(c.valorOriginal ?? '').toUpperCase();

            if (valor === 11 || codigo.startsWith('A') || valorOrig === 'ACE') {
                soma += 11;
                somaMinima += 1;
                asesComoOnze += 1;
            } else {
                soma += valor;
                somaMinima += valor;
            }
        }

        // Se estourar 21 e tiver Ás contado como 11, converte para 1 (subtrai 10)
        while (soma > 21 && asesComoOnze > 0) {
            soma -= 10;
            asesComoOnze -= 1;
        }

        const estourou = soma > 21;
        const isSoft = !estourou && asesComoOnze > 0;
        const blackjack = soma === 21 && cartasVisiveis.length === 2 && !possuiOculta;

        return {
            soma,
            somaMinima,
            isSoft,
            estourou,
            blackjack,
            temOculta: possuiOculta
        };
    }

    /**
     * Converte o texto do valor da carta para seu número correspondente no 21
     */
    static converterValorParaNumero(valorStr) {
        if (!valorStr) return 0;
        const v = String(valorStr).toUpperCase();
        if (v === 'ACE') return 11;
        if (['KING', 'QUEEN', 'JACK', '10'].includes(v)) return 10;
        const num = parseInt(v, 10);
        return isNaN(num) ? 10 : num;
    }

    // --- MÉTODOS PRIVADOS DE FALLBACK LOCAL ---

    static #construirCartasEmbaralhadas(usedCodes = null) {
        const cartas = [];

        for (const suit of SUITS) {
            for (const val of VALUES) {
                const code = (val === '10' ? '0' : val[0]) + suit[0];
                if (usedCodes && usedCodes.has(code)) {
                    continue;
                }
                cartas.push({
                    codigo: code,
                    imagem: `https://deckofcardsapi.com/static/img/${code}.png`,
                    valor: this.converterValorParaNumero(val),
                    valorOriginal: val,
                    naipe: suit
                });
            }
        }

        // Embaralhamento Fisher-Yates
        for (let i = cartas.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cartas[i], cartas[j]] = [cartas[j], cartas[i]];
        }

        return cartas;
    }

    static #criarBaralhoLocal() {
        const deckId = `local_deck_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const cartas = this.#construirCartasEmbaralhadas();
        localDecks.set(deckId, cartas);
        usedCodesByDeck.set(deckId, new Set());
        return deckId;
    }

    static #comprarDoBaralhoLocal(deckId, count = 1) {
        const usedSet = (deckId && usedCodesByDeck.get(deckId)) || new Set();
        if (deckId && !usedCodesByDeck.has(deckId)) {
            usedCodesByDeck.set(deckId, usedSet);
        }

        let deck = deckId ? localDecks.get(deckId) : null;
        if (!deck) {
            deck = this.#construirCartasEmbaralhadas(usedSet);
            if (deckId) {
                localDecks.set(deckId, deck);
            }
        }

        const compradas = [];
        while (compradas.length < count) {
            if (deck.length === 0) {
                if (usedSet.size >= 52) {
                    usedSet.clear();
                }
                deck = this.#construirCartasEmbaralhadas(usedSet);
                if (deckId) {
                    localDecks.set(deckId, deck);
                }
            }

            const carta = deck.shift();
            if (!carta) break;
            if (usedSet.has(carta.codigo)) {
                continue;
            }
            usedSet.add(carta.codigo);
            compradas.push(carta);
        }

        return compradas;
    }

    static async #fetchComTimeout(url, options = {}, timeoutMs = 1800, retentativas = 0) {
        for (let i = 0; i <= retentativas; i++) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);

            try {
                const response = await fetch(url, {
                    ...options,
                    signal: controller.signal
                });
                clearTimeout(timer);

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status} - ${response.statusText}`);
                }
                return await response.json();
            } catch (err) {
                clearTimeout(timer);
                if (i === retentativas) throw err;
            }
        }
    }
}
