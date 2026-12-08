'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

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

    useEffect(() => {
        const initial = resolveInitialTheme();
        document.documentElement.setAttribute('data-theme', initial);
        setThemeState(initial);
        setMounted(true);

        if (!window.matchMedia) return;
        const media = window.matchMedia('(prefers-color-scheme: light)');
        const handleSystemChange = (event) => {
            try {
                const saved = localStorage.getItem(STORAGE_KEY);
                if (saved === 'light' || saved === 'dark') return;
            } catch {
                // Ignora erro de leitura
            }
            const nextTheme = event.matches ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', nextTheme);
            setThemeState(nextTheme);
        };

        media.addEventListener('change', handleSystemChange);
        return () => media.removeEventListener('change', handleSystemChange);
    }, []);

    const setTheme = useCallback((nextTheme) => {
        if (nextTheme !== 'light' && nextTheme !== 'dark') return;
        const root = document.documentElement;
        // Evita flash transitório de contraste (ex.: texto claro sobre fundo branco) durante troca de tema
        root.classList.add('theme-switching');
        setThemeState(nextTheme);
        root.setAttribute('data-theme', nextTheme);
        void root.offsetHeight;
        window.requestAnimationFrame(() => {
            root.classList.remove('theme-switching');
        });
        try {
            localStorage.setItem(STORAGE_KEY, nextTheme);
        } catch {
            // Ignora erro de gravação
        }
    }, []);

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
