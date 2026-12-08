import EventEmitter from 'node:events';

export class MockConnectionPool extends EventEmitter {
    constructor(config) {
        super();
        this.config = config;
        this.queryLogs = [];
        this.mockHandler = null;
    }

    query(sql, valores, callback) {
        if (typeof valores === 'function') {
            callback = valores;
            valores = [];
        }

        const entry = { sql, valores: valores || [] };
        this.queryLogs.push(entry);
        MockConnectionPool.allLogs.push(entry);

        if (typeof MockConnectionPool.customHandler === 'function') {
            try {
                const res = MockConnectionPool.customHandler(sql, valores);
                return process.nextTick(() => callback(null, res));
            } catch (err) {
                return process.nextTick(() => callback(err));
            }
        }

        const trimmed = sql.trim().toUpperCase();
        if (trimmed.startsWith('INSERT')) {
            const insertId = ++MockConnectionPool.lastInsertId;
            return process.nextTick(() => callback(null, { insertId, affectedRows: 1 }));
        }

        if (trimmed.startsWith('UPDATE') || trimmed.startsWith('DELETE')) {
            return process.nextTick(() => callback(null, { affectedRows: 1 }));
        }

        return process.nextTick(() => callback(null, []));
    }
}

MockConnectionPool.allLogs = [];
MockConnectionPool.lastInsertId = 0;
MockConnectionPool.customHandler = null;

export default MockConnectionPool;
