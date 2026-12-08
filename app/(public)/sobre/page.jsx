'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import AppHeader from '../../components/AppHeader';
import AppFooter from '../../components/AppFooter';

const CARD_VALUES = [
    {
        badge: '2–10',
        title: 'Cartas Numéricas',
        description: 'Valem exatamente o número impresso na face da carta.'
    },
    {
        badge: 'J Q K',
        title: 'Figuras (Valete, Dama, Rei)',
        description: 'Todas as cartas de figura valem sempre 10 pontos cada uma.'
    },
    {
        badge: 'A',
        title: 'Ás (Ace)',
        description: 'Vale 11 pontos ou 1 ponto, ajustando-se automaticamente para evitar estouro.'
    }
];

const ROUND_STEPS = [
    {
        title: 'Fase de Apostas',
        detail: 'Todos os jogadores na mesa escolhem e confirmam suas fichas antes de as cartas serem distribuídas.'
    },
    {
        title: 'Distribuição Inicial',
        detail: 'Cada jogador recebe 2 cartas abertas. O dealer recebe 1 carta aberta e 1 carta oculta.'
    },
    {
        title: 'Turno dos Jogadores',
        detail: 'Na sua vez, escolha Pedir Carta (Hit) para somar pontos ou Parar (Stand) para manter sua mão. Ultrapassar 21 resulta em estouro (Bust).'
    },
    {
        title: 'Turno do Crupiê',
        detail: 'O dealer revela a carta oculta e segue a regra fixa: compra cartas até somar 17 ou mais e para imediatamente a partir de 17.'
    },
    {
        title: 'Apuração e Pagamentos',
        detail: 'Blackjack Natural (21 com as 2 primeiras cartas) paga 3:2. Vitórias simples pagam 1:1 e empate (Push) devolve o valor apostado.'
    }
];

export default function SobrePage() {
    const { estaAutenticado } = useAuth();

    return (
        <div className="page-shell">
            <AppHeader variant="public" activeRoute="sobre" />

            <main className="container-narrow" style={{ flex: 1, paddingTop: 'var(--space-10)', paddingBottom: 'var(--space-16)' }}>
                <header style={{ marginBottom: 'var(--space-8)' }}>
                    <span className="pill pill-brand" style={{ marginBottom: 'var(--space-3)' }}>GUIA OFICIAL</span>
                    <h1
                        style={{
                            fontSize: 'clamp(1.875rem, 3.5vw, 2.5rem)',
                            fontWeight: 800,
                            letterSpacing: '-0.025em',
                            color: 'var(--text-primary)',
                            marginBottom: 'var(--space-3)'
                        }}
                    >
                        Como jogar Blackjack
                    </h1>
                    <p style={{ fontSize: 'var(--text-base)', color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: '62ch' }}>
                        Entenda os valores das cartas, a sequência de cada rodada e os pagamentos oficiais aplicados nas mesas da plataforma FIPP21.
                    </p>
                </header>

                {/* Seção 1: Objetivo */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="10" />
                                <circle cx="12" cy="12" r="6" />
                                <circle cx="12" cy="12" r="2" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Objetivo do 21
                        </h2>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', lineHeight: 1.7, fontSize: 'var(--text-base)' }}>
                        O objetivo é alcançar uma soma maior que a do crupiê (dealer){' '}
                        <strong style={{ color: 'var(--text-primary)' }}>sem ultrapassar 21 pontos</strong>.
                        Cada participante joga individualmente contra o dealer, nunca contra os demais jogadores sentados na mesa.
                    </p>
                </section>

                {/* Seção 2: Valores das Cartas */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="4" y="4" width="12" height="16" rx="2" />
                                <path d="M8 2h10a2 2 0 0 1 2 2v14" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Valores das Cartas
                        </h2>
                    </div>

                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                            gap: 'var(--space-4)'
                        }}
                    >
                        {CARD_VALUES.map((item) => (
                            <div
                                key={item.badge}
                                style={{
                                    backgroundColor: 'var(--bg-surface-subtle)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: 'var(--radius-md)',
                                    padding: 'var(--space-5)'
                                }}
                            >
                                <span className="pill pill-brand tabular-nums" style={{ marginBottom: 'var(--space-3)' }}>
                                    {item.badge}
                                </span>
                                <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                                    {item.title}
                                </h3>
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                                    {item.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Seção 3: Ciclo da Rodada */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-8)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Ciclo da Rodada
                        </h2>
                    </div>

                    <ol style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                        {ROUND_STEPS.map((step, index) => (
                            <li
                                key={step.title}
                                style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 'var(--space-4)',
                                    paddingBottom: index < ROUND_STEPS.length - 1 ? 'var(--space-4)' : 0,
                                    borderBottom: index < ROUND_STEPS.length - 1 ? '1px solid var(--border-subtle)' : 'none'
                                }}
                            >
                                <span
                                    className="tabular-nums"
                                    style={{
                                        width: '28px',
                                        height: '28px',
                                        borderRadius: '9999px',
                                        backgroundColor: 'var(--color-primary-soft)',
                                        color: 'var(--color-primary-soft-fg)',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontWeight: 800,
                                        fontSize: 'var(--text-xs)',
                                        flexShrink: 0,
                                        marginTop: '2px'
                                    }}
                                >
                                    {index + 1}
                                </span>
                                <div>
                                    <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                                        {step.title}
                                    </h3>
                                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                                        {step.detail}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </section>

                {/* CTA Banner */}
                <section
                    className="banner-brand"
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 'var(--space-6)'
                    }}
                >
                    <div>
                        <p style={{ fontSize: 'var(--text-xs)', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-on-brand-muted)', marginBottom: '6px' }}>
                            PRONTO PARA A MESA
                        </p>
                        <h2 style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, color: 'var(--text-on-brand)', marginBottom: '4px' }}>
                            Coloque sua estratégia em prática.
                        </h2>
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-on-brand-muted)' }}>
                            {estaAutenticado
                                ? 'Escolha uma sala ativa no lobby e entre na próxima rodada.'
                                : 'Crie sua conta gratuita e comece com R$ 1.000 em fichas virtuais.'}
                        </p>
                    </div>

                    <Link href={estaAutenticado ? '/lobby' : '/cadastro'} className="btn btn-white btn-lg">
                        {estaAutenticado ? 'Ir para o Lobby' : 'Criar conta e jogar'}
                    </Link>
                </section>
            </main>

            <AppFooter />
        </div>
    );
}
