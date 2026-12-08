'use client';

import React from 'react';
import Link from 'next/link';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '../context/AuthContext';

export default function AppHeader({
    variant = 'public',
    activeRoute = '',
    onLeaveTable,
    tableBalance,
    rightAction
}) {
    const { estaAutenticado, usuario, logout } = useAuth();

    if (variant === 'table') {
        return (
            <header className="app-header">
                <div className="app-header-inner">
                    <div className="app-header-left">
                        <BrandMark href="/lobby" />
                        <button
                            type="button"
                            onClick={onLeaveTable}
                            className="btn btn-secondary btn-sm"
                        >
                            <svg
                                width="15"
                                height="15"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.75"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <path d="m15 18-6-6 6-6" />
                            </svg>
                            <span>
                                <span className="hide-mobile">Voltar às </span>Salas
                            </span>
                        </button>
                        <Link href="/sobre" className="nav-link hide-mobile">
                            Regras
                        </Link>
                    </div>

                    <div className="app-header-right">
                        {typeof tableBalance === 'number' && !Number.isNaN(tableBalance) && (
                            <div className="pill pill-neutral tabular-nums hide-mobile">
                                <span style={{ color: 'var(--text-muted)' }}>Saldo</span>
                                <strong style={{ color: 'var(--text-primary)' }}>
                                    R$ {tableBalance.toFixed(2)}
                                </strong>
                            </div>
                        )}
                        <ThemeToggle />
                    </div>
                </div>
            </header>
        );
    }

    if (variant === 'private') {
        return (
            <header className="app-header">
                <div className="app-header-inner">
                    <div className="app-header-left">
                        <BrandMark href="/lobby" />
                        <nav className="app-header-nav" aria-label="Navegação principal">
                            <Link
                                href="/lobby"
                                className={`nav-link ${activeRoute === 'lobby' ? 'nav-link-active' : ''}`}
                            >
                                Salas
                            </Link>
                            <Link
                                href="/sobre"
                                className={`nav-link hide-mobile ${activeRoute === 'sobre' ? 'nav-link-active' : ''}`}
                            >
                                Como jogar
                            </Link>
                        </nav>
                    </div>

                    <div className="app-header-right">
                        {usuario?.nome && (
                            <span className="pill pill-neutral hide-mobile" title={usuario.email || ''}>
                                {usuario.nome}
                            </span>
                        )}
                        <ThemeToggle />
                        <button
                            type="button"
                            onClick={logout}
                            className="btn btn-secondary btn-sm"
                        >
                            Sair
                        </button>
                    </div>
                </div>
            </header>
        );
    }

    if (variant === 'auth') {
        return (
            <header className="app-header">
                <div className="app-header-inner">
                    <div className="app-header-left">
                        <BrandMark href="/" />
                        <nav className="app-header-nav" aria-label="Links de apoio">
                            <Link href="/sobre" className="nav-link hide-mobile">
                                Como jogar
                            </Link>
                        </nav>
                    </div>

                    <div className="app-header-right">
                        {rightAction}
                        <ThemeToggle />
                    </div>
                </div>
            </header>
        );
    }

    return (
        <header className="app-header">
            <div className="app-header-inner">
                <div className="app-header-left">
                    <BrandMark href="/" />
                    <nav className="app-header-nav hide-mobile" aria-label="Navegação pública">
                        {activeRoute === 'sobre' && (
                            <Link href="/" className="nav-link">
                                Início
                            </Link>
                        )}
                        <Link
                            href="/sobre"
                            className={`nav-link ${activeRoute === 'sobre' ? 'nav-link-active' : ''}`}
                        >
                            Como jogar
                        </Link>
                    </nav>
                </div>

                <div className="app-header-right">
                    <ThemeToggle />
                    {estaAutenticado ? (
                        <>
                            {usuario?.nome && (
                                <span className="pill pill-neutral hide-mobile">
                                    {usuario.nome}
                                </span>
                            )}
                            <Link href="/lobby" className="btn btn-primary btn-sm">
                                <span className="hide-mobile">Ir para o </span>
                                <span>Lobby</span>
                            </Link>
                        </>
                    ) : (
                        <>
                            <Link href="/login" className="btn btn-secondary btn-sm">
                                Entrar
                            </Link>
                            <Link href="/cadastro" className="btn btn-primary btn-sm hide-mobile">
                                Cadastrar-se
                            </Link>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
}
