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
        title: 'Ás (Soft / Hard)',
        description: 'Vale 11 ou 1 automaticamente. Quando pode valer 11 sem estourar, a mesa exibe a mão Soft (ex.: 7 / 17).'
    }
];

const PLAYER_ACTIONS = [
    {
        keyHint: 'H',
        title: 'Pedir carta (Hit)',
        badgeClass: 'pill-brand',
        detail: 'Compra mais 1 carta para se aproximar de 21. Ao cravar 21 exato, seu turno encerra automaticamente; passar de 21 é Estouro (Bust).'
    },
    {
        keyHint: 'S',
        title: 'Parar (Stand)',
        badgeClass: 'pill-neutral',
        detail: 'Mantém a soma atual das cartas e passa a vez para o próximo jogador ou para o Dealer.'
    },
    {
        keyHint: 'D',
        title: 'Dobrar (Double Down)',
        badgeClass: 'pill-lavender',
        detail: 'Disponível nas 2 primeiras cartas quando há saldo suficiente: dobra a aposta na mesa, compra exatamente 1 carta e encerra o turno.'
    }
];

const ROUND_STEPS = [
    {
        title: 'Fase de Apostas (15s)',
        detail: 'Clique nas fichas (10, 25, 50, 100, 500) para ir somando o valor ou digite diretamente no campo numérico (mínimo R$ 10,00). Use Desfazer, Limpar, Repetir, 2× ou Máx. Assim que todos na mesa confirmam, a rodada avança imediatamente.'
    },
    {
        title: 'Distribuição Inicial & Soma Automática',
        detail: 'Cada jogador recebe 2 cartas abertas e o Dealer recebe 1 carta aberta + 1 carta oculta (exibida como X + ?). A mesa calcula e exibe automaticamente a soma de cada mão em tempo real.'
    },
    {
        title: 'Turno dos Jogadores (20s por vez)',
        detail: 'Em ordem na mesa, escolha Pedir carta (H), Parar (S) ou Dobrar (D). Se alguém atingir 21 natural (Ás + carta de valor 10 nas 2 primeiras cartas), recebe o selo BJ 21 automaticamente.'
    },
    {
        title: 'Turno do Dealer (Crupiê)',
        detail: 'Após os jogadores, o Dealer revela a carta oculta. Se todos os jogadores já estouraram, ele encerra direto sem comprar extras; caso contrário, compra obrigatoriamente até 16 e para com 17 ou mais.'
    },
    {
        title: 'Apuração, Pagamentos & Nova Rodada',
        detail: 'O resultado aparece diretamente sobre a mesa (sem tampar as cartas). Você pode aguardar 5s ou clicar em "Nova rodada agora" para começar imediatamente.'
    }
];

const PAYOUT_ROWS = [
    {
        situation: 'Blackjack Natural (21 nas 2 primeiras cartas)',
        result: 'Paga 3:2 (2,5× o apostado)',
        detail: 'Vence inclusive se o Dealer fizer 21 com 3 ou mais cartas. Só empata contra outro Blackjack Natural.',
        tone: 'pill-lavender'
    },
    {
        situation: 'Vitória comum (pontuação maior ou Dealer estourou)',
        result: 'Paga 1:1 (2× o apostado)',
        detail: 'Exemplo: apostou R$ 50 → recebe R$ 100 de volta (+R$ 50 de lucro líquido).',
        tone: 'pill-success'
    },
    {
        situation: 'Empate (Push — mesma pontuação)',
        result: 'Aposta devolvida (1×)',
        detail: 'Nenhum valor é perdido nem ganho; a aposta retorna integralmente ao seu saldo.',
        tone: 'pill-warning'
    },
    {
        situation: 'Estourou (> 21) ou menor que o Dealer',
        result: 'Perde a aposta',
        detail: 'Se o jogador estourar primeiro, perde imediatamente mesmo que o Dealer estoure depois. Blackjack Natural do Dealer vence 21 de 3+ cartas.',
        tone: 'pill-danger'
    }
];

const COIN_PACKAGES = [
    {
        name: 'Pacote Bronze',
        cost: '1 Moeda 21',
        chips: '+250 fichas',
        bonus: 'Troca rápida para seguir jogando',
        highlight: false
    },
    {
        name: 'Pacote Prata',
        cost: '3 Moedas 21',
        chips: '+900 fichas',
        bonus: '+20% bônus em fichas (Mais escolhido)',
        highlight: true
    },
    {
        name: 'Pacote Ouro',
        cost: '5 Moedas 21',
        chips: '+1.800 fichas',
        bonus: '+44% bônus em fichas',
        highlight: false
    }
];

const ROOM_RULES = [
    {
        badge: '1 a 12',
        title: 'Limite de jogadores por sala',
        description: 'Ao criar uma mesa, o anfitrião escolhe a lotação máxima (até 12 jogadores). Quando cheia, novos entrantes ficam bloqueados até surgir uma vaga.'
    },
    {
        badge: '1 a 50 ou ∞',
        title: 'Limite configurável de rodadas',
        description: 'Crie mesas ilimitadas ou com número fixo de rodadas (1 a 50). Ao concluir a última mão, a sala exibe o desfecho final e encerra automaticamente.'
    },
    {
        badge: 'Minhas salas',
        title: 'Presença em tempo real',
        description: 'Na aba "Minhas salas" do Lobby, acompanhe todas as mesas que você abriu e veja quem está Jogando agora, Aguardando ou Ausente.'
    },
    {
        badge: '12 horas',
        title: 'Fechamento automático por inatividade',
        description: 'Salas que ficam 12 horas seguidas sem nenhuma movimentação são fechadas automaticamente para manter o Lobby sempre limpo e ativo.'
    }
];

export default function SobrePage() {
    const { estaAutenticado } = useAuth();

    return (
        <div className="page-shell">
            <AppHeader variant={estaAutenticado ? 'private' : 'public'} activeRoute="sobre" />

            <main className="container-narrow" style={{ flex: 1, paddingTop: 'var(--space-10)', paddingBottom: 'var(--space-16)' }}>
                <header style={{ marginBottom: 'var(--space-8)' }}>
                    <span className="pill pill-brand" style={{ marginBottom: 'var(--space-3)' }}>GUIA OFICIAL FIPP21</span>
                    <h1
                        style={{
                            fontSize: 'clamp(1.875rem, 3.5vw, 2.5rem)',
                            fontWeight: 800,
                            letterSpacing: '-0.025em',
                            color: 'var(--text-primary)',
                            marginBottom: 'var(--space-3)'
                        }}
                    >
                        Como jogar Blackjack e ganhar fichas
                    </h1>
                    <p style={{ fontSize: 'var(--text-base)', color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: '66ch' }}>
                        Tudo o que você precisa saber sobre os valores das cartas, o ciclo das rodadas, o botão Dobrar, o funcionamento das salas multiplayer e a economia de fichas com Moedas 21 e resgate gratuito a cada 12 horas.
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
                        O objetivo é alcançar uma soma maior que a do crupiê (Dealer){' '}
                        <strong style={{ color: 'var(--text-primary)' }}>sem ultrapassar 21 pontos</strong>.
                        Cada participante joga individualmente contra o Dealer — nunca contra os demais jogadores da mesa. Múltiplos jogadores podem vencer na mesma rodada.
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
                            Valores das Cartas &amp; Soma Automática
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

                {/* Seção 3: Ações na Mesa */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Ações Disponíveis no Seu Turno
                        </h2>
                    </div>

                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                            gap: 'var(--space-4)'
                        }}
                    >
                        {PLAYER_ACTIONS.map((action) => (
                            <div
                                key={action.keyHint}
                                style={{
                                    backgroundColor: 'var(--bg-surface-subtle)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: 'var(--radius-md)',
                                    padding: 'var(--space-5)'
                                }}
                            >
                                <span className={`pill ${action.badgeClass} tabular-nums`} style={{ marginBottom: 'var(--space-3)' }}>
                                    Tecla {action.keyHint}
                                </span>
                                <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                                    {action.title}
                                </h3>
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                                    {action.detail}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Seção 4: Ciclo da Rodada */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Ciclo Completo da Rodada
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

                {/* Seção 5: Tabela de Pagamentos */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 2v20" />
                                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Pagamentos Oficiais da Mesa
                        </h2>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {PAYOUT_ROWS.map((row) => (
                            <div
                                key={row.situation}
                                style={{
                                    backgroundColor: 'var(--bg-surface-subtle)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: 'var(--radius-md)',
                                    padding: 'var(--space-4) var(--space-5)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px'
                                }}
                            >
                                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)' }}>
                                    <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>
                                        {row.situation}
                                    </strong>
                                    <span className={`pill ${row.tone} tabular-nums`}>
                                        {row.result}
                                    </span>
                                </div>
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                                    {row.detail}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Seção 6: Lógica das Fichas, Moedas 21 & Resgate 12h */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-6)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="9" />
                                <circle cx="12" cy="12" r="4" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Como Funciona a Lógica das Fichas &amp; Moedas 21
                        </h2>
                    </div>

                    <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65, fontSize: 'var(--text-sm)', marginBottom: 'var(--space-5)' }}>
                        Todo jogador inicia com <strong style={{ color: 'var(--text-primary)' }}>1.000 fichas virtuais</strong> (aposta mínima de{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>R$ 10,00</strong> por rodada). Ficou com saldo baixo ou quer aumentar sua banca? A plataforma oferece duas formas integradas de conseguir mais fichas na aba{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>Fichas</strong>:
                    </p>

                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                            gap: 'var(--space-4)',
                            marginBottom: 'var(--space-5)'
                        }}
                    >
                        <div
                            style={{
                                backgroundColor: 'var(--bg-surface-subtle)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: 'var(--radius-md)',
                                padding: 'var(--space-5)'
                            }}
                        >
                            <span className="pill pill-lavender" style={{ marginBottom: 'var(--space-3)' }}>
                                +1 MOEDA A CADA 21
                            </span>
                            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                                Moedas 21 (Recompensa por Desempenho)
                            </h3>
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                                Toda vez que você termina uma rodada com <strong style={{ color: 'var(--text-primary)' }}>exatamente 21 pontos</strong> (seja Blackjack Natural com 2 cartas ou 21 com 3+ cartas), você ganha automaticamente{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>+1 Moeda 21</strong> (1 por rodada) para acumular e trocar por pacotes de fichas.
                            </p>
                        </div>

                        <div
                            style={{
                                backgroundColor: 'var(--bg-surface-subtle)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: 'var(--radius-md)',
                                padding: 'var(--space-5)'
                            }}
                        >
                            <span className="pill pill-success tabular-nums" style={{ marginBottom: 'var(--space-3)' }}>
                                +400 FICHAS / 12H
                            </span>
                            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                                Resgate Gratuito a Cada 12 Horas
                            </h3>
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                                A cada <strong style={{ color: 'var(--text-primary)' }}>12 horas</strong>, você pode resgatar{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>+400 fichas grátis</strong> acompanhando o contador regressivo ao vivo (<span className="tabular-nums">HH:MM:SS</span>). Se resgatar sentado em uma mesa, as fichas caem na hora na mesa e destravam novas apostas imediatamente.
                            </p>
                        </div>
                    </div>

                    <h3 style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 'var(--space-3)' }}>
                        Pacotes de Troca com Moedas 21 (Loja 21)
                    </h3>
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                            gap: 'var(--space-4)'
                        }}
                    >
                        {COIN_PACKAGES.map((pkg) => (
                            <div
                                key={pkg.name}
                                style={{
                                    backgroundColor: 'var(--bg-surface-subtle)',
                                    border: pkg.highlight
                                        ? '1px solid var(--color-primary)'
                                        : '1px solid var(--border-subtle)',
                                    borderRadius: 'var(--radius-md)',
                                    padding: 'var(--space-5)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)' }}>
                                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-primary)' }}>
                                        {pkg.name}
                                    </span>
                                    <span className={`pill ${pkg.highlight ? 'pill-brand' : 'pill-neutral'} tabular-nums`}>
                                        {pkg.cost}
                                    </span>
                                </div>
                                <strong className="tabular-nums" style={{ fontSize: 'var(--text-xl)', fontWeight: 800, color: 'var(--text-primary)' }}>
                                    {pkg.chips}
                                </strong>
                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                                    {pkg.bonus}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Seção 7: Regras das Salas & Multiplayer */}
                <section className="surface-card" style={{ padding: 'var(--space-8)', marginBottom: 'var(--space-8)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-5)' }}>
                        <div className="feature-icon-box" style={{ marginBottom: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                            </svg>
                        </div>
                        <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)' }}>
                            Salas Multiplayer &amp; Limites
                        </h2>
                    </div>

                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                            gap: 'var(--space-4)'
                        }}
                    >
                        {ROOM_RULES.map((rule) => (
                            <div
                                key={rule.title}
                                style={{
                                    backgroundColor: 'var(--bg-surface-subtle)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: 'var(--radius-md)',
                                    padding: 'var(--space-5)'
                                }}
                            >
                                <span className="pill pill-brand tabular-nums" style={{ marginBottom: 'var(--space-3)' }}>
                                    {rule.badge}
                                </span>
                                <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                                    {rule.title}
                                </h3>
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                                    {rule.description}
                                </p>
                            </div>
                        ))}
                    </div>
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
                                ? 'Escolha uma sala ativa no lobby ou confira suas Moedas 21 e resgate grátis na página de Fichas.'
                                : 'Crie sua conta gratuita e comece com 1.000 fichas virtuais + resgate grátis a cada 12h.'}
                        </p>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
                        {estaAutenticado && (
                            <Link href="/fichas" className="btn btn-secondary btn-lg">
                                Ir para Fichas
                            </Link>
                        )}
                        <Link href={estaAutenticado ? '/lobby' : '/cadastro'} className="btn btn-white btn-lg">
                            {estaAutenticado ? 'Ir para o Lobby' : 'Criar conta e jogar'}
                        </Link>
                    </div>
                </section>
            </main>

            <AppFooter />
        </div>
    );
}
