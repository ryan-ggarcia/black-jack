'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import AppHeader from '../../components/AppHeader';
import AppFooter from '../../components/AppFooter';

export default function LobbyPage() {
    const { usuario, token, estaAutenticado, carregando } = useAuth();
    const router = useRouter();

    const [salas, setSalas] = useState([]);
    const [buscando, setBuscando] = useState(true);
    const [filtro, setFiltro] = useState('todas');
    const [modalCriarAberto, setModalCriarAberto] = useState(false);
    const [nomeNovaSala, setNomeNovaSala] = useState('');
    const [criando, setCriando] = useState(false);
    const [codigoEntrada, setCodigoEntrada] = useState('');
    const [erro, setErro] = useState('');

    const carregarSalas = useCallback(async () => {
        if (!token) return;
        setBuscando(true);
        try {
            const res = await fetch('http://localhost:5000/api/salas', {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            if (res.ok) {
                setSalas(data.salas || []);
            }
        } catch (err) {
            console.error('Erro ao listar salas:', err);
        } finally {
            setBuscando(false);
        }
    }, [token]);

    useEffect(() => {
        if (!carregando && !estaAutenticado) {
            router.push('/login');
            return;
        }

        if (token) {
            carregarSalas();
        }
    }, [carregando, estaAutenticado, token, router, carregarSalas]);

    useEffect(() => {
        if (!modalCriarAberto) return;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setModalCriarAberto(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [modalCriarAberto]);

    const handleCriarSala = async (e) => {
        e.preventDefault();
        if (!nomeNovaSala.trim()) return;

        setCriando(true);
        setErro('');
        try {
            const res = await fetch('http://localhost:5000/api/salas', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ nome: nomeNovaSala.trim() })
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.mensagem || 'Falha ao criar sala.');
            }

            setModalCriarAberto(false);
            setNomeNovaSala('');
            router.push(`/mesa/${data.sala.id}`);
        } catch (err) {
            setErro(err.message);
        } finally {
            setCriando(false);
        }
    };

    const handleEntrarPorCodigo = async (e) => {
        e.preventDefault();
        const idLimpo = codigoEntrada.trim();
        if (!idLimpo) return;

        setErro('');
        try {
            const res = await fetch(`http://localhost:5000/api/salas/${idLimpo}/entrar`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.mensagem || 'Sala não encontrada.');
            }

            router.push(`/mesa/${idLimpo}`);
        } catch (err) {
            setErro(err.message);
        }
    };

    if (carregando || !estaAutenticado) {
        return (
            <div className="page-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    Carregando dados da sessão...
                </p>
            </div>
        );
    }

    const salasComJogadores = salas.filter((s) => Number(s.totalJogadores) > 0);
    const salasFiltradas = filtro === 'com_jogadores' ? salasComJogadores : salas;

    return (
        <div className="page-shell">
            <AppHeader variant="private" activeRoute="lobby" />

            <main className="lobby-main">
                <div className="container-main">
                    {/* Saudação + Status */}
                    <div className="lobby-header-row">
                        <div>
                            <h1
                                style={{
                                    fontSize: 'clamp(1.625rem, 3vw, 2.125rem)',
                                    fontWeight: 800,
                                    letterSpacing: '-0.025em',
                                    color: 'var(--text-primary)',
                                    marginBottom: '4px'
                                }}
                            >
                                Bom jogo, {usuario?.nome}.
                            </h1>
                            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                                Escolha uma mesa disponível para jogar ou crie sua própria sala privada.
                            </p>
                        </div>

                        <span className="pill pill-success tabular-nums">
                            <span className="status-dot" aria-hidden="true" />
                            {salas.length} {salas.length === 1 ? 'sala ativa' : 'salas ativas'}
                        </span>
                    </div>

                    {/* Banner Principal Royal Cobalt */}
                    <section className="banner-brand lobby-banner" aria-label="Criar nova mesa">
                        <div>
                            <p
                                style={{
                                    fontSize: 'var(--text-xs)',
                                    fontWeight: 800,
                                    letterSpacing: '0.08em',
                                    textTransform: 'uppercase',
                                    color: 'var(--text-on-brand-muted)',
                                    marginBottom: '6px'
                                }}
                            >
                                PRONTO PARA JOGAR
                            </p>
                            <h2
                                style={{
                                    fontSize: 'clamp(1.375rem, 2.5vw, 1.875rem)',
                                    fontWeight: 800,
                                    color: 'var(--text-on-brand)',
                                    marginBottom: '6px'
                                }}
                            >
                                Sua mesa está esperando.
                            </h2>
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-on-brand-muted)', maxWidth: '54ch' }}>
                                Entre em uma sala aberta ou abra uma nova mesa para convidar seus amigos para a próxima rodada.
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={() => setModalCriarAberto(true)}
                            className="btn btn-white btn-lg"
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M5 12h14" />
                                <path d="M12 5v14" />
                            </svg>
                            <span>Criar nova sala</span>
                        </button>
                    </section>

                    {erro && (
                        <div className="alert-error" role="alert" style={{ marginBottom: 'var(--space-6)' }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                                <circle cx="12" cy="12" r="10" />
                                <path d="M12 8v4" />
                                <path d="M12 16h.01" />
                            </svg>
                            <span>{erro}</span>
                        </div>
                    )}

                    {/* Barra Utilitária: Filtros e Entrada por ID */}
                    <div className="lobby-toolbar">
                        <div className="lobby-filter-group" role="group" aria-label="Filtrar mesas">
                            <button
                                type="button"
                                onClick={() => setFiltro('todas')}
                                className={`filter-pill tabular-nums ${filtro === 'todas' ? 'filter-pill-active' : ''}`}
                                aria-pressed={filtro === 'todas'}
                            >
                                Todas as salas ({salas.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setFiltro('com_jogadores')}
                                className={`filter-pill tabular-nums ${filtro === 'com_jogadores' ? 'filter-pill-active' : ''}`}
                                aria-pressed={filtro === 'com_jogadores'}
                            >
                                Com jogadores ({salasComJogadores.length})
                            </button>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                            <form onSubmit={handleEntrarPorCodigo} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                <label htmlFor="codigo-sala-input" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0, 0, 0, 0)' }}>
                                    Entrar pelo ID da mesa
                                </label>
                                <input
                                    id="codigo-sala-input"
                                    type="number"
                                    min="1"
                                    placeholder="ID da mesa..."
                                    value={codigoEntrada}
                                    onChange={(e) => setCodigoEntrada(e.target.value)}
                                    className="field-input tabular-nums"
                                    style={{ width: '140px', minHeight: '40px', padding: '8px 12px', fontSize: 'var(--text-sm)' }}
                                />
                                <button type="submit" className="btn btn-secondary btn-sm">
                                    Entrar
                                </button>
                            </form>

                            <button
                                type="button"
                                onClick={carregarSalas}
                                disabled={buscando}
                                className="btn btn-secondary btn-sm"
                                aria-label="Atualizar lista de salas"
                                title="Atualizar salas"
                            >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                                    <path d="M21 3v5h-5" />
                                </svg>
                                <span className="hide-mobile">Atualizar</span>
                            </button>
                        </div>
                    </div>

                    {/* Grade de Salas */}
                    {buscando ? (
                        <div className="surface-card" style={{ textAlign: 'center', padding: 'var(--space-12) var(--space-6)', color: 'var(--text-secondary)' }}>
                            Buscando salas disponíveis...
                        </div>
                    ) : salasFiltradas.length === 0 ? (
                        <div className="surface-card" style={{ textAlign: 'center', padding: 'var(--space-12) var(--space-6)' }}>
                            <div
                                className="feature-icon-box"
                                style={{ margin: '0 auto var(--space-4)' }}
                            >
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="4" y="4" width="12" height="16" rx="2" />
                                    <path d="M8 2h10a2 2 0 0 1 2 2v14" />
                                </svg>
                            </div>
                            <h3 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 'var(--space-2)' }}>
                                {salas.length === 0 ? 'Nenhuma mesa aberta no momento' : 'Nenhuma sala com jogadores ativos'}
                            </h3>
                            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: 'var(--space-6)' }}>
                                {salas.length === 0
                                    ? 'Abra uma nova mesa agora e convide outros participantes.'
                                    : 'Veja todas as salas disponíveis ou crie uma nova mesa.'}
                            </p>
                            {salas.length === 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setModalCriarAberto(true)}
                                    className="btn btn-primary"
                                >
                                    Abrir mesa agora
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setFiltro('todas')}
                                    className="btn btn-secondary"
                                >
                                    Mostrar todas as salas
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="rooms-grid">
                            {salasFiltradas.map((sala) => {
                                const totalAtivos = Number(sala.totalJogadores) || 0;
                                const temJogadores = totalAtivos > 0;

                                return (
                                    <article key={sala.id} className="surface-card surface-card-interactive room-card">
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-4)' }}>
                                                <span className="pill pill-brand tabular-nums">
                                                    Mesa #{sala.id}
                                                </span>
                                                <span className={`pill ${temJogadores ? 'pill-success' : 'pill-neutral'}`}>
                                                    <span className="status-dot" aria-hidden="true" />
                                                    {temJogadores ? 'Em jogo' : 'Aberta'}
                                                </span>
                                            </div>

                                            <h3
                                                style={{
                                                    fontSize: 'var(--text-lg)',
                                                    fontWeight: 700,
                                                    color: 'var(--text-primary)',
                                                    marginBottom: '6px'
                                                }}
                                            >
                                                {sala.nome}
                                            </h3>

                                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginBottom: 'var(--space-4)' }}>
                                                Criada por <strong style={{ color: 'var(--text-primary)' }}>{sala.criadorNome}</strong>
                                            </p>

                                            <div
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    paddingTop: 'var(--space-3)',
                                                    borderTop: '1px solid var(--border-subtle)',
                                                    fontSize: 'var(--text-xs)',
                                                    color: 'var(--text-muted)'
                                                }}
                                            >
                                                <span>Jogadores ativos</span>
                                                <strong className="tabular-nums" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>
                                                    {totalAtivos}
                                                </strong>
                                            </div>
                                        </div>

                                        <Link
                                            href={`/mesa/${sala.id}`}
                                            className={`btn btn-full ${temJogadores ? 'btn-primary' : 'btn-soft'}`}
                                        >
                                            <span>Entrar na sala</span>
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M5 12h14" />
                                                <path d="m12 5 7 7-7 7" />
                                            </svg>
                                        </Link>
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </div>
            </main>

            <AppFooter />

            {/* Modal para Criar Nova Sala */}
            {modalCriarAberto && (
                <div
                    className="modal-backdrop"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            setModalCriarAberto(false);
                        }
                    }}
                >
                    <div
                        className="modal-card"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="modal-criar-sala-titulo"
                    >
                        <h3
                            id="modal-criar-sala-titulo"
                            style={{
                                fontSize: 'var(--text-2xl)',
                                fontWeight: 800,
                                color: 'var(--text-primary)',
                                marginBottom: '6px'
                            }}
                        >
                            Criar nova mesa
                        </h3>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: 'var(--space-6)' }}>
                            Defina o nome da sua sala de Blackjack para começar a rodada.
                        </p>

                        <form onSubmit={handleCriarSala} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                            <div className="field-group">
                                <label htmlFor="nova-sala-nome" className="field-label">
                                    Nome da mesa
                                </label>
                                <input
                                    id="nova-sala-nome"
                                    type="text"
                                    required
                                    autoFocus
                                    placeholder="Ex: Azul 01"
                                    value={nomeNovaSala}
                                    onChange={(e) => setNomeNovaSala(e.target.value)}
                                    className="field-input"
                                />
                            </div>

                            <div style={{ display: 'flex', gap: 'var(--space-3)', justifyContent: 'flex-end', marginTop: 'var(--space-2)' }}>
                                <button
                                    type="button"
                                    onClick={() => setModalCriarAberto(false)}
                                    className="btn btn-secondary"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={criando}
                                    className="btn btn-primary"
                                >
                                    {criando ? 'Criando...' : 'Abrir mesa'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
