'use client';

import React from 'react';
import { useTheme } from '../context/ThemeContext';

export default function ThemeToggle() {
    const { isDark, toggleTheme, mounted } = useTheme();

    const label = mounted
        ? (isDark ? 'Ativar tema claro' : 'Ativar tema escuro')
        : 'Alternar tema';

    return (
        <button
            type="button"
            onClick={toggleTheme}
            className="btn-icon"
            aria-label={label}
            aria-pressed={mounted ? isDark : false}
            title={label}
        >
            {mounted && !isDark ? (
                <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
            ) : (
                <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2" />
                    <path d="M12 20v2" />
                    <path d="m4.93 4.93 1.41 1.41" />
                    <path d="m17.66 17.66 1.41 1.41" />
                    <path d="M2 12h2" />
                    <path d="M20 12h2" />
                    <path d="m6.34 17.66-1.41 1.41" />
                    <path d="m19.07 4.93-1.41 1.41" />
                </svg>
            )}
            <span className="hide-mobile">
                {mounted ? (isDark ? 'Claro' : 'Escuro') : 'Tema'}
            </span>
        </button>
    );
}
