export default class Sala {
    #id;
    #nome;
    #usuId;
    #criadorNome;

    constructor(id = 0, nome = '', usuId = null, criadorNome = '') {
        this.#id = id;
        this.#nome = nome;
        this.#usuId = usuId;
        this.#criadorNome = criadorNome;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get nome() { return this.#nome; }
    set nome(valor) { this.#nome = valor; }

    get usuId() { return this.#usuId; }
    set usuId(valor) { this.#usuId = valor; }

    get criadorNome() { return this.#criadorNome; }
    set criadorNome(valor) { this.#criadorNome = valor; }

    toJSON() {
        return {
            id: this.#id,
            nome: this.#nome,
            usuId: this.#usuId,
            criadorNome: this.#criadorNome
        };
    }
}
