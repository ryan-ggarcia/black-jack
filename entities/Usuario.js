export default class Usuario {
    #id;
    #nome;
    #email;
    #senha;

    constructor(id = 0, nome = '', email = '', senha = '') {
        this.#id = id;
        this.#nome = nome;
        this.#email = email;
        this.#senha = senha;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get nome() { return this.#nome; }
    set nome(valor) { this.#nome = valor; }

    get email() { return this.#email; }
    set email(valor) { this.#email = valor; }

    get senha() { return this.#senha; }
    set senha(valor) { this.#senha = valor; }

    toJSON(incluirSenha = false) {
        const obj = {
            id: this.#id,
            nome: this.#nome,
            email: this.#email
        };
        if (incluirSenha) {
            obj.senha = this.#senha;
        }
        return obj;
    }
}
