'use client';

import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
    const { token, usuario } = useAuth();
    const [socket, setSocket] = useState(null);
    const [conectado, setConectado] = useState(false);
    const socketRef = useRef(null);

    useEffect(() => {
        if (!token) {
            if (socketRef.current) {
                socketRef.current.disconnect();
                socketRef.current = null;
                setSocket(null);
                setConectado(false);
            }
            return;
        }

        const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:5000';
        const novoSocket = io(socketUrl, {
            auth: { token },
            transports: ['websocket', 'polling']
        });

        novoSocket.on('connect', () => {
            console.log('[Socket Frontend] Conectado ao servidor!');
            setConectado(true);
        });

        novoSocket.on('disconnect', () => {
            console.log('[Socket Frontend] Desconectado do servidor');
            setConectado(false);
        });

        novoSocket.on('connect_error', (err) => {
            console.warn('[Socket Frontend] Erro de conexão:', err.message);
        });

        socketRef.current = novoSocket;
        setSocket(novoSocket);

        return () => {
            novoSocket.disconnect();
            socketRef.current = null;
        };
    }, [token]);

    const entrarSala = (salId) => {
        if (socketRef.current && conectado) {
            socketRef.current.emit('entrar_sala', { salId: Number(salId) });
        }
    };

    const apostar = (salId, valor) => {
        if (socketRef.current && conectado) {
            socketRef.current.emit('apostar', { salId: Number(salId), valor: Number(valor) });
        }
    };

    const pedirCarta = (salId) => {
        if (socketRef.current && conectado) {
            socketRef.current.emit('pedir_carta', { salId: Number(salId) });
        }
    };

    const parar = (salId) => {
        if (socketRef.current && conectado) {
            socketRef.current.emit('parar', { salId: Number(salId) });
        }
    };

    const sairSala = (salId) => {
        if (socketRef.current && conectado) {
            socketRef.current.emit('sair_sala', { salId: Number(salId) });
        }
    };

    return (
        <SocketContext.Provider
            value={{
                socket,
                conectado,
                entrarSala,
                apostar,
                pedirCarta,
                parar,
                sairSala
            }}
        >
            {children}
        </SocketContext.Provider>
    );
}

export function useSocket() {
    const context = useContext(SocketContext);
    if (!context) {
        throw new Error('useSocket deve ser utilizado dentro de um SocketProvider');
    }
    return context;
}
