'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';

export default function SobrePage() {
    const { estaAutenticado } = useAuth();

    return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            {/* Header */}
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
                <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '8px',
                        background: 'linear-gradient(135deg, #e6b84a 0%, #b8860b 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: '900',
                        color: '#090e12',
                        fontSize: '18px'
                    }}>
                        21
                    </div>
                    <span className="font-casino" style={{ fontSize: '22px', fontWeight: '800', color: '#fff' }}>
                        FIPP<span style={{ color: 'var(--gold-primary)' }}>21</span>
                    </span>
                </Link>

                <nav style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <Link href="/" style={{ color: 'var(--text-muted)', fontWeight: '500' }}>
                        Início
                    </Link>
                    {estaAutenticado ? (
                        <Link href="/lobby" className="btn-gold">
                            Lobby de Mesas
                        </Link>
                    ) : (
                        <Link href="/login" className="btn-gold">
                            Acessar Conta
                        </Link>
                    )}
                </nav>
            </header>

            {/* Conteúdo Institucional */}
            <main style={{ maxWidth: '960px', margin: '0 auto', padding: '60px 24px', flex: 1 }}>
                <div style={{ textAlign: 'center', marginBottom: '48px' }}>
                    <h1 className="font-casino" style={{ fontSize: '36px', fontWeight: '900', color: '#fff', marginBottom: '16px' }}>
                        Regras do Jogo & Sobre a Plataforma
                    </h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '18px' }}>
                        Entenda o funcionamento, valores das cartas, probabilidades e regras oficiais do Blackjack FIPP21.
                    </p>
                </div>

                {/* Seção 1: O Objetivo */}
                <div className="glass-panel" style={{ padding: '36px', marginBottom: '32px' }}>
                    <h2 style={{ fontSize: '22px', fontWeight: '700', color: 'var(--gold-primary)', marginBottom: '16px' }}>
                        🎯 Objetivo do 21 (Blackjack)
                    </h2>
                    <p style={{ color: '#cbd5e1', lineHeight: 1.7, fontSize: '15px' }}>
                        O objetivo do jogo é obter uma pontuação maior do que a do dealer (crupiê) <strong>sem ultrapassar 21 pontos</strong>.
                        Cada participante compete individualmente e exclusivamente contra a mesa do dealer, e nunca contra outros participantes sentados na mesa.
                    </p>
                </div>

                {/* Seção 2: Valores das Cartas */}
                <div className="glass-panel" style={{ padding: '36px', marginBottom: '32px' }}>
                    <h2 style={{ fontSize: '22px', fontWeight: '700', color: 'var(--gold-primary)', marginBottom: '20px' }}>
                        🃏 Valores das Cartas
                    </h2>
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                        gap: '20px'
                    }}>
                        <div style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '20px', borderRadius: '12px' }}>
                            <div style={{ fontWeight: '700', color: '#fff', fontSize: '16px', marginBottom: '6px' }}>Cartas Numéricas (2 a 10)</div>
                            <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Possuem exatamente o seu valor nominal indicado na carta.</p>
                        </div>
                        <div style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '20px', borderRadius: '12px' }}>
                            <div style={{ fontWeight: '700', color: '#fff', fontSize: '16px', marginBottom: '6px' }}>Figuras (Valete, Dama, Rei)</div>
                            <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Valem sempre <strong>10 pontos</strong> cada uma (J, Q, K).</p>
                        </div>
                        <div style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '20px', borderRadius: '12px' }}>
                            <div style={{ fontWeight: '700', color: '#fff', fontSize: '16px', marginBottom: '6px' }}>Ás (Ace)</div>
                            <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Vale <strong>11 pontos</strong> ou <strong>1 ponto</strong>, adaptando-se automaticamente para o melhor resultado do jogador sem estourar.</p>
                        </div>
                    </div>
                </div>

                {/* Seção 3: Ciclo da Rodada */}
                <div className="glass-panel" style={{ padding: '36px', marginBottom: '32px' }}>
                    <h2 style={{ fontSize: '22px', fontWeight: '700', color: 'var(--gold-primary)', marginBottom: '20px' }}>
                        ⚙️ Mecânica do Jogo Passo a Passo
                    </h2>
                    <ol style={{ paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '18px', color: '#cbd5e1', fontSize: '15px', lineHeight: 1.6 }}>
                        <li>
                            <strong style={{ color: '#fff' }}>Fase de Apostas:</strong> Todos os participantes da mesa colocam suas apostas individuais antes de as cartas serem tiradas do baralho.
                        </li>
                        <li>
                            <strong style={{ color: '#fff' }}>Distribuição Inicial:</strong> Cada jogador recebe 2 cartas viradas para cima. O dealer recebe 1 carta virada para cima e 1 carta virada para baixo (oculta).
                        </li>
                        <li>
                            <strong style={{ color: '#fff' }}>Turno dos Jogadores:</strong> Em sequência definida pela ordem na mesa, cada jogador decide suas ações:
                            <ul style={{ paddingLeft: '20px', marginTop: '8px' }}>
                                <li><strong>Pedir Carta (Hit):</strong> Solicita uma nova carta do baralho. Se a soma ultrapassar 21, o jogador <em>estoura (bust)</em> e perde a aposta imediatamente.</li>
                                <li><strong>Parar (Stand):</strong> Mantém a soma atual e transfere o turno para o próximo jogador.</li>
                            </ul>
                        </li>
                        <li>
                            <strong style={{ color: '#fff' }}>Turno Automático do Dealer:</strong> O dealer revela sua carta oculta e segue regras fixas matemáticas: deve pedir carta até somar 17 ou mais, e parar imediatamente a partir de 17 pontos.
                        </li>
                        <li>
                            <strong style={{ color: '#fff' }}>Resolução e Pagamentos:</strong> Os pontos são apurados individualmente. Se o jogador tiver um <em>Blackjack Natural</em> (21 pontos com as 2 primeiras cartas), recebe pagamento especial de <strong>3:2</strong>. Vitórias normais pagam <strong>1:1</strong>, e empate (<em>Push</em>) devolve o valor apostado.
                        </li>
                    </ol>
                </div>

                {/* Chamada para Ação */}
                <div style={{ textAlign: 'center', marginTop: '48px' }}>
                    <Link href="/cadastro" className="btn-gold" style={{ padding: '16px 40px', fontSize: '18px' }}>
                        Entrar na Mesa e Jogar Agora &rarr;
                    </Link>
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
                <p>FIPP21 &bull; Projeto Fullstack de 21 &bull; Regras Oficiais de Blackjack</p>
            </footer>
        </div>
    );
}
