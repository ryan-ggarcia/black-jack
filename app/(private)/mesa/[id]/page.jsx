'use client';

import React, { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../context/AuthContext';
import { useSocket } from '../../../context/SocketContext';

export default function MesaPage({ params }) {
    const resolvedParams = use(params);
    const salId = resolvedParams.id;

    const router = useRouter();
    const { usuario, token, estaAutenticado, carregando } = useAuth();
    const { socket, conectado, entrarSala, apostar, pedirCarta, parar, sairSala } = useSocket();

    const [salaInfo, setSalaInfo] = useState(null);
    const [estadoMesa, setEstadoMesa] = useState({
        fase: 'AGUARDANDO_JOGADORES',
        dealer: { cartas: [], pontuacao: 0 },
        jogadores: [],
        jogadorTurnoAtual: null,
        rodId: null
    });

    const [valorApostaSelecionada, setValorApostaSelecionada] = useState(25);
    const [tempoRestante, setTempoRestante] = useState(0);
    const [mensagemAlerta, setMensagemAlerta] = useState('');
    const [resultadoRodada, setResultadoRodada] = useState(null);

    // Redireciona se não estiver autenticado
    useEffect(() => {
        if (!carregando && !estaAutenticado) {
            router.push('/login');
        }
    }, [carregando, estaAutenticado]);

    // Carrega detalhes da sala pela API REST
    useEffect(() => {
        if (!token || !salId) return;

        const carregarDetalhesSala = async () => {
            try {
                const res = await fetch(`http://localhost:5000/api/salas/${salId}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                const data = await res.json();
                if (res.ok) {
                    setSalaInfo(data.sala);
                } else {
                    router.push('/lobby');
                }
            } catch (err) {
                console.error('Erro ao carregar detalhes da sala:', err);
            }
        };

        carregarDetalhesSala();
    }, [salId, token]);

    // Conexão via WebSocket na sala
    useEffect(() => {
        if (!conectado || !salId) return;

        entrarSala(salId);

        if (!socket) return;

        // Ouvintes de eventos do WebSocket
        socket.on('sincronizar_mesa', (dados) => {
            setEstadoMesa(dados);
        });

        socket.on('fase_apostas_iniciada', (dados) => {
            setResultadoRodada(null);
            setTempoRestante(dados.tempoSegundos);
            setEstadoMesa((prev) => ({
                ...prev,
                fase: 'APOSTAS',
                rodId: dados.rodId,
                dealer: { cartas: [], pontuacao: 0 },
                jogadorTurnoAtual: null
            }));
        });

        socket.on('aposta_registrada', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                jogadores: prev.jogadores.map((j) =>
                    j.parId === dados.parId
                        ? { ...j, aposta: dados.valor, saldo: dados.novoSaldo }
                        : j
                )
            }));
        });

        socket.on('fase_distribuicao_iniciada', () => {
            setEstadoMesa((prev) => ({ ...prev, fase: 'DISTRIBUICAO' }));
        });

        socket.on('turno_jogador_iniciado', (dados) => {
            setTempoRestante(dados.tempoSegundos);
            setEstadoMesa((prev) => ({
                ...prev,
                fase: 'TURNOS',
                jogadorTurnoAtual: dados
            }));
        });

        socket.on('carta_distribuida', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                jogadores: prev.jogadores.map((j) =>
                    j.parId === dados.parId
                        ? {
                            ...j,
                            cartas: [...j.cartas, dados.carta],
                            pontuacao: dados.soma,
                            status: dados.estourou ? 'Estourou' : j.status
                        }
                        : j
                )
            }));
        });

        socket.on('dealer_carta_revelada', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                fase: 'DEALER',
                dealer: {
                    cartas: dados.cartas,
                    pontuacao: dados.soma
                }
            }));
        });

        socket.on('dealer_hit', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                dealer: {
                    cartas: [...prev.dealer.cartas, dados.carta],
                    pontuacao: dados.soma
                }
            }));
        });

        socket.on('rodada_finalizada', (dados) => {
            setResultadoRodada(dados);
            setEstadoMesa((prev) => ({
                ...prev,
                fase: 'FINALIZADA',
                jogadorTurnoAtual: null
            }));
        });

        socket.on('erro_jogo', (dados) => {
            setMensagemAlerta(dados.mensagem);
            setTimeout(() => setMensagemAlerta(''), 5000);
        });

        return () => {
            socket.off('sincronizar_mesa');
            socket.off('fase_apostas_iniciada');
            socket.off('aposta_registrada');
            socket.off('fase_distribuicao_iniciada');
            socket.off('turno_jogador_iniciado');
            socket.off('carta_distribuida');
            socket.off('dealer_carta_revelada');
            socket.off('dealer_hit');
            socket.off('rodada_finalizada');
            socket.off('erro_jogo');
        };
    }, [conectado, salId, socket]);

    // Timer regressivo
    useEffect(() => {
        if (tempoRestante <= 0) return;
        const interval = setInterval(() => {
            setTempoRestante((t) => (t > 0 ? t - 1 : 0));
        }, 1000);
        return () => clearInterval(interval);
    }, [tempoRestante]);

    const handleSair = () => {
        sairSala(salId);
        router.push('/lobby');
    };

    const handleEnviarAposta = () => {
        apostar(salId, valorApostaSelecionada);
    };

    // Identifica o participante logado na mesa
    const participanteLogado = estadoMesa.jogadores.find((j) => j.usuId === usuario?.id);
    const eMeuTurno = estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual?.usuId === usuario?.id;
    const jaApostei = participanteLogado && participanteLogado.aposta > 0;

    return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#070b0e' }}>
            {/* Topbar da Mesa */}
            <header style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '16px 32px',
                background: 'rgba(10, 16, 20, 0.9)',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                zIndex: 40
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <button onClick={handleSair} className="btn-secondary" style={{ padding: '8px 14px', fontSize: '13px' }}>
                        &larr; Sair da Mesa
                    </button>
                    <div>
                        <h2 className="font-casino" style={{ fontSize: '20px', fontWeight: '800', color: '#fff' }}>
                            {salaInfo?.nome || `Mesa #${salId}`}
                        </h2>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Status: <strong style={{ color: 'var(--gold-primary)' }}>{estadoMesa.fase.replace('_', ' ')}</strong>
                        </span>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    {participanteLogado && (
                        <div style={{
                            background: 'rgba(230, 184, 74, 0.12)',
                            border: '1px solid var(--gold-border)',
                            padding: '8px 16px',
                            borderRadius: '10px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px'
                        }}>
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>SEU SALDO:</span>
                            <span style={{ fontSize: '18px', fontWeight: '800', color: 'var(--gold-primary)' }}>
                                R$ {Number(participanteLogado.saldo).toFixed(2)}
                            </span>
                        </div>
                    )}
                </div>
            </header>

            {/* Alerta de Erro */}
            {mensagemAlerta && (
                <div style={{
                    background: 'rgba(239, 68, 68, 0.9)',
                    color: '#fff',
                    padding: '12px 24px',
                    textAlign: 'center',
                    fontWeight: '600',
                    fontSize: '14px'
                }}>
                    {mensagemAlerta}
                </div>
            )}

            {/* Feltro da Mesa de Blackjack */}
            <main style={{ flex: 1, padding: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div className="felt-table" style={{
                    width: '100%',
                    maxWidth: '1200px',
                    minHeight: '620px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '40px 32px',
                    position: 'relative'
                }}>

                    {/* ÁREA DO DEALER (CRUPIÊ) */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
                        <div style={{
                            background: 'rgba(0, 0, 0, 0.5)',
                            border: '1px solid var(--gold-border)',
                            padding: '6px 20px',
                            borderRadius: '20px',
                            marginBottom: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px'
                        }}>
                            <span className="font-casino" style={{ fontSize: '15px', fontWeight: '800', color: 'var(--gold-primary)' }}>
                                CRUPIÊ (DEALER)
                            </span>
                            {estadoMesa.dealer.pontuacao > 0 && (
                                <span style={{
                                    background: 'var(--gold-primary)',
                                    color: '#000',
                                    fontWeight: '900',
                                    fontSize: '12px',
                                    padding: '2px 8px',
                                    borderRadius: '12px'
                                }}>
                                    {estadoMesa.dealer.pontuacao}
                                </span>
                            )}
                        </div>

                        {/* Cartas do Dealer */}
                        <div style={{ display: 'flex', gap: '12px', minHeight: '104px', alignItems: 'center' }}>
                            {estadoMesa.dealer.cartas.length === 0 ? (
                                <div style={{
                                    border: '2px dashed rgba(255, 255, 255, 0.2)',
                                    borderRadius: '8px',
                                    width: '72px',
                                    height: '104px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: 'rgba(255, 255, 255, 0.3)',
                                    fontSize: '11px',
                                    textAlign: 'center'
                                }}>
                                    Aguardando
                                </div>
                            ) : (
                                estadoMesa.dealer.cartas.map((c, idx) => (
                                    <div key={idx} className="playing-card">
                                        <img src={c.imagem} alt={c.codigo} />
                                    </div>
                                ))
                            )}
                        </div>

                        <div style={{
                            marginTop: '12px',
                            fontSize: '12px',
                            color: 'rgba(255, 255, 255, 0.5)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.08em'
                        }}>
                            Dealer deve comprar com 16 e parar com 17 ou mais
                        </div>
                    </div>

                    {/* CENTRO DA MESA: Banner de Status e Timer */}
                    <div style={{ textAlign: 'center', margin: '24px 0' }}>
                        {estadoMesa.fase === 'APOSTAS' && (
                            <div className="glass-gold-panel" style={{ display: 'inline-block', padding: '14px 28px' }}>
                                <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--gold-primary)', marginBottom: '4px' }}>
                                    FASE DE APOSTAS
                                </div>
                                <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                                    Faça sua aposta para entrar na rodada. Tempo restante: <strong>{tempoRestante}s</strong>
                                </div>
                            </div>
                        )}

                        {estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual && (
                            <div className="glass-gold-panel" style={{ display: 'inline-block', padding: '14px 28px' }}>
                                <div style={{ fontSize: '18px', fontWeight: '800', color: '#fff', marginBottom: '4px' }}>
                                    Vez de: <span style={{ color: 'var(--gold-primary)' }}>{estadoMesa.jogadorTurnoAtual.usuNome}</span>
                                </div>
                                <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                                    {eMeuTurno ? 'É o seu turno! Decida entre Hit ou Stand.' : 'Aguardando decisão do participante...'} ({tempoRestante}s)
                                </div>
                            </div>
                        )}

                        {estadoMesa.fase === 'AGUARDANDO_JOGADORES' && (
                            <div className="glass-panel" style={{ display: 'inline-block', padding: '14px 28px' }}>
                                <div style={{ color: '#cbd5e1', fontSize: '14px' }}>
                                    Aguardando mais participantes para iniciar a rodada...
                                </div>
                            </div>
                        )}
                    </div>

                    {/* ÁREA DOS JOGADORES NA MESA (Cadeiras em Semicírculo) */}
                    <div style={{
                        display: 'flex',
                        justifyContent: 'center',
                        gap: '24px',
                        flexWrap: 'wrap',
                        alignItems: 'flex-end',
                        width: '100%'
                    }}>
                        {estadoMesa.jogadores.map((jogador) => {
                            const eEsteJogador = jogador.usuId === usuario?.id;
                            const eTurnoDeste = estadoMesa.jogadorTurnoAtual?.parId === jogador.parId;

                            return (
                                <div
                                    key={jogador.parId}
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        padding: '16px',
                                        borderRadius: '16px',
                                        background: eTurnoDeste
                                            ? 'rgba(230, 184, 74, 0.2)'
                                            : 'rgba(0, 0, 0, 0.45)',
                                        border: eTurnoDeste
                                            ? '2px solid var(--gold-primary)'
                                            : '1px solid rgba(255, 255, 255, 0.12)',
                                        boxShadow: eTurnoDeste ? '0 0 20px rgba(230, 184, 74, 0.4)' : 'none',
                                        minWidth: '180px',
                                        transition: 'all 0.3s ease'
                                    }}
                                >
                                    {/* Aposta na Mesa (Ficha) */}
                                    {jogador.aposta > 0 && (
                                        <div style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <div className="chip chip-50" style={{ width: '32px', height: '32px', fontSize: '11px' }}>
                                                {jogador.aposta}
                                            </div>
                                            <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--gold-primary)' }}>
                                                R$ {jogador.aposta}
                                            </span>
                                        </div>
                                    )}

                                    {/* Cartas do Jogador */}
                                    <div style={{ display: 'flex', gap: '-20px', minHeight: '104px', alignItems: 'center', marginBottom: '12px' }}>
                                        {jogador.cartas && jogador.cartas.length > 0 ? (
                                            jogador.cartas.map((carta, cIdx) => (
                                                <div key={cIdx} className="playing-card" style={{ marginLeft: cIdx > 0 ? '-30px' : '0' }}>
                                                    <img src={carta.imagem} alt={carta.codigo} />
                                                </div>
                                            ))
                                        ) : (
                                            <div style={{
                                                border: '2px dashed rgba(255, 255, 255, 0.15)',
                                                borderRadius: '8px',
                                                width: '64px',
                                                height: '92px'
                                            }} />
                                        )}
                                    </div>

                                    {/* Nome e Placar */}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                        <span style={{ fontWeight: '700', fontSize: '14px', color: eEsteJogador ? 'var(--gold-primary)' : '#fff' }}>
                                            {jogador.usuNome} {eEsteJogador && '(Você)'}
                                        </span>
                                        {jogador.pontuacao > 0 && (
                                            <span style={{
                                                background: jogador.status === 'Estourou' ? '#ef4444' : 'var(--gold-primary)',
                                                color: jogador.status === 'Estourou' ? '#fff' : '#000',
                                                fontWeight: '800',
                                                fontSize: '11px',
                                                padding: '2px 6px',
                                                borderRadius: '10px'
                                            }}>
                                                {jogador.pontuacao}
                                            </span>
                                        )}
                                    </div>

                                    {/* Saldo e Status */}
                                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                        Saldo: R$ {Number(jogador.saldo).toFixed(2)}
                                    </div>

                                    {jogador.status && jogador.status !== 'Jogando' && (
                                        <span style={{
                                            marginTop: '6px',
                                            fontSize: '11px',
                                            fontWeight: '700',
                                            padding: '2px 8px',
                                            borderRadius: '6px',
                                            background: jogador.status === 'Estourou' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                                            color: jogador.status === 'Estourou' ? '#f87171' : '#34d399'
                                        }}>
                                            {jogador.status}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* PAINEL DE AÇÃO INFERIOR DO JOGADOR */}
                <div style={{ width: '100%', maxWidth: '1200px', marginTop: '20px' }}>
                    {/* Controles de Aposta */}
                    {estadoMesa.fase === 'APOSTAS' && !jaApostei && (
                        <div className="glass-gold-panel" style={{
                            padding: '20px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '16px'
                        }}>
                            <div>
                                <h4 style={{ fontSize: '16px', fontWeight: '700', color: '#fff' }}>Escolha o Valor da sua Aposta</h4>
                                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Selecione uma ficha ou defina o valor:</p>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                {[10, 25, 50, 100, 500].map((val) => (
                                    <button
                                        key={val}
                                        onClick={() => setValorApostaSelecionada(val)}
                                        className={`chip chip-${val}`}
                                        style={{
                                            transform: valorApostaSelecionada === val ? 'scale(1.2)' : 'scale(1)',
                                            outline: valorApostaSelecionada === val ? '3px solid #fff' : 'none'
                                        }}
                                    >
                                        {val}
                                    </button>
                                ))}
                            </div>

                            <button
                                onClick={handleEnviarAposta}
                                className="btn-gold"
                                style={{ padding: '12px 32px', fontSize: '16px' }}
                            >
                                Confirmar Aposta de R$ {valorApostaSelecionada}
                            </button>
                        </div>
                    )}

                    {/* Controles de Turno (Hit / Stand) */}
                    {eMeuTurno && (
                        <div className="glass-gold-panel" style={{
                            padding: '20px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '20px',
                            border: '2px solid var(--gold-primary)'
                        }}>
                            <div>
                                <h4 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--gold-primary)' }}>SUA VEZ DE JOGAR!</h4>
                                <p style={{ fontSize: '13px', color: '#cbd5e1' }}>Decida entre pedir mais uma carta ou parar com a pontuação atual:</p>
                            </div>

                            <div style={{ display: 'flex', gap: '16px' }}>
                                <button
                                    onClick={() => pedirCarta(salId)}
                                    className="btn-gold"
                                    style={{ padding: '14px 36px', fontSize: '16px' }}
                                >
                                    🃏 Pedir Carta (Hit)
                                </button>
                                <button
                                    onClick={() => parar(salId)}
                                    className="btn-danger"
                                    style={{ padding: '14px 36px', fontSize: '16px' }}
                                >
                                    🛑 Parar (Stand)
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </main>

            {/* MODAL DE RESULTADOS DA RODADA */}
            {resultadoRodada && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0, 0, 0, 0.85)',
                    backdropFilter: 'blur(8px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    zIndex: 100
                }}>
                    <div className="glass-gold-panel" style={{ width: '100%', maxWidth: '580px', padding: '36px' }}>
                        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                            <h3 className="font-casino" style={{ fontSize: '26px', fontWeight: '900', color: 'var(--gold-primary)', marginBottom: '8px' }}>
                                RESULTADOS DA RODADA
                            </h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
                                Crupiê finalizou com <strong>{resultadoRodada.somaDealer} pontos</strong> {resultadoRodada.dealerEstourou && '(Estourou!)'}
                            </p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                            {resultadoRodada.resultados?.map((res, idx) => (
                                <div
                                    key={idx}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        padding: '14px 18px',
                                        borderRadius: '10px',
                                        background: res.usuId === usuario?.id ? 'rgba(230, 184, 74, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                                        border: res.usuId === usuario?.id ? '1px solid var(--gold-border)' : '1px solid rgba(255, 255, 255, 0.08)'
                                    }}
                                >
                                    <div>
                                        <div style={{ fontWeight: '700', color: '#fff', fontSize: '15px' }}>
                                            {res.usuNome} {res.usuId === usuario?.id && '(Você)'}
                                        </div>
                                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                            {res.mensagem} &bull; {res.soma} pontos
                                        </div>
                                    </div>

                                    <div style={{ textAlign: 'right' }}>
                                        <div style={{
                                            fontWeight: '800',
                                            fontSize: '15px',
                                            color: res.premio > 0 ? '#10b981' : '#ef4444'
                                        }}>
                                            {res.premio > 0 ? `+ R$ ${res.premio.toFixed(2)}` : 'Perdeu'}
                                        </div>
                                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                            Saldo: R$ {Number(res.saldoFinal).toFixed(2)}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                            Próxima rodada iniciando em <strong>{resultadoRodada.tempoProximaRodada || 10} segundos</strong>...
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
