export default class Rodada {
    #id;
    #codigoBaralho;
    #dtInicio;
    #dtFim;
    #salId;

    constructor(id = 0, codigoBaralho = '', dtInicio = null, dtFim = null, salId = null) {
        this.#id = id;
        this.#codigoBaralho = codigoBaralho;
        this.#dtInicio = dtInicio;
        this.#dtFim = dtFim;
        this.#salId = salId;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get codigoBaralho() { return this.#codigoBaralho; }
    set codigoBaralho(valor) { this.#codigoBaralho = valor; }

    get dtInicio() { return this.#dtInicio; }
    set dtInicio(valor) { this.#dtInicio = valor; }

    get dtFim() { return this.#dtFim; }
    set dtFim(valor) { this.#dtFim = valor; }

    get salId() { return this.#salId; }
    set salId(valor) { this.#salId = valor; }

    toJSON() {
        return {
            id: this.#id,
            codigoBaralho: this.#codigoBaralho,
            dtInicio: this.#dtInicio,
            dtFim: this.#dtFim,
            salId: this.#salId
        };
    }
}
