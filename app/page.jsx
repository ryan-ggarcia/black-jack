'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from './context/AuthContext';
import AppHeader from './components/AppHeader';
import AppFooter from './components/AppFooter';
import HeroCardsArt from './components/HeroCardsArt';

const FEATURES = [
    {
        title: 'Multiplayer em tempo real',
        description: 'Crie mesas para até 12 jogadores com limite de rodadas configurável e ações sincronizadas instantaneamente via WebSockets.',
        icon: (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
        )
    },
    {
        title: 'Fichas, resgate 12h e Moedas 21',
        description: 'Comece com R$ 1.000 em fichas virtuais, resgate +400 fichas grátis a cada 12h e ganhe Moedas 21 ao cravar 21 pontos para trocar na Loja 21.',
        icon: (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M14.8 9A2 2 0 0 0 13 8h-2a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-2a2 2 0 0 1-1.8-1" />
                <path d="M12 6v2" />
                <path d="M12 16v2" />
            </svg>
        )
    },
    {
        title: 'Crupiê autêntico (3:2)',
        description: 'O dealer segue as regras oficiais: compra até 16 pontos, para com 17 ou mais e paga 3:2 no Blackjack natural.',
        icon: (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="4" width="12" height="16" rx="2" />
                <path d="M8 2h10a2 2 0 0 1 2 2v14" />
            </svg>
        )
    }
];

export default function Home() {
    const { estaAutenticado } = useAuth();

    return (
        <div className="page-shell">
            <AppHeader variant="public" activeRoute="home" />

            <main style={{ flex: 1 }}>
                <section className="hero-section">
                    <div className="container-main hero-grid">
                        <div>
                            <span className="pill pill-brand">BLACKJACK MULTIPLAYER EM TEMPO REAL</span>

                            <h1 className="hero-title">
                                Desafie a mesa. Alcance os{' '}
                                <span className="hero-title-accent">21 pontos.</span>
                            </h1>

                            <p className="hero-subtitle">
                                Participe de salas exclusivas com até 12 jogadores em tempo real.
                                Decida entre <strong style={{ color: 'var(--text-primary)' }}>Pedir (Hit)</strong>,{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>Parar (Stand)</strong> e{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>Dobrar (Double Down)</strong> com ritmo claro,
                                regras oficiais de cassino e pagamento <strong style={{ color: 'var(--text-primary)' }}>3:2</strong> no Blackjack natural.
                            </p>

                            <div className="hero-actions">
                                {estaAutenticado ? (
                                    <>
                                        <Link href="/lobby" className="btn btn-primary btn-lg">
                                            Acessar o Lobby de Mesas
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M5 12h14" />
                                                <path d="m12 5 7 7-7 7" />
                                            </svg>
                                        </Link>
                                        <Link href="/sobre" className="btn btn-secondary btn-lg">
                                            Conhecer as regras
                                        </Link>
                                    </>
                                ) : (
                                    <>
                                        <Link href="/cadastro" className="btn btn-primary btn-lg">
                                            Começar com R$ 1.000
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M5 12h14" />
                                                <path d="m12 5 7 7-7 7" />
                                            </svg>
                                        </Link>
                                        <Link href="/sobre" className="btn btn-secondary btn-lg">
                                            Conhecer as regras
                                        </Link>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="hero-visual-panel">
                            <HeroCardsArt />
                            <div style={{ textAlign: 'center' }}>
                                <div
                                    style={{
                                        fontWeight: 800,
                                        fontSize: 'var(--text-base)',
                                        color: 'var(--text-auth-hero-title)',
                                        marginBottom: '6px'
                                    }}
                                >
                                    Blackjack Natural paga 3:2
                                </div>
                                <div
                                    style={{
                                        fontSize: 'var(--text-sm)',
                                        color: 'var(--text-auth-hero-body)'
                                    }}
                                >
                                    Crupiê compra até 16 e para com 17+ &bull; Apostas a partir de R${'\u00A0'}10
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <section aria-label="Destaques da plataforma">
                    <div className="container-main features-grid">
                        {FEATURES.map((feature) => (
                            <article key={feature.title} className="surface-card" style={{ padding: 'var(--space-8)' }}>
                                <div className="feature-icon-box">{feature.icon}</div>
                                <h2
                                    style={{
                                        fontSize: 'var(--text-lg)',
                                        fontWeight: 700,
                                        color: 'var(--text-primary)',
                                        marginBottom: 'var(--space-2)'
                                    }}
                                >
                                    {feature.title}
                                </h2>
                                <p style={{ fontSize: 'var(--text-sm)', lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                                    {feature.description}
                                </p>
                            </article>
                        ))}
                    </div>
                </section>
            </main>

            <AppFooter />
        </div>
    );
}
