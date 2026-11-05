'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from './context/AuthContext';

export default function Home() {
    const { estaAutenticado, usuario } = useAuth();

    return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            {/* Header / Navbar */}
            <header style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '20px 48px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                background: 'rgba(9, 14, 18, 0.85)',
                backdropFilter: 'blur(10px)',
                position: 'sticky',
                top: 0,
                zIndex: 50
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '10px',
                        background: 'linear-gradient(135deg, #e6b84a 0%, #b8860b 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: '900',
                        color: '#090e12',
                        fontSize: '20px'
                    }}>
                        21
                    </div>
                    <span className="font-casino" style={{ fontSize: '24px', fontWeight: '800', color: '#fff' }}>
                        FIPP<span style={{ color: 'var(--gold-primary)' }}>21</span>
                    </span>
                </div>

                <nav style={{ display: 'flex', alignItems: 'center', gap: '32px' }}>
                    <Link href="/sobre" style={{ color: 'var(--text-muted)', fontWeight: '500', transition: 'color 0.2s' }}>
                        Regras & Sobre
                    </Link>
                    {estaAutenticado ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                            <span style={{ color: 'var(--gold-primary)', fontWeight: '600' }}>
                                Olá, {usuario?.nome}
                            </span>
                            <Link href="/lobby" className="btn-gold">
                                Ir para o Lobby
                            </Link>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                            <Link href="/login" className="btn-secondary">
                                Entrar
                            </Link>
                            <Link href="/cadastro" className="btn-gold">
                                Cadastrar-se
                            </Link>
                        </div>
                    )}
                </nav>
            </header>

            {/* Hero Section */}
            <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 24px', textAlign: 'center' }}>
                <div style={{
                    display: 'inline-block',
                    padding: '8px 20px',
                    borderRadius: '50px',
                    background: 'rgba(230, 184, 74, 0.1)',
                    border: '1px solid var(--gold-border)',
                    color: 'var(--gold-primary)',
                    fontSize: '14px',
                    fontWeight: '700',
                    marginBottom: '28px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em'
                }}>
                    A Experiência Definitiva de 21 Multiplayer
                </div>

                <h1 className="font-casino" style={{ fontSize: 'clamp(2.5rem, 6vw, 4.5rem)', fontWeight: '900', lineHeight: 1.1, maxWidth: '900px', marginBottom: '24px' }}>
                    Desafie a Mesa. Supere o Crupiê.<br />
                    <span style={{
                        background: 'linear-gradient(135deg, #f5d77f 0%, #e6b84a 50%, #b8860b 100%)',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent'
                    }}>
                        Alcance os 21 Pontos.
                    </span>
                </h1>

                <p style={{ fontSize: '18px', color: 'var(--text-muted)', maxWidth: '640px', lineHeight: 1.6, marginBottom: '40px' }}>
                    Participe de salas de Blackjack em tempo real com amigos e outros jogadores.
                    Tome decisões estratégicas de <strong style={{ color: '#fff' }}>Hit</strong> e <strong style={{ color: '#fff' }}>Stand</strong> com regras fiéis de cassino e receba pagamentos 3:2 no Blackjack natural.
                </p>

                <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '64px' }}>
                    {estaAutenticado ? (
                        <Link href="/lobby" className="btn-gold" style={{ padding: '16px 36px', fontSize: '18px' }}>
                            Acessar o Lobby de Mesas &rarr;
                        </Link>
                    ) : (
                        <>
                            <Link href="/cadastro" className="btn-gold" style={{ padding: '16px 36px', fontSize: '18px' }}>
                                Começar a Jogar com R$ 1.000 &rarr;
                            </Link>
                            <Link href="/sobre" className="btn-secondary" style={{ padding: '16px 32px', fontSize: '18px' }}>
                                Conhecer as Regras
                            </Link>
                        </>
                    )}
                </div>

                {/* Cards de Recursos / Destaques */}
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                    gap: '24px',
                    maxWidth: '1100px',
                    width: '100%',
                    textAlign: 'left'
                }}>
                    <div className="glass-panel" style={{ padding: '32px' }}>
                        <div style={{ fontSize: '32px', marginBottom: '16px' }}>♠️</div>
                        <h3 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '8px', color: '#fff' }}>Multiplayer em Tempo Real</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.6 }}>
                            Ações sincronizadas instantaneamente via WebSockets. Acompanhe as apostas e jogadas de todos os participantes na mesa.
                        </p>
                    </div>

                    <div className="glass-panel" style={{ padding: '32px' }}>
                        <div style={{ fontSize: '32px', marginBottom: '16px' }}>💰</div>
                        <h3 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '8px', color: '#fff' }}>Banca Inicial Garantida</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.6 }}>
                            Todo novo participante recebe saldo virtual de R$ 1.000 ao entrar na mesa. Apostas a partir de R$ 10 por rodada.
                        </p>
                    </div>

                    <div className="glass-panel" style={{ padding: '32px' }}>
                        <div style={{ fontSize: '32px', marginBottom: '16px' }}>🃏</div>
                        <h3 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '8px', color: '#fff' }}>Crupiê Autêntico</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.6 }}>
                            O dealer joga rigorosamente pelas regras oficiais: compra obrigatoriamente até 16 pontos e para com 17 ou mais.
                        </p>
                    </div>
                </div>
            </main>

            {/* Footer */}
            <footer style={{
                padding: '30px 48px',
                textAlign: 'center',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                color: 'var(--text-muted)',
                fontSize: '14px'
            }}>
                <p>FIPP21 &bull; Projeto de Blackjack Multiplayer &bull; Desenvolvido com Node.js, Express, Socket.IO e Next.js</p>
            </footer>
        </div>
    );
}
