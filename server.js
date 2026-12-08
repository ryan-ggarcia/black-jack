import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';

import authRoute from './routes/authRoute.js';
import salaRoute from './routes/salaRoute.js';
import economiaRoute from './routes/economiaRoute.js';
import docsRoute from './routes/docsRoute.js';
import errorHandler from './middlewares/errorHandler.js';
import socketInit from './sockets/socket.js';
import SalaExpirationService from './services/salaExpirationService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

// Configuração do Socket.IO com suporte a CORS
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

// Middleware para CORS no Express
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-access-token');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Inicialização dos Sockets
app.set('io', io);
socketInit(io);

// Rotas da API RESTful
app.use('/api/auth', authRoute);
app.use('/api/salas', salaRoute);
app.use('/api/economia', economiaRoute);
app.use('/api/docs', docsRoute);

// Rota de Health Check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'online',
        projeto: 'FIPP21 - Blackjack Multiplayer',
        timestamp: new Date().toISOString()
    });
});

// Tratamento centralizado de erros
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'test') {
    server.listen(PORT, () => {
        console.log(`[FIPP21] Servidor Backend rodando na porta ${PORT}`);
        console.log(`[FIPP21] Documentação Swagger disponível em: http://localhost:${PORT}/api/docs`);
        SalaExpirationService.iniciarMonitoramento(io);
    });
}

export { app, server, io };
