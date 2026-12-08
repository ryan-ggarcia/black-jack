'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE_URL } from '../utils/apiConfig';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [usuario, setUsuario] = useState(null);
    const [token, setToken] = useState(null);
    const [carregando, setCarregando] = useState(true);
    const router = useRouter();

    useEffect(() => {
        // Recupera token do localStorage ao carregar a página
        const tokenSalvo = localStorage.getItem('fipp21_token');
        const usuarioSalvo = localStorage.getItem('fipp21_usuario');

        if (tokenSalvo && usuarioSalvo) {
            try {
                setToken(tokenSalvo);
                setUsuario(JSON.parse(usuarioSalvo));
            } catch (e) {
                console.error('Erro ao restaurar sessão:', e);
                localStorage.removeItem('fipp21_token');
                localStorage.removeItem('fipp21_usuario');
            }
        }
        setCarregando(false);
    }, []);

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
        setToken(null);
        setUsuario(null);
        localStorage.removeItem('fipp21_token');
        localStorage.removeItem('fipp21_usuario');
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
                logout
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
