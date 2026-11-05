'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';

export default function LobbyPage() {
    const { usuario, token, estaAutenticado, carregando, logout } = useAuth();
    const router = useRouter();

    const [salas, setSalas] = useState([]);
    const [buscando, setBuscando] = useState(true);
    const [modalCriarAberto, setModalCriarAberto] = useState(false);
    const [nomeNovaSala, setNomeNovaSala] = useState('');
    const [criando, setCriando] = useState(false);
    const [codigoEntrada, setCodigoEntrada] = useState('');
    const [erro, setErro] = useState('');

    useEffect(() => {
        if (!carregando && !estaAutenticado) {
            router.push('/login');
            return;
        }

        if (token) {
            carregarSalas();
        }
    }, [carregando, estaAutenticado, token]);

    const carregarSalas = async () => {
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
    };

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
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: 'var(--text-muted)' }}>Carregando dados da sessão...</p>
            </div>
        );
    }

    return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            {/* Header do Lobby */}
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
                        FIPP<span style={{ color: 'var(--gold-primary)' }}>21</span> LOBBY
                    </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: '700', color: '#fff', fontSize: '15px' }}>{usuario?.nome}</div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{usuario?.email}</div>
                    </div>
                    <button onClick={logout} className="btn-secondary" style={{ padding: '8px 16px', fontSize: '13px' }}>
                        Sair
                    </button>
                </div>
            </header>

            {/* Painel Central do Lobby */}
            <main style={{ maxWidth: '1100px', margin: '0 auto', width: '100%', padding: '40px 24px', flex: 1 }}>
                {erro && (
                    <div style={{
                        padding: '14px 20px',
                        borderRadius: '8px',
                        background: 'rgba(239, 68, 68, 0.15)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#f87171',
                        fontSize: '14px',
                        marginBottom: '24px'
                    }}>
                        {erro}
                    </div>
                )}

                {/* Barra de Ações: Criar Sala e Entrar por Código */}
                <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '20px',
                    marginBottom: '36px'
                }}>
                    <div>
                        <h1 className="font-casino" style={{ fontSize: '28px', fontWeight: '800', color: '#fff' }}>
                            Mesas Disponíveis
                        </h1>
                        <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
                            Escolha uma mesa aberta para jogar ou crie a sua própria sala
                        </p>
                    </div>

                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                        <form onSubmit={handleEntrarPorCodigo} style={{ display: 'flex', gap: '8px' }}>
                            <input
                                type="number"
                                placeholder="ID da Mesa..."
                                value={codigoEntrada}
                                onChange={(e) => setCodigoEntrada(e.target.value)}
                                style={{
                                    padding: '10px 14px',
                                    borderRadius: '8px',
                                    background: 'rgba(15, 23, 42, 0.6)',
                                    border: '1px solid rgba(255, 255, 255, 0.12)',
                                    color: '#fff',
                                    fontSize: '14px',
                                    width: '130px'
                                }}
                            />
                            <button type="submit" className="btn-secondary" style={{ padding: '10px 16px', fontSize: '14px' }}>
                                Entrar
                            </button>
                        </form>

                        <button onClick={() => setModalCriarAberto(true)} className="btn-gold" style={{ fontSize: '14px' }}>
                            + Criar Nova Sala
                        </button>
                    </div>
                </div>

                {/* Grade de Salas */}
                {buscando ? (
                    <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
                        Buscando salas disponíveis no cassino...
                    </div>
                ) : salas.length === 0 ? (
                    <div className="glass-panel" style={{ textAlign: 'center', padding: '60px 24px' }}>
                        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🎰</div>
                        <h3 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '8px', color: '#fff' }}>
                            Nenhuma mesa aberta no momento
                        </h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '24px' }}>
                            Seja o pioneiro e abra uma nova mesa para convidar seus amigos!
                        </p>
                        <button onClick={() => setModalCriarAberto(true)} className="btn-gold">
                            + Abrir Mesa Agora
                        </button>
                    </div>
                ) : (
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
                        gap: '24px'
                    }}>
                        {salas.map((sala) => (
                            <div key={sala.id} className="glass-gold-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                                        <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#fff' }}>
                                            {sala.nome}
                                        </h3>
                                        <span style={{
                                            padding: '4px 10px',
                                            borderRadius: '20px',
                                            background: 'rgba(230, 184, 74, 0.15)',
                                            color: 'var(--gold-primary)',
                                            fontSize: '12px',
                                            fontWeight: '700'
                                        }}>
                                            Mesa #{sala.id}
                                        </span>
                                    </div>

                                    <div style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '6px' }}>
                                        Criada por: <strong style={{ color: '#fff' }}>{sala.criadorNome}</strong>
                                    </div>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '20px' }}>
                                        Jogadores na mesa: <strong style={{ color: 'var(--gold-primary)' }}>{sala.totalJogadores} ativo(s)</strong>
                                    </div>
                                </div>

                                <Link
                                    href={`/mesa/${sala.id}`}
                                    className="btn-gold"
                                    style={{ width: '100%', textAlign: 'center', padding: '12px', fontSize: '14px' }}
                                >
                                    Ocupar Cadeira na Mesa &rarr;
                                </Link>
                            </div>
                        ))}
                    </div>
                )}
            </main>

            {/* Modal para Criar Nova Sala */}
            {modalCriarAberto && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0, 0, 0, 0.75)',
                    backdropFilter: 'blur(8px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    zIndex: 100
                }}>
                    <div className="glass-gold-panel" style={{ width: '100%', maxWidth: '440px', padding: '32px' }}>
                        <h3 className="font-casino" style={{ fontSize: '22px', fontWeight: '800', color: '#fff', marginBottom: '8px' }}>
                            Criar Nova Mesa
                        </h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '24px' }}>
                            Defina o nome da sua mesa de Blackjack
                        </p>

                        <form onSubmit={handleCriarSala} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '8px' }}>
                                    NOME DA MESA
                                </label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    placeholder="Ex: Mesa VIP dos Campeões"
                                    value={nomeNovaSala}
                                    onChange={(e) => setNomeNovaSala(e.target.value)}
                                    style={{
                                        width: '100%',
                                        padding: '12px 16px',
                                        borderRadius: '8px',
                                        background: 'rgba(15, 23, 42, 0.6)',
                                        border: '1px solid rgba(255, 255, 255, 0.12)',
                                        color: '#fff',
                                        fontSize: '15px'
                                    }}
                                />
                            </div>

                            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '8px' }}>
                                <button
                                    type="button"
                                    onClick={() => setModalCriarAberto(false)}
                                    className="btn-secondary"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={criando}
                                    className="btn-gold"
                                >
                                    {criando ? 'Criando...' : 'Abrir Mesa'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
