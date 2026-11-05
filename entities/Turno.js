export default class Turno {
    #id;
    #somaCartas;
    #status;
    #parId;
    #rodId;

    constructor(
        id = 0,
        somaCartas = 0,
        status = 'Jogando',
        parId = null,
        rodId = null
    ) {
        this.#id = id;
        this.#somaCartas = somaCartas;
        this.#status = status;
        this.#parId = parId;
        this.#rodId = rodId;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get somaCartas() { return this.#somaCartas; }
    set somaCartas(valor) { this.#somaCartas = valor; }

    get status() { return this.#status; }
    set status(valor) { this.#status = valor; }

    get parId() { return this.#parId; }
    set parId(valor) { this.#parId = valor; }

    get rodId() { return this.#rodId; }
    set rodId(valor) { this.#rodId = valor; }

    toJSON() {
        return {
            id: this.#id,
            somaCartas: this.#somaCartas,
            status: this.#status,
            parId: this.#parId,
            rodId: this.#rodId
        };
    }
}
