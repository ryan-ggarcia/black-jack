'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE_URL } from '../utils/apiConfig';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [usuario, setUsuario] = useState(null);
    const [token, setToken] = useState(null);
    const [carregando, setCarregando] = useState(true);
    const router = useRouter();

    const invalidarSessao = useCallback(() => {
        setToken(null);
        setUsuario(null);
        try {
            localStorage.removeItem('fipp21_token');
            localStorage.removeItem('fipp21_usuario');
        } catch {
            // Ignora indisponibilidade de localStorage
        }
    }, []);

    useEffect(() => {
        let ativo = true;

        const restaurarEValidarSessao = async () => {
            let tokenSalvo = null;
            let usuarioSalvo = null;
            try {
                tokenSalvo = localStorage.getItem('fipp21_token');
                usuarioSalvo = localStorage.getItem('fipp21_usuario');
            } catch {
                if (ativo) setCarregando(false);
                return;
            }

            if (
                !tokenSalvo ||
                tokenSalvo === 'null' ||
                tokenSalvo === 'undefined' ||
                !usuarioSalvo ||
                usuarioSalvo === 'null' ||
                usuarioSalvo === 'undefined'
            ) {
                if (tokenSalvo || usuarioSalvo) {
                    invalidarSessao();
                }
                if (ativo) setCarregando(false);
                return;
            }

            let usuarioParseado = null;
            try {
                usuarioParseado = JSON.parse(usuarioSalvo);
                if (!usuarioParseado || typeof usuarioParseado !== 'object' || usuarioParseado.id == null) {
                    throw new Error('Usuário restaurado inválido');
                }
            } catch (e) {
                console.error('Erro ao restaurar sessão:', e);
                invalidarSessao();
                if (ativo) setCarregando(false);
                return;
            }

            try {
                const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
                    headers: { Authorization: `Bearer ${tokenSalvo}` }
                });
                if (!ativo) return;

                if (res.status === 401 || res.status === 403 || res.status === 404) {
                    invalidarSessao();
                    setCarregando(false);
                    return;
                }

                if (res.ok) {
                    const data = await res.json().catch(() => null);
                    const usuarioAtual = data?.usuario || usuarioParseado;
                    setToken(tokenSalvo);
                    setUsuario(usuarioAtual);
                    try {
                        localStorage.setItem('fipp21_usuario', JSON.stringify(usuarioAtual));
                    } catch {
                        // Ignora erro de escrita
                    }
                } else {
                    setToken(tokenSalvo);
                    setUsuario(usuarioParseado);
                }
            } catch {
                // Em falha momentânea de rede, mantém sessão local restaurada
                if (ativo) {
                    setToken(tokenSalvo);
                    setUsuario(usuarioParseado);
                }
            } finally {
                if (ativo) setCarregando(false);
            }
        };

        restaurarEValidarSessao();
        return () => {
            ativo = false;
        };
    }, [invalidarSessao]);

    const login = async (email, senha) => {
        const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, senha })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.mensagem || 'Falha ao autenticar.');
        }

        setToken(data.token);
        setUsuario(data.usuario);
        localStorage.setItem('fipp21_token', data.token);
        localStorage.setItem('fipp21_usuario', JSON.stringify(data.usuario));
        return data;
    };

    const registrar = async (nome, email, senha) => {
        const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nome, email, senha })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.mensagem || 'Falha ao cadastrar.');
        }

        setToken(data.token);
        setUsuario(data.usuario);
        localStorage.setItem('fipp21_token', data.token);
        localStorage.setItem('fipp21_usuario', JSON.stringify(data.usuario));
        return data;
    };

    const logout = () => {
        invalidarSessao();
        router.push('/login');
    };

    return (
        <AuthContext.Provider
            value={{
                usuario,
                token,
                carregando,
                estaAutenticado: !!token,
                login,
                registrar,
                logout,
                invalidarSessao
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
    }
    return context;
}
