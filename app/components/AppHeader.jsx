'use client';

import React from 'react';
import Link from 'next/link';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { useEconomia } from '../context/EconomiaContext';
import { formatarMoedaBRL, round2 } from '../utils/blackjackMath';

function formatarFichasCarteira(valor) {
    const num = round2(valor);
    if (Number.isInteger(num)) {
        return num.toLocaleString('pt-BR');
    }
    return formatarMoedaBRL(num);
}

function EconomiaHeaderTrigger({
    economia,
    podeResgatarLive,
    onClick,
    overrideFichas,
    overrideMoedas21
}) {
    const temFichasOverride = typeof overrideFichas === 'number' && !Number.isNaN(overrideFichas);
    const temMoedasOverride = typeof overrideMoedas21 === 'number' && !Number.isNaN(overrideMoedas21);
    const carregado = Boolean(economia) || temFichasOverride;

    const fichas = temFichasOverride ? overrideFichas : Number(economia?.fichas ?? 0);
    const moedas21 = temMoedasOverride ? overrideMoedas21 : Number(economia?.moedas21 ?? 0);

    return (
        <button
            type="button"
            onClick={onClick}
            className="header-economy-btn tabular-nums"
            aria-label={`Carteira: ${formatarFichasCarteira(fichas)} fichas e ${moedas21} Moedas 21. Clique para abrir a Loja 21.`}
            title="Abrir resgate gratuito e Loja 21"
        >
            <span className="header-economy-item" title="Fichas disponíveis">
                <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="4" />
                </svg>
                <span>{carregado ? formatarFichasCarteira(fichas) : '—'}</span>
            </span>
            <span className="header-economy-sep" aria-hidden="true" />
            <span className="header-economy-item header-economy-coins" title="Moedas 21 acumuladas">
                <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
                <span>{carregado ? moedas21 : '—'}</span>
                <span className="header-economy-unit">M21</span>
            </span>
            {podeResgatarLive && (
                <span className="header-economy-dot" title="Resgate gratuito +400 disponível" aria-hidden="true" />
            )}
        </button>
    );
}

export default function AppHeader({
    variant = 'public',
    activeRoute = '',
    onLeaveTable,
    tableBalance,
    tableMoedas21,
    rightAction
}) {
    const { estaAutenticado, usuario, logout } = useAuth();
    const { economia, podeResgatarLive, abrirModal } = useEconomia();

    if (variant === 'table') {
        return (
            <header className="app-header">
                <div className="app-header-inner">
                    <div className="app-header-left">
                        <div className="app-header-brand-group">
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
                        </div>

                        <nav className="app-header-nav" aria-label="Navegação da mesa">
                            <Link
                                href="/fichas"
                                className={`nav-link ${activeRoute === 'fichas' ? 'nav-link-active' : ''}`}
                            >
                                Fichas
                            </Link>
                            <Link
                                href="/sobre"
                                className={`nav-link hide-mobile ${activeRoute === 'sobre' ? 'nav-link-active' : ''}`}
                            >
                                Regras
                            </Link>
                        </nav>
                    </div>

                    <div className="app-header-right">
                        <EconomiaHeaderTrigger
                            economia={economia}
                            podeResgatarLive={podeResgatarLive}
                            onClick={abrirModal}
                            overrideFichas={tableBalance}
                            overrideMoedas21={tableMoedas21}
                        />
                        {typeof tableBalance === 'number' && !Number.isNaN(tableBalance) && (
                            <div className="pill pill-neutral tabular-nums hide-mobile header-balance-pill">
                                <span className="header-balance-label">Saldo</span>
                                <strong className="header-balance-value">
                                    R$ {formatarMoedaBRL(tableBalance)}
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
                        <div className="app-header-brand-group">
                            <BrandMark href="/lobby" />
                        </div>
                        <nav className="app-header-nav" aria-label="Navegação principal">
                            <Link
                                href="/lobby"
                                className={`nav-link ${activeRoute === 'lobby' ? 'nav-link-active' : ''}`}
                            >
                                Salas
                            </Link>
                            <Link
                                href="/fichas"
                                className={`nav-link ${activeRoute === 'fichas' ? 'nav-link-active' : ''}`}
                            >
                                Fichas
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
                        <EconomiaHeaderTrigger
                            economia={economia}
                            podeResgatarLive={podeResgatarLive}
                            onClick={abrirModal}
                        />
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
                        <div className="app-header-brand-group">
                            <BrandMark href="/" />
                        </div>
                        <nav className="app-header-nav hide-mobile" aria-label="Links de apoio">
                            <Link href="/sobre" className="nav-link">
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
                    <div className="app-header-brand-group">
                        <BrandMark href="/" />
                    </div>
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
