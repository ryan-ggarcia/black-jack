'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';

const STORAGE_KEY = 'fipp21_theme';
const ThemeContext = createContext(null);

function resolveInitialTheme() {
    if (typeof window === 'undefined') return 'dark';
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'light' || attr === 'dark') return attr;
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
    } catch {
        // Ignora indisponibilidade de localStorage
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
    }
    return 'dark';
}

export function ThemeProvider({ children }) {
    const [theme, setThemeState] = useState('dark');
    const [mounted, setMounted] = useState(false);
    const transitionFrameRef = useRef(null);

    const cancelarFrameTransicao = useCallback(() => {
        if (transitionFrameRef.current === null) return;
        if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(transitionFrameRef.current);
        }
        transitionFrameRef.current = null;
    }, []);

    const aplicarTemaNoDocumento = useCallback((nextTheme) => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        cancelarFrameTransicao();
        // Evita flash transitório de contraste (ex.: texto claro sobre fundo branco) durante troca de tema
        root.classList.add('theme-switching');
        root.setAttribute('data-theme', nextTheme);
        void root.offsetHeight;

        const removerClasse = () => {
            root.classList.remove('theme-switching');
            transitionFrameRef.current = null;
        };

        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            transitionFrameRef.current = window.requestAnimationFrame(() => {
                transitionFrameRef.current = window.requestAnimationFrame(removerClasse);
            });
        } else {
            removerClasse();
        }
    }, [cancelarFrameTransicao]);

    useEffect(() => {
        const initial = resolveInitialTheme();
        document.documentElement.setAttribute('data-theme', initial);
        setThemeState(initial);
        setMounted(true);

        if (!window.matchMedia) return undefined;
        const media = window.matchMedia('(prefers-color-scheme: light)');
        const handleSystemChange = (event) => {
            try {
                const saved = localStorage.getItem(STORAGE_KEY);
                if (saved === 'light' || saved === 'dark') return;
            } catch {
                // Ignora erro de leitura
            }
            const nextTheme = event.matches ? 'light' : 'dark';
            aplicarTemaNoDocumento(nextTheme);
            setThemeState(nextTheme);
        };

        media.addEventListener('change', handleSystemChange);
        return () => {
            media.removeEventListener('change', handleSystemChange);
            cancelarFrameTransicao();
        };
    }, [aplicarTemaNoDocumento, cancelarFrameTransicao]);

    const setTheme = useCallback((nextTheme) => {
        if (nextTheme !== 'light' && nextTheme !== 'dark') return;
        setThemeState(nextTheme);
        aplicarTemaNoDocumento(nextTheme);
        try {
            localStorage.setItem(STORAGE_KEY, nextTheme);
        } catch {
            // Ignora erro de gravação
        }
    }, [aplicarTemaNoDocumento]);

    const toggleTheme = useCallback(() => {
        setTheme(theme === 'dark' ? 'light' : 'dark');
    }, [theme, setTheme]);

    return (
        <ThemeContext.Provider
            value={{
                theme,
                isDark: theme === 'dark',
                isLight: theme === 'light',
                setTheme,
                toggleTheme,
                mounted
            }}
        >
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme deve ser utilizado dentro de um ThemeProvider');
    }
    return context;
}
