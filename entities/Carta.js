export default class Carta {
    #id;
    #codigo;
    #imagem;
    #ordem;
    #visivel;
    #valor;
    #naipe;
    #parId;
    #rodId;

    constructor(
        id = 0,
        codigo = '',
        imagem = '',
        ordem = 1,
        visivel = 'S',
        valor = 0,
        naipe = '',
        parId = null,
        rodId = null
    ) {
        this.#id = id;
        this.#codigo = codigo;
        this.#imagem = imagem;
        this.#ordem = ordem;
        this.#visivel = visivel;
        this.#valor = valor;
        this.#naipe = naipe;
        this.#parId = parId;
        this.#rodId = rodId;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get codigo() { return this.#codigo; }
    set codigo(valor) { this.#codigo = valor; }

    get imagem() { return this.#imagem; }
    set imagem(valor) { this.#imagem = valor; }

    get ordem() { return this.#ordem; }
    set ordem(valor) { this.#ordem = valor; }

    get visivel() { return this.#visivel; }
    set visivel(valor) { this.#visivel = valor; }

    get valor() { return this.#valor; }
    set valor(valor) { this.#valor = valor; }

    get naipe() { return this.#naipe; }
    set naipe(valor) { this.#naipe = valor; }

    get parId() { return this.#parId; }
    set parId(valor) { this.#parId = valor; }

    get rodId() { return this.#rodId; }
    set rodId(valor) { this.#rodId = valor; }

    toJSON() {
        return {
            id: this.#id,
            codigo: this.#codigo,
            imagem: this.#imagem,
            ordem: this.#ordem,
            visivel: this.#visivel,
            valor: this.#valor,
            naipe: this.#naipe,
            parId: this.#parId,
            rodId: this.#rodId
        };
    }
}
