export default class Participante {
    #id;
    #dtEntrada;
    #dtSaida;
    #ordem;
    #saldo;
    #salId;
    #usuId;
    #usuNome;

    constructor(
        id = 0,
        dtEntrada = null,
        dtSaida = null,
        ordem = 1,
        saldo = 1000.0,
        salId = null,
        usuId = null,
        usuNome = ''
    ) {
        this.#id = id;
        this.#dtEntrada = dtEntrada;
        this.#dtSaida = dtSaida;
        this.#ordem = ordem;
        this.#saldo = Number(saldo);
        this.#salId = salId;
        this.#usuId = usuId;
        this.#usuNome = usuNome;
    }

    get id() { return this.#id; }
    set id(valor) { this.#id = valor; }

    get dtEntrada() { return this.#dtEntrada; }
    set dtEntrada(valor) { this.#dtEntrada = valor; }

    get dtSaida() { return this.#dtSaida; }
    set dtSaida(valor) { this.#dtSaida = valor; }

    get ordem() { return this.#ordem; }
    set ordem(valor) { this.#ordem = valor; }

    get saldo() { return this.#saldo; }
    set saldo(valor) { this.#saldo = Number(valor); }

    get salId() { return this.#salId; }
    set salId(valor) { this.#salId = valor; }

    get usuId() { return this.#usuId; }
    set usuId(valor) { this.#usuId = valor; }

    get usuNome() { return this.#usuNome; }
    set usuNome(valor) { this.#usuNome = valor; }

    toJSON() {
        return {
            id: this.#id,
            dtEntrada: this.#dtEntrada,
            dtSaida: this.#dtSaida,
            ordem: this.#ordem,
            saldo: this.#saldo,
            salId: this.#salId,
            usuId: this.#usuId,
            usuNome: this.#usuNome
        };
    }
}
