/**
 * DeckService - Integração robusta com Deck of Cards API e Fallback autônomo Fisher-Yates
 */

const SUITS = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS'];
const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'JACK', 'QUEEN', 'KING', 'ACE'];

// Armazenamento em memória para baralhos locais / offline
const localDecks = new Map();

export default class DeckService {
    /**
     * Gera um novo baralho embaralhado (remoto com fallback local)
     */
    static async gerarNovoBaralho() {
        try {
            const data = await this.#fetchComTimeout(
                'https://deckofcardsapi.com/api/deck/new/shuffle/?deck_count=1',
                {},
                3000,
                1 // 1 retentativa
            );

            if (data && data.success && data.deck_id) {
                return data.deck_id;
            }
        } catch (err) {
            console.warn('[DeckService] Falha ao comunicar com Deck of Cards API, ativando fallback em memória:', err.message);
        }

        // Fallback autônomo
        return this.#criarBaralhoLocal();
    }

    /**
     * Compra 'count' cartas de um baralho existente
     */
    static async comprarCartas(deckId, count = 1) {
        if (!deckId || deckId.startsWith('local_deck_')) {
            return this.#comprarDoBaralhoLocal(deckId, count);
        }

        try {
            const data = await this.#fetchComTimeout(
                `https://deckofcardsapi.com/api/deck/${deckId}/draw/?count=${count}`,
                {},
                3000,
                1 // 1 retentativa
            );

            if (data && data.success && Array.isArray(data.cards) && data.cards.length > 0) {
                return data.cards.map((c) => ({
                    codigo: c.code,
                    imagem: c.image || `https://deckofcardsapi.com/static/img/${c.code}.png`,
                    valor: this.converterValorParaNumero(c.value),
                    valorOriginal: c.value,
                    naipe: c.suit
                }));
            }
        } catch (err) {
            console.warn(`[DeckService] Falha ao comprar cartas do deck ${deckId}, utilizando baralho local:`, err.message);
        }

        return this.#comprarDoBaralhoLocal(deckId, count);
    }

    /**
     * Calcula a pontuação de Blackjack com regra inteligente de Ás (11 ou 1)
     */
    static calcularPontos(cartas) {
        if (!cartas || cartas.length === 0) {
            return { soma: 0, estourou: false, blackjack: false };
        }

        let soma = 0;
        let asesComoOnze = 0;

        for (const c of cartas) {
            const valor = Number(c.valor || c.car_valor || 0);
            if (valor === 11 || c.codigo?.startsWith('A') || c.car_codigo?.startsWith('A') || c.valorOriginal === 'ACE') {
                soma += 11;
                asesComoOnze += 1;
            } else {
                soma += valor;
            }
        }

        // Se estourar 21 e tiver Ás contado como 11, converte para 1 (subtrai 10)
        while (soma > 21 && asesComoOnze > 0) {
            soma -= 10;
            asesComoOnze -= 1;
        }

        const estourou = soma > 21;
        const blackjack = soma === 21 && cartas.length === 2;

        return { soma, estourou, blackjack };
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

    static #criarBaralhoLocal() {
        const deckId = `local_deck_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const cartas = [];

        for (const suit of SUITS) {
            for (const val of VALUES) {
                const code = (val === '10' ? '0' : val[0]) + suit[0];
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

        localDecks.set(deckId, cartas);
        return deckId;
    }

    static #comprarDoBaralhoLocal(deckId, count = 1) {
        let deck = localDecks.get(deckId);
        if (!deck || deck.length < count) {
            // Se não existir ou acabar, gera novo baralho local
            const novoId = this.#criarBaralhoLocal();
            deck = localDecks.get(novoId);
            if (deckId) localDecks.set(deckId, deck);
        }

        const compradas = deck.splice(0, count);
        return compradas;
    }

    static async #fetchComTimeout(url, options = {}, timeoutMs = 3000, retentativas = 1) {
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
