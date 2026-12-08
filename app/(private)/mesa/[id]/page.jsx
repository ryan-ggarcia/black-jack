'use client';

import React, { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../context/AuthContext';
import { useSocket } from '../../../context/SocketContext';
import AppHeader from '../../../components/AppHeader';
import PlayingCard from '../../../components/PlayingCard';

const FASE_LABELS = {
    AGUARDANDO_JOGADORES: 'Aguardando jogadores',
    APOSTAS: 'Fase de apostas',
    DISTRIBUICAO: 'Distribuindo cartas',
    TURNOS: 'Em jogo',
    DEALER: 'Turno do dealer',
    FINALIZADA: 'Rodada finalizada'
};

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
    }, [carregando, estaAutenticado, router]);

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
    }, [salId, token, router]);

    // Conexão via WebSocket na sala
    useEffect(() => {
        if (!conectado || !salId) return;

        entrarSala(salId);

        if (!socket) return;

        socket.on('sincronizar_mesa', (dados) => {
            setEstadoMesa(dados);
        });

        socket.on('estado_jogo', (dados) => {
            setTempoRestante(0);
            setEstadoMesa((prev) => ({
                ...prev,
                fase: dados.fase || prev.fase,
                jogadorTurnoAtual: null
            }));
        });

        socket.on('fase_apostas_iniciada', (dados) => {
            setResultadoRodada(null);
            setTempoRestante(dados.tempoSegundos || 0);
            setEstadoMesa((prev) => {
                const elegiveisMap = new Map(
                    (dados.participantesElegiveis || []).map((p) => [p.parId, p])
                );

                const jogadoresAtualizados = prev.jogadores.map((j) => {
                    const info = elegiveisMap.get(j.parId);
                    return {
                        ...j,
                        saldo: info ? info.saldo : j.saldo,
                        aposta: 0,
                        cartas: [],
                        pontuacao: 0,
                        status: 'Aguardando'
                    };
                });

                return {
                    ...prev,
                    fase: 'APOSTAS',
                    rodId: dados.rodId,
                    dealer: { cartas: [], pontuacao: 0 },
                    jogadorTurnoAtual: null,
                    jogadores: jogadoresAtualizados
                };
            });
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
            setTempoRestante(0);
            setEstadoMesa((prev) => ({ ...prev, fase: 'DISTRIBUICAO' }));
        });

        socket.on('turno_jogador_iniciado', (dados) => {
            setTempoRestante(dados.tempoSegundos || 0);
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

        socket.on('jogador_stand', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                jogadores: prev.jogadores.map((j) =>
                    j.parId === dados.parId ? { ...j, status: 'Parou' } : j
                )
            }));
        });

        socket.on('jogador_autostand', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                jogadores: prev.jogadores.map((j) =>
                    j.parId === dados.parId ? { ...j, status: 'Parou' } : j
                )
            }));
        });

        socket.on('blackjack_natural', (dados) => {
            setEstadoMesa((prev) => ({
                ...prev,
                jogadores: prev.jogadores.map((j) =>
                    j.parId === dados.parId ? { ...j, status: 'Blackjack!' } : j
                )
            }));
        });

        socket.on('dealer_carta_revelada', (dados) => {
            setTempoRestante(0);
            setEstadoMesa((prev) => ({
                ...prev,
                fase: 'DEALER',
                jogadorTurnoAtual: null,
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
            setTempoRestante(0);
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
            socket.off('estado_jogo');
            socket.off('fase_apostas_iniciada');
            socket.off('aposta_registrada');
            socket.off('fase_distribuicao_iniciada');
            socket.off('turno_jogador_iniciado');
            socket.off('carta_distribuida');
            socket.off('jogador_stand');
            socket.off('jogador_autostand');
            socket.off('blackjack_natural');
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

    const participanteLogado = estadoMesa.jogadores.find((j) => j.usuId === usuario?.id);
    const eMeuTurno = estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual?.usuId === usuario?.id;
    const jaApostei = Boolean(participanteLogado && participanteLogado.aposta > 0);

    // Atalhos de teclado H (Hit) e S (Stand) durante o turno do jogador
    useEffect(() => {
        if (!eMeuTurno) return;
        const handleKey = (event) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            const tag = event.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            const key = event.key.toLowerCase();
            if (key === 'h') {
                pedirCarta(salId);
            } else if (key === 's') {
                parar(salId);
            }
        };

        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [eMeuTurno, salId, pedirCarta, parar]);

    // Fecha modal de resultados com Escape
    useEffect(() => {
        if (!resultadoRodada) return;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setResultadoRodada(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [resultadoRodada]);

    const handleSair = () => {
        sairSala(salId);
        router.push('/lobby');
    };

    const handleEnviarAposta = () => {
        apostar(salId, valorApostaSelecionada);
    };

    const faseFormatada = FASE_LABELS[estadoMesa.fase] || estadoMesa.fase.replaceAll('_', ' ');
    const apostaExibida = participanteLogado?.aposta > 0
        ? Number(participanteLogado.aposta)
        : (estadoMesa.fase === 'APOSTAS' && !jaApostei ? valorApostaSelecionada : 0);

    if (carregando || !estaAutenticado) {
        return (
            <div className="page-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    Conectando à mesa...
                </p>
            </div>
        );
    }

    return (
        <div className="table-page">
            <AppHeader
                variant="table"
                onLeaveTable={handleSair}
                tableBalance={participanteLogado ? Number(participanteLogado.saldo) : undefined}
            />

            {/* Sub-barra informativa da mesa */}
            <div className="table-subbar">
                <div className="table-subbar-inner">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                        <h1
                            style={{
                                fontSize: 'var(--text-lg)',
                                fontWeight: 800,
                                color: 'var(--text-primary)'
                            }}
                        >
                            {salaInfo?.nome || `Mesa #${salId}`}
                        </h1>
                        <span className="pill pill-lavender">{faseFormatada}</span>
                        {tempoRestante > 0 && (estadoMesa.fase === 'APOSTAS' || estadoMesa.fase === 'TURNOS') && (
                            <span className="pill pill-brand tabular-nums">
                                {tempoRestante}s
                            </span>
                        )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                        <span className="tabular-nums" style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                            {estadoMesa.jogadores.length} {estadoMesa.jogadores.length === 1 ? 'jogador' : 'jogadores'}
                        </span>
                        {estadoMesa.rodId && (
                            <span className="tabular-nums" style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--text-muted)' }}>
                                RODADA #{estadoMesa.rodId}
                            </span>
                        )}
                        <span className={`pill ${conectado ? 'pill-success' : 'pill-warning'}`}>
                            <span className="status-dot" aria-hidden="true" />
                            {conectado ? 'Conectado' : 'Reconectando'}
                        </span>
                    </div>
                </div>
            </div>

            {mensagemAlerta && (
                <div className="container-main" style={{ paddingTop: 'var(--space-4)' }}>
                    <div className="alert-error" role="alert">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                            <circle cx="12" cy="12" r="10" />
                            <path d="M12 8v4" />
                            <path d="M12 16h.01" />
                        </svg>
                        <span>{mensagemAlerta}</span>
                    </div>
                </div>
            )}

            {/* Feltro da Mesa */}
            <main className="table-stage">
                <div className="bj-table-felt">
                    {/* Zona do Dealer */}
                    <section className="bj-dealer-zone" aria-label="Mão do Dealer">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <span
                                style={{
                                    fontSize: 'var(--text-xs)',
                                    fontWeight: 800,
                                    letterSpacing: '0.1em',
                                    textTransform: 'uppercase',
                                    color: 'var(--table-felt-muted)'
                                }}
                            >
                                DEALER
                            </span>
                            {estadoMesa.dealer.pontuacao > 0 && (
                                <span className="score-badge">
                                    {estadoMesa.dealer.pontuacao}
                                </span>
                            )}
                        </div>

                        <div style={{ display: 'flex', gap: '10px', minHeight: '98px', alignItems: 'center', justifyContent: 'center' }}>
                            {estadoMesa.dealer.cartas.length === 0 ? (
                                <div
                                    style={{
                                        border: '2px dashed var(--table-seat-border)',
                                        borderRadius: '10px',
                                        width: '68px',
                                        height: '98px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        color: 'var(--table-felt-muted)',
                                        fontSize: 'var(--text-xs)',
                                        fontWeight: 600
                                    }}
                                >
                                    Dealer
                                </div>
                            ) : (
                                estadoMesa.dealer.cartas.map((c, idx) => (
                                    <PlayingCard key={idx} card={c} />
                                ))
                            )}
                        </div>
                    </section>

                    {/* Centro do Feltro */}
                    <div className="bj-center-info">
                        <div className="bj-watermark-title">BLACKJACK PAGA 3:2</div>
                        <div className="bj-watermark-sub">Dealer compra até 16 e para com 17+</div>

                        {estadoMesa.fase === 'APOSTAS' && (
                            <span className="pill pill-lavender tabular-nums" style={{ marginTop: 'var(--space-2)' }}>
                                {jaApostei
                                    ? `Aposta confirmada • Aguardando mesa${tempoRestante > 0 ? ` (${tempoRestante}s)` : ''}`
                                    : `Faça sua aposta${tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}`}
                            </span>
                        )}

                        {estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual && (
                            eMeuTurno ? (
                                <span className="pill pill-neutral" style={{ marginTop: 'var(--space-2)' }}>
                                    Escolha Pedir carta (H) ou Parar (S)
                                </span>
                            ) : (
                                <span className="pill pill-lavender tabular-nums" style={{ marginTop: 'var(--space-2)' }}>
                                    Vez de {estadoMesa.jogadorTurnoAtual.usuNome}
                                    {tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}
                                </span>
                            )
                        )}

                        {estadoMesa.fase === 'AGUARDANDO_JOGADORES' && (
                            <span className="pill pill-neutral" style={{ marginTop: 'var(--space-2)' }}>
                                Aguardando participantes elegíveis para iniciar...
                            </span>
                        )}
                    </div>

                    {/* Assentos dos Jogadores */}
                    <section className="bj-seats-grid" aria-label="Participantes na mesa">
                        {estadoMesa.jogadores.map((jogador) => {
                            const eEsteJogador = jogador.usuId === usuario?.id;
                            const eTurnoDeste = estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual?.parId === jogador.parId;
                            const estourou = jogador.status === 'Estourou';

                            return (
                                <article
                                    key={jogador.parId}
                                    className={`bj-seat ${eTurnoDeste ? 'bj-seat-active' : ''}`}
                                >
                                    {eTurnoDeste && (
                                        <span className="pill pill-lavender tabular-nums">
                                            {eEsteJogador
                                                ? `SUA VEZ${tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}`
                                                : `JOGANDO${tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}`}
                                        </span>
                                    )}

                                    {/* Cartas do Jogador */}
                                    <div style={{ display: 'flex', minHeight: '82px', alignItems: 'center', justifyContent: 'center' }}>
                                        {jogador.cartas && jogador.cartas.length > 0 ? (
                                            jogador.cartas.map((carta, cIdx) => (
                                                <PlayingCard
                                                    key={cIdx}
                                                    card={carta}
                                                    size="sm"
                                                    style={{ marginLeft: cIdx > 0 ? '-20px' : '0' }}
                                                />
                                            ))
                                        ) : (
                                            <div
                                                style={{
                                                    border: '2px dashed var(--table-seat-border)',
                                                    borderRadius: '8px',
                                                    width: '56px',
                                                    height: '82px'
                                                }}
                                            />
                                        )}
                                    </div>

                                    {/* Nome + Pontuação */}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', maxWidth: '100%' }}>
                                        <span
                                            style={{
                                                fontWeight: 700,
                                                fontSize: 'var(--text-sm)',
                                                color: 'var(--table-felt-text)',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap'
                                            }}
                                        >
                                            {jogador.usuNome}
                                            {eEsteJogador ? ' (Você)' : ''}
                                        </span>
                                        {jogador.pontuacao > 0 && (
                                            <span className={`score-badge ${estourou ? 'score-badge-bust' : ''}`}>
                                                {jogador.pontuacao}
                                            </span>
                                        )}
                                    </div>

                                    {/* Aposta e Saldo */}
                                    <div
                                        className="tabular-nums"
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            gap: '2px',
                                            fontSize: 'var(--text-xs)',
                                            color: 'var(--table-felt-muted)'
                                        }}
                                    >
                                        {jogador.aposta > 0 && (
                                            <span style={{ fontWeight: 700, color: 'var(--table-felt-text)' }}>
                                                Aposta: R$ {Number(jogador.aposta).toFixed(0)}
                                            </span>
                                        )}
                                        <span>Saldo: R$ {Number(jogador.saldo).toFixed(2)}</span>
                                    </div>

                                    {/* Badge de Status */}
                                    {jogador.status && jogador.status !== 'Jogando' && jogador.status !== 'Aguardando' && (
                                        <span className={`pill ${estourou ? 'pill-danger' : 'pill-success'}`}>
                                            {jogador.status}
                                        </span>
                                    )}
                                </article>
                            );
                        })}
                    </section>
                </div>
            </main>

            {/* Barra de Ações Inferior */}
            <div className="table-actionbar">
                <div className="table-actionbar-inner">
                    <div className="table-metric">
                        <span className="table-metric-label">Aposta atual</span>
                        <span className="table-metric-value">
                            R$ {apostaExibida.toFixed(2)}
                        </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                        {estadoMesa.fase === 'APOSTAS' && !jaApostei ? (
                            <>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }} role="group" aria-label="Selecionar valor da ficha">
                                    {[10, 25, 50, 100, 500].map((val) => (
                                        <button
                                            key={val}
                                            type="button"
                                            onClick={() => setValorApostaSelecionada(val)}
                                            className={`chip chip-${val} ${valorApostaSelecionada === val ? 'chip-selected' : ''}`}
                                            aria-pressed={valorApostaSelecionada === val}
                                            aria-label={`Apostar R$ ${val}`}
                                        >
                                            {val}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    onClick={handleEnviarAposta}
                                    className="btn btn-primary"
                                >
                                    Confirmar aposta (R$ {valorApostaSelecionada})
                                </button>
                            </>
                        ) : eMeuTurno ? (
                            <>
                                <button
                                    type="button"
                                    onClick={() => pedirCarta(salId)}
                                    className="btn btn-primary"
                                >
                                    Pedir carta (H)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => parar(salId)}
                                    className="btn btn-secondary"
                                >
                                    Parar (S)
                                </button>
                            </>
                        ) : (
                            <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                {estadoMesa.fase === 'APOSTAS' && jaApostei
                                    ? 'Aposta confirmada. Aguardando início da rodada...'
                                    : estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual
                                        ? `Aguardando jogada de ${estadoMesa.jogadorTurnoAtual.usuNome}...`
                                        : estadoMesa.fase === 'DEALER'
                                            ? 'Crupiê revelando cartas...'
                                            : estadoMesa.fase === 'DISTRIBUICAO'
                                                ? 'Distribuindo cartas iniciais...'
                                                : 'Aguardando próxima rodada...'}
                            </span>
                        )}
                    </div>

                    <div className="table-metric" style={{ textAlign: 'right' }}>
                        <span className="table-metric-label">Seu saldo</span>
                        <span className="table-metric-value">
                            R$ {participanteLogado ? Number(participanteLogado.saldo).toFixed(2) : '0.00'}
                        </span>
                    </div>
                </div>
            </div>

            {/* Modal de Resultados da Rodada */}
            {resultadoRodada && (
                <div className="modal-backdrop">
                    <div
                        className="modal-card modal-card-wide"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="modal-resultados-titulo"
                    >
                        <div style={{ textAlign: 'center', marginBottom: 'var(--space-6)' }}>
                            <span className="pill pill-brand" style={{ marginBottom: 'var(--space-2)' }}>
                                FIM DA RODADA
                            </span>
                            <h2
                                id="modal-resultados-titulo"
                                style={{
                                    fontSize: 'var(--text-2xl)',
                                    fontWeight: 800,
                                    color: 'var(--text-primary)',
                                    marginBottom: '6px'
                                }}
                            >
                                Resultados da rodada
                            </h2>
                            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                                Crupiê finalizou com{' '}
                                <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                    {resultadoRodada.somaDealer} pontos
                                </strong>{' '}
                                {resultadoRodada.dealerEstourou ? '(Estourou)' : ''}
                            </p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', marginBottom: 'var(--space-6)' }}>
                            {resultadoRodada.resultados?.map((res, idx) => {
                                const isSelf = res.usuId === usuario?.id;
                                const won = res.premio > 0;

                                return (
                                    <div
                                        key={idx}
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            gap: 'var(--space-4)',
                                            padding: '14px 16px',
                                            borderRadius: 'var(--radius-md)',
                                            backgroundColor: isSelf ? 'var(--color-primary-soft)' : 'var(--bg-surface-elevated)',
                                            border: isSelf ? '1px solid var(--color-primary)' : '1px solid var(--border-subtle)'
                                        }}
                                    >
                                        <div>
                                            <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 'var(--text-sm)' }}>
                                                {res.usuNome} {isSelf ? '(Você)' : ''}
                                            </div>
                                            <div className="tabular-nums" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                                {res.mensagem} &bull; {res.soma} pontos
                                            </div>
                                        </div>

                                        <div style={{ textAlign: 'right' }}>
                                            <div
                                                className="tabular-nums"
                                                style={{
                                                    fontWeight: 800,
                                                    fontSize: 'var(--text-sm)',
                                                    color: won ? 'var(--status-success-fg)' : 'var(--status-danger-fg)'
                                                }}
                                            >
                                                {won ? `+ R$ ${Number(res.premio).toFixed(2)}` : 'Perdeu'}
                                            </div>
                                            <div className="tabular-nums" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                                Saldo: R$ {Number(res.saldoFinal).toFixed(2)}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
                            <span className="tabular-nums" style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-xs)' }}>
                                Próxima rodada iniciando em{' '}
                                <strong style={{ color: 'var(--text-primary)' }}>
                                    {resultadoRodada.tempoProximaRodada || 10} segundos
                                </strong>
                                ...
                            </span>

                            <button
                                type="button"
                                onClick={() => setResultadoRodada(null)}
                                className="btn btn-secondary btn-sm"
                            >
                                Fechar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
