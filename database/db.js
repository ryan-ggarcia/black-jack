import mysql from 'mysql2'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import MockConnectionPool from '../tests/mockPool.js'

try {
    process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (e) {
    // .env opcional ou já carregado
}

export default class Database {

    #conexao;

    get conexao() { return this.#conexao;} set conexao(conexao) { this.#conexao = conexao; }

    constructor() {
        if (process.env.NODE_ENV === 'test') {
            this.#conexao = new MockConnectionPool({});
            return;
        }

        this.#conexao = mysql.createPool({
            host: process.env.DB_HOST || '127.0.0.1',
            port: Number(process.env.DB_PORT) || 3306,
            database: process.env.DB_NAME || 'blackjack',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            idleTimeout: 30000,
            connectionLimit: 50
        });
    }

    ExecutaComando(sql, valores) {
        var cnn = this.#conexao;
        return new Promise(function(res, rej) {
            cnn.query(sql, valores, function (error, results, fields) {
                if (error) 
                    rej(error);
                else 
                    res(results);
            });
        })
    }
    
    ExecutaComandoNonQuery(sql, valores) {
        var cnn = this.#conexao;
        return new Promise(function(res, rej) {
            cnn.query(sql, valores, function (error, results, fields) {
                if (error) 
                    rej(error);
                else 
                    res(results.affectedRows > 0);
            });
        })
    }

    ExecutaComandoLastInserted(sql, valores) {
        var cnn = this.#conexao;
        return new Promise(function(res, rej) {
            cnn.query(sql, valores, function (error, results, fields) {
                if (error) 
                    rej(error);
                else 
                    res(results.insertId);
            });
        })
    }

}

