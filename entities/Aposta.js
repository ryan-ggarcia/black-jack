export default class Aposta {
    #id;
    #valor;
    #parId;
    #rodId;

    constructor(id = 0, valor = 0.0, parId = null, rodId = null) {
        this.#id = id;
        this.#valor = Number(valor);
        this.#parId = parId;
        this.#rodId = rodId;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get valor() { return this.#valor; }
    set valor(valor) { this.#valor = Number(valor); }

    get parId() { return this.#parId; }
    set parId(valor) { this.#parId = valor; }

    get rodId() { return this.#rodId; }
    set rodId(valor) { this.#rodId = valor; }

    toJSON() {
        return {
            id: this.#id,
            valor: this.#valor,
            parId: this.#parId,
            rodId: this.#rodId
        };
    }
}
