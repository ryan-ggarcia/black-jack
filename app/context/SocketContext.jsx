'use client';

import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { SOCKET_URL } from '../utils/apiConfig';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
    const { token, invalidarSessao } = useAuth();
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

        const novoSocket = io(SOCKET_URL, {
            auth: { token },
            transports: ['websocket', 'polling']
        });

        novoSocket.on('connect', () => {
            setConectado(true);
        });

        novoSocket.on('disconnect', () => {
            setConectado(false);
        });

        novoSocket.on('connect_error', (err) => {
            console.warn('[Socket Frontend] Erro de conexão:', err.message);
            if (err?.message === 'Token inválido' || err?.message === 'Autenticação necessária') {
                invalidarSessao?.();
            }
        });

        socketRef.current = novoSocket;
        setSocket(novoSocket);

        return () => {
            novoSocket.disconnect();
            socketRef.current = null;
            setSocket(null);
            setConectado(false);
        };
    }, [token, invalidarSessao]);

    const entrarSala = useCallback((salId) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('entrar_sala', { salId: Number(salId) });
        return true;
    }, []);

    const apostar = useCallback((salId, valor) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('apostar', { salId: Number(salId), valor: Number(valor) });
        return true;
    }, []);

    const pedirCarta = useCallback((salId) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('pedir_carta', { salId: Number(salId) });
        return true;
    }, []);

    const parar = useCallback((salId) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('parar', { salId: Number(salId) });
        return true;
    }, []);

    const dobrar = useCallback((salId) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('dobrar', { salId: Number(salId) });
        return true;
    }, []);

    const solicitarProximaRodada = useCallback((salId) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('proxima_rodada', { salId: Number(salId) });
        return true;
    }, []);

    const sairSala = useCallback((salId) => {
        if (!socketRef.current?.connected) return false;
        socketRef.current.emit('sair_sala', { salId: Number(salId) });
        return true;
    }, []);

    const sairSalaConfirmado = useCallback((salId, timeoutMs = 2500) => {
        return new Promise((resolve) => {
            if (!socketRef.current?.connected) {
                resolve(false);
                return;
            }
            let finalizado = false;
            const concluir = (ok) => {
                if (finalizado) return;
                finalizado = true;
                clearTimeout(timer);
                resolve(ok);
            };
            const timer = setTimeout(() => concluir(false), timeoutMs);
            socketRef.current.emit('sair_sala', { salId: Number(salId) }, (resp) => {
                concluir(!resp || resp.sucesso !== false);
            });
        });
    }, []);

    return (
        <SocketContext.Provider
            value={{
                socket,
                conectado,
                entrarSala,
                apostar,
                pedirCarta,
                parar,
                dobrar,
                solicitarProximaRodada,
                sairSala,
                sairSalaConfirmado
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
