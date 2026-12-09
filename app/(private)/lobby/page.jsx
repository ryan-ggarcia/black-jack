'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import { useEconomia } from '../../context/EconomiaContext';
import AppHeader from '../../components/AppHeader';
import AppFooter from '../../components/AppFooter';
import { API_BASE_URL } from '../../utils/apiConfig';
import { formatarMoedaBRL } from '../../utils/blackjackMath';

const PRESETS_RODADAS = [
    { id: 'ilimitada', label: 'Ilimitada', valor: null },
    { id: '3', label: '3', valor: 3 },
    { id: '5', label: '5', valor: 5 },
    { id: '10', label: '10', valor: 10 },
    { id: '20', label: '20', valor: 20 },
    { id: 'personalizado', label: 'Personalizado', valor: 'custom' }
];

const PRESETS_JOGADORES = [
    { id: '2', label: '2', valor: 2 },
    { id: '4', label: '4', valor: 4 },
    { id: '6', label: '6', valor: 6 },
    { id: '8', label: '8', valor: 8 },
    { id: '12', label: '12 (Máx)', valor: 12 },
    { id: 'personalizado', label: 'Personalizado', valor: 'custom' }
];

function resolverPresencaBadge(participante) {
    if (participante?.dtSaida || participante?.statusPresenca === 'saiu') {
        return { className: 'pill-neutral', label: 'Saiu' };
    }
    if (participante?.statusPresenca === 'jogando' || participante?.jogandoAgora === true) {
        return { className: 'pill-success', label: 'Jogando agora' };
    }
    if (participante?.statusPresenca === 'aguardando') {
        return { className: 'pill-lavender', label: 'Aguardando' };
    }
    return { className: 'pill-warning', label: 'Ausente' };
}

function formatarRodadasBadge(sala) {
    if (sala?.maxRodadas === null || sala?.maxRodadas === undefined) {
        return 'Rodadas ilimitadas';
    }
    const realizadas = Number(sala.rodadasRealizadas || 0);
    return `Rodadas: ${realizadas} / ${sala.maxRodadas}`;
}

export default function LobbyPage() {
    const { usuario, token, estaAutenticado, carregando, invalidarSessao } = useAuth();
    const {
        economia,
        resgatando,
        countdownFormatado,
        podeResgatarLive,
        carregarEconomia,
        resgatarFichas,
        abrirModal: abrirModalEconomia
    } = useEconomia();
    const router = useRouter();

    const [salas, setSalas] = useState([]);
    const [minhasSalas, setMinhasSalas] = useState([]);
    const [buscando, setBuscando] = useState(true);
    const [filtro, setFiltro] = useState('todas');

    const [modalCriarAberto, setModalCriarAberto] = useState(false);
    const [nomeNovaSala, setNomeNovaSala] = useState('');
    const [presetRodadas, setPresetRodadas] = useState('ilimitada');
    const [rodadasCustom, setRodadasCustom] = useState('8');
    const [presetJogadores, setPresetJogadores] = useState('12');
    const [jogadoresCustom, setJogadoresCustom] = useState('6');
    const [erroModal, setErroModal] = useState('');
    const [criando, setCriando] = useState(false);

    const [codigoEntrada, setCodigoEntrada] = useState('');
    const [erro, setErro] = useState('');
    const [feedbackEconomia, setFeedbackEconomia] = useState(null);

    const carregarSalas = useCallback(async () => {
        if (!token) return;
        setBuscando(true);
        try {
            const headers = { Authorization: `Bearer ${token}` };
            const [resTodas, resMinhas] = await Promise.all([
                fetch(`${API_BASE_URL}/api/salas`, { headers }),
                fetch(`${API_BASE_URL}/api/salas/minhas`, { headers }).catch(() => null)
            ]);

            if (
                resTodas.status === 401 ||
                resTodas.status === 403 ||
                resMinhas?.status === 401 ||
                resMinhas?.status === 403
            ) {
                invalidarSessao?.();
                return;
            }

            const dataTodas = await resTodas.json().catch(() => ({}));
            if (resTodas.ok) {
                setSalas(Array.isArray(dataTodas.salas) ? dataTodas.salas : []);
            }

            if (resMinhas) {
                const dataMinhas = await resMinhas.json().catch(() => ({}));
                if (resMinhas.ok) {
                    setMinhasSalas(Array.isArray(dataMinhas.salas) ? dataMinhas.salas : []);
                }
            }

            carregarEconomia({ silencioso: true });
        } catch (err) {
            console.error('Erro ao listar salas:', err);
        } finally {
            setBuscando(false);
        }
    }, [token, carregarEconomia, invalidarSessao]);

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

    const abrirModalCriar = () => {
        setErroModal('');
        setModalCriarAberto(true);
    };

    const handleResgateRapido = async () => {
        setFeedbackEconomia(null);
        const res = await resgatarFichas();
        setFeedbackEconomia({
            tipo: res.ok ? 'sucesso' : 'erro',
            texto: res.mensagem
        });
    };

    const resolverMaxRodadas = () => {
        if (presetRodadas === 'ilimitada') return { valido: true, valor: null };
        if (presetRodadas === 'personalizado') {
            const raw = String(rodadasCustom || '').trim();
            if (!raw || !/^\d+$/.test(raw)) {
                return {
                    valido: false,
                    mensagem: 'Informe um número inteiro entre 1 e 50 para o limite de rodadas.'
                };
            }
            const num = Number(raw);
            if (!Number.isInteger(num) || num < 1 || num > 50) {
                return {
                    valido: false,
                    mensagem: 'O limite personalizado deve ser um número inteiro entre 1 e 50.'
                };
            }
            return { valido: true, valor: num };
        }
        const preset = PRESETS_RODADAS.find((p) => p.id === presetRodadas);
        return { valido: true, valor: preset ? preset.valor : null };
    };

    const resolverMaxJogadores = () => {
        if (presetJogadores === 'personalizado') {
            const raw = String(jogadoresCustom || '').trim();
            if (!raw || !/^\d+$/.test(raw)) {
                return {
                    valido: false,
                    mensagem: 'Informe um número inteiro entre 1 e 12 para o limite de jogadores.'
                };
            }
            const num = Number(raw);
            if (!Number.isInteger(num) || num < 1 || num > 12) {
                return {
                    valido: false,
                    mensagem: 'O limite de jogadores deve ser um número inteiro entre 1 e 12.'
                };
            }
            return { valido: true, valor: num };
        }
        const preset = PRESETS_JOGADORES.find((p) => p.id === presetJogadores);
        return { valido: true, valor: preset ? preset.valor : 12 };
    };

    const handleCriarSala = async (e) => {
        e.preventDefault();
        if (!nomeNovaSala.trim()) {
            setErroModal('Informe um nome para a sala.');
            return;
        }

        const resolucao = resolverMaxRodadas();
        if (!resolucao.valido) {
            setErroModal(resolucao.mensagem);
            return;
        }

        const resolucaoJogadores = resolverMaxJogadores();
        if (!resolucaoJogadores.valido) {
            setErroModal(resolucaoJogadores.mensagem);
            return;
        }

        setCriando(true);
        setErroModal('');
        setErro('');
        try {
            const res = await fetch(`${API_BASE_URL}/api/salas`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    nome: nomeNovaSala.trim(),
                    maxRodadas: resolucao.valor,
                    maxJogadores: resolucaoJogadores.valor
                })
            });
            if (res.status === 401 || res.status === 403) {
                invalidarSessao?.();
                return;
            }

            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                throw new Error(data.mensagem || 'Falha ao criar sala.');
            }

            setModalCriarAberto(false);
            setNomeNovaSala('');
            setPresetRodadas('ilimitada');
            setPresetJogadores('12');
            router.push(`/mesa/${data.sala.id}`);
        } catch (err) {
            setErroModal(err.message);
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
            const res = await fetch(`${API_BASE_URL}/api/salas/${idLimpo}/entrar`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.status === 401 || res.status === 403) {
                invalidarSessao?.();
                return;
            }

            const data = await res.json().catch(() => ({}));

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
            <div className="page-shell page-shell-center">
                <p className="loading-copy">Carregando dados da sessão...</p>
            </div>
        );
    }

    const salasComJogadores = salas.filter((s) => Number(s.totalJogadores) > 0);
    const salasFiltradas = filtro === 'minhas'
        ? minhasSalas
        : filtro === 'com_jogadores'
            ? salasComJogadores
            : salas;

    const fichasAtuais = Number(economia?.fichas ?? 0);
    const moedas21Atuais = Number(economia?.moedas21 ?? 0);
    const valorResgate = Number(economia?.valorResgate ?? 400);

    return (
        <div className="page-shell">
            <AppHeader variant="private" activeRoute="lobby" />

            <main className="lobby-main">
                <div className="container-main">
                    {/* Saudação + Status */}
                    <div className="lobby-header-row">
                        <div>
                            <h1 className="lobby-greeting-title">
                                Bom jogo, {usuario?.nome}.
                            </h1>
                            <p className="lobby-greeting-sub">
                                Escolha uma mesa disponível para jogar ou crie sua própria sala privada.
                            </p>
                        </div>

                        <span className="pill pill-success tabular-nums">
                            <span className="status-dot" aria-hidden="true" />
                            {salas.length} {salas.length === 1 ? 'sala ativa' : 'salas ativas'}
                        </span>
                    </div>

                    {/* Bloco Resumo da Economia */}
                    <section className="surface-card lobby-economy-strip" aria-label="Resumo de Fichas e Moedas 21">
                        <div className="lobby-economy-metrics">
                            <div className="lobby-economy-metric">
                                <span className="lobby-economy-label">Fichas disponíveis</span>
                                <strong className="lobby-economy-value tabular-nums">
                                    R$ {formatarMoedaBRL(fichasAtuais)}
                                </strong>
                            </div>

                            <div className="lobby-economy-divider" aria-hidden="true" />

                            <div className="lobby-economy-metric">
                                <span className="lobby-economy-label">Moedas 21</span>
                                <strong className="lobby-economy-value lobby-economy-coin tabular-nums">
                                    {moedas21Atuais.toLocaleString('pt-BR')} {moedas21Atuais === 1 ? 'moeda' : 'moedas'}
                                </strong>
                            </div>

                            <div className="lobby-economy-divider hide-mobile" aria-hidden="true" />

                            <div className="lobby-economy-metric">
                                <span className="lobby-economy-label">Resgate 12h</span>
                                <span className={`pill tabular-nums ${podeResgatarLive ? 'pill-success' : 'pill-neutral'}`}>
                                    <span className="status-dot" aria-hidden="true" />
                                    {podeResgatarLive ? `+${valorResgate} disponível` : `Em ${countdownFormatado}`}
                                </span>
                            </div>
                        </div>

                        <div className="lobby-economy-actions">
                            {podeResgatarLive && (
                                <button
                                    type="button"
                                    onClick={handleResgateRapido}
                                    disabled={resgatando}
                                    className="btn btn-primary btn-sm tabular-nums"
                                >
                                    {resgatando ? 'Resgatando...' : `Resgatar +${valorResgate} fichas`}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={abrirModalEconomia}
                                className="btn btn-soft btn-sm"
                            >
                                Loja 21
                            </button>
                            <Link href="/fichas" className="btn btn-secondary btn-sm">
                                <span>Fichas</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M5 12h14" />
                                    <path d="m12 5 7 7-7 7" />
                                </svg>
                            </Link>
                        </div>
                    </section>

                    {feedbackEconomia && (
                        <div
                            className={`${feedbackEconomia.tipo === 'sucesso' ? 'alert-success' : 'alert-error'} lobby-feedback-alert`}
                            role={feedbackEconomia.tipo === 'sucesso' ? 'status' : 'alert'}
                        >
                            <span>{feedbackEconomia.texto}</span>
                        </div>
                    )}

                    {/* Banner Principal Royal Cobalt */}
                    <section className="banner-brand lobby-banner" aria-label="Criar nova mesa">
                        <div>
                            <p className="banner-eyebrow">
                                PRONTO PARA JOGAR
                            </p>
                            <h2 className="lobby-banner-title">
                                Sua mesa está esperando.
                            </h2>
                            <p className="lobby-banner-copy">
                                Entre em uma sala aberta ou abra uma nova mesa com limite de rodadas personalizado para seus amigos.
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={abrirModalCriar}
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
                        <div className="alert-error lobby-feedback-alert" role="alert">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
                            <button
                                type="button"
                                onClick={() => setFiltro('minhas')}
                                className={`filter-pill tabular-nums ${filtro === 'minhas' ? 'filter-pill-active' : ''}`}
                                aria-pressed={filtro === 'minhas'}
                            >
                                Minhas salas ({minhasSalas.length})
                            </button>
                        </div>

                        <div className="lobby-actions-right">
                            <form onSubmit={handleEntrarPorCodigo} className="lobby-code-form">
                                <label htmlFor="codigo-sala-input" className="sr-only">
                                    Entrar pelo ID da mesa
                                </label>
                                <input
                                    id="codigo-sala-input"
                                    type="number"
                                    min="1"
                                    placeholder="ID da mesa..."
                                    value={codigoEntrada}
                                    onChange={(e) => setCodigoEntrada(e.target.value)}
                                    className="field-input lobby-code-input tabular-nums"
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
                        <div className="surface-card lobby-empty-card">
                            Buscando salas disponíveis...
                        </div>
                    ) : salasFiltradas.length === 0 ? (
                        <div className="surface-card lobby-empty-card">
                            <div className="feature-icon-box lobby-empty-icon">
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="4" y="4" width="12" height="16" rx="2" />
                                    <path d="M8 2h10a2 2 0 0 1 2 2v14" />
                                </svg>
                            </div>
                            <h3 className="lobby-empty-title">
                                {filtro === 'minhas'
                                    ? 'Você ainda não criou ou entrou em nenhuma sala'
                                    : salas.length === 0
                                        ? 'Nenhuma mesa aberta no momento'
                                        : 'Nenhuma sala com jogadores ativos'}
                            </h3>
                            <p className="lobby-empty-desc">
                                {filtro === 'minhas'
                                    ? 'Crie sua própria mesa privada ou entre em qualquer sala disponível.'
                                    : salas.length === 0
                                        ? 'Abra uma nova mesa agora e convide outros participantes.'
                                        : 'Veja todas as salas disponíveis ou crie uma nova mesa.'}
                            </p>
                            {filtro === 'minhas' ? (
                                <div className="lobby-empty-actions">
                                    <button
                                        type="button"
                                        onClick={abrirModalCriar}
                                        className="btn btn-primary"
                                    >
                                        Criar nova mesa
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFiltro('todas')}
                                        className="btn btn-secondary"
                                    >
                                        Explorar todas as salas
                                    </button>
                                </div>
                            ) : salas.length === 0 ? (
                                <button
                                    type="button"
                                    onClick={abrirModalCriar}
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
                                const maxJogadores = Number(sala.maxJogadores) || 12;
                                const participantes = Array.isArray(sala.participantes) ? sala.participantes : [];
                                const alguemJogando = participantes.some(
                                    (p) => p.statusPresenca === 'jogando' || p.jogandoAgora === true
                                );
                                const faseAtiva = ['APOSTAS', 'DISTRIBUICAO', 'TURNOS', 'DEALER'].includes(sala.fase);
                                const emJogo = faseAtiva || alguemJogando;
                                const isMinhas = filtro === 'minhas';
                                const ehCriador = Boolean(sala.ehCriador || (usuario?.id && Number(sala.usuId) === Number(usuario.id)));
                                const usuarioParticipando = Boolean(
                                    sala.usuarioParticipando ||
                                    participantes.some((p) => Number(p.usuId) === Number(usuario?.id))
                                );
                                const salaLotada = Boolean(sala.lotada || totalAtivos >= maxJogadores);
                                const bloqueadaPorLotacao = salaLotada && !usuarioParticipando;

                                return (
                                    <article key={sala.id} className="surface-card surface-card-interactive room-card">
                                        <div>
                                            <div className="room-card-badges">
                                                <div className="room-card-badges-left">
                                                    <span className="pill pill-brand tabular-nums">
                                                        Mesa #{sala.id}
                                                    </span>
                                                    {isMinhas && ehCriador && (
                                                        <span className="pill pill-lavender">Criador</span>
                                                    )}
                                                </div>
                                                <span className={`pill ${salaLotada ? 'pill-warning' : emJogo ? 'pill-success' : 'pill-neutral'}`}>
                                                    <span className="status-dot" aria-hidden="true" />
                                                    {salaLotada ? 'Lotada' : emJogo ? 'Em jogo' : 'Aguardando'}
                                                </span>
                                            </div>

                                            <h3 className="room-card-title">{sala.nome}</h3>

                                            <div className="room-card-meta-row">
                                                <span className="room-card-creator">
                                                    Criada por <strong>{sala.criadorNome}</strong>
                                                </span>
                                                <span className="pill pill-neutral tabular-nums">
                                                    {formatarRodadasBadge(sala)}
                                                </span>
                                            </div>

                                            {/* Participantes da mesa */}
                                            {(isMinhas || participantes.length > 0) && (
                                                <div className="room-participants-box">
                                                    <div className="room-participants-header">
                                                        <span className="room-participants-title">
                                                            Participantes da mesa
                                                        </span>
                                                        <span className="room-participants-count tabular-nums">
                                                            {totalAtivos} / {maxJogadores} {maxJogadores === 1 ? 'jogador' : 'jogadores'}
                                                        </span>
                                                    </div>

                                                    {participantes.length === 0 ? (
                                                        <p className="room-participants-empty">
                                                            Ninguém jogando no momento
                                                        </p>
                                                    ) : (
                                                        <>
                                                            {!alguemJogando && isMinhas && (
                                                                <p className="room-participants-idle-note">
                                                                    Ninguém jogando no momento
                                                                </p>
                                                            )}
                                                            <ul className="room-participants-list">
                                                                {participantes.map((p) => {
                                                                    const badge = resolverPresencaBadge(p);
                                                                    return (
                                                                        <li key={p.parId || p.usuId} className="room-participant-item">
                                                                            <div className="room-participant-left">
                                                                                <span className={`pill room-presence-pill ${badge.className}`}>
                                                                                    <span className="status-dot" aria-hidden="true" />
                                                                                    {badge.label}
                                                                                </span>
                                                                                <span className="room-participant-name">
                                                                                    {p.usuNome}
                                                                                </span>
                                                                            </div>
                                                                            {typeof p.saldo === 'number' && !Number.isNaN(p.saldo) && (
                                                                                <span className="room-participant-balance tabular-nums">
                                                                                    R$ {formatarMoedaBRL(p.saldo)}
                                                                                </span>
                                                                            )}
                                                                        </li>
                                                                    );
                                                                })}
                                                            </ul>
                                                        </>
                                                    )}
                                                </div>
                                            )}

                                            {!isMinhas && participantes.length === 0 && (
                                                <div className="room-card-players-summary">
                                                    <span>Capacidade da mesa</span>
                                                    <strong className="tabular-nums room-card-players-count">
                                                        {totalAtivos} / {maxJogadores}
                                                    </strong>
                                                </div>
                                            )}
                                        </div>

                                        {bloqueadaPorLotacao ? (
                                            <button
                                                type="button"
                                                disabled
                                                className="btn btn-full btn-secondary"
                                                aria-label={`Mesa ${sala.nome} lotada (${totalAtivos} de ${maxJogadores} jogadores)`}
                                            >
                                                <span>Sala lotada ({totalAtivos}/{maxJogadores})</span>
                                            </button>
                                        ) : (
                                            <Link
                                                href={`/mesa/${sala.id}`}
                                                prefetch={false}
                                                className={`btn btn-full ${emJogo ? 'btn-primary' : 'btn-soft'}`}
                                            >
                                                <span>{isMinhas || usuarioParticipando ? 'Acessar sala' : 'Entrar na sala'}</span>
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                    <path d="M5 12h14" />
                                                    <path d="m12 5 7 7-7 7" />
                                                </svg>
                                            </Link>
                                        )}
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
                        <h3 id="modal-criar-sala-titulo" className="modal-create-title">
                            Criar nova mesa
                        </h3>
                        <p className="modal-create-subtitle">
                            Defina o nome, o limite de jogadores (até 12) e a quantidade de rodadas da sua mesa.
                        </p>

                        {erroModal && (
                            <div className="alert-error modal-create-alert" role="alert">
                                <span>{erroModal}</span>
                            </div>
                        )}

                        <form onSubmit={handleCriarSala} className="modal-create-form" noValidate>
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

                            <div className="field-group">
                                <span className="field-label" id="rodadas-selector-label">
                                    Quantidade de rodadas da sala
                                </span>
                                <div
                                    className="rounds-presets-grid"
                                    role="group"
                                    aria-labelledby="rodadas-selector-label"
                                >
                                    {PRESETS_RODADAS.map((preset) => {
                                        const ativo = presetRodadas === preset.id;
                                        return (
                                            <button
                                                key={preset.id}
                                                type="button"
                                                onClick={() => {
                                                    setPresetRodadas(preset.id);
                                                    setErroModal('');
                                                }}
                                                className={`filter-pill tabular-nums ${ativo ? 'filter-pill-active' : ''}`}
                                                aria-pressed={ativo}
                                            >
                                                {preset.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {presetRodadas === 'personalizado' && (
                                    <div className="rounds-custom-wrap">
                                        <label htmlFor="nova-sala-rodadas" className="rounds-custom-hint">
                                            Número de rodadas (1 a 50)
                                        </label>
                                        <input
                                            id="nova-sala-rodadas"
                                            type="number"
                                            min="1"
                                            max="50"
                                            step="1"
                                            required
                                            value={rodadasCustom}
                                            onChange={(e) => {
                                                setRodadasCustom(e.target.value);
                                                setErroModal('');
                                            }}
                                            className="field-input tabular-nums"
                                            placeholder="Ex: 8"
                                        />
                                    </div>
                                )}

                                <p className="rounds-helper-note">
                                    {presetRodadas === 'ilimitada'
                                        ? 'A sala permanecerá aberta sem limite fixo de rodadas.'
                                        : 'Ao atingir a última rodada, a mesa encerra automaticamente após a apuração.'}
                                </p>
                            </div>

                            <div className="field-group">
                                <span className="field-label" id="jogadores-selector-label">
                                    Limite de jogadores na sala (máx. 12)
                                </span>
                                <div
                                    className="rounds-presets-grid"
                                    role="group"
                                    aria-labelledby="jogadores-selector-label"
                                >
                                    {PRESETS_JOGADORES.map((preset) => {
                                        const ativo = presetJogadores === preset.id;
                                        return (
                                            <button
                                                key={preset.id}
                                                type="button"
                                                onClick={() => {
                                                    setPresetJogadores(preset.id);
                                                    setErroModal('');
                                                }}
                                                className={`filter-pill tabular-nums ${ativo ? 'filter-pill-active' : ''}`}
                                                aria-pressed={ativo}
                                            >
                                                {preset.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {presetJogadores === 'personalizado' && (
                                    <div className="rounds-custom-wrap">
                                        <label htmlFor="nova-sala-jogadores" className="rounds-custom-hint">
                                            Máximo de jogadores (1 a 12)
                                        </label>
                                        <input
                                            id="nova-sala-jogadores"
                                            type="number"
                                            min="1"
                                            max="12"
                                            step="1"
                                            required
                                            value={jogadoresCustom}
                                            onChange={(e) => {
                                                setJogadoresCustom(e.target.value);
                                                setErroModal('');
                                            }}
                                            className="field-input tabular-nums"
                                            placeholder="Ex: 6"
                                        />
                                    </div>
                                )}

                                <p className="rounds-helper-note">
                                    Quando a mesa atingir a capacidade escolhida, novos jogadores ficam bloqueados até surgir uma vaga.
                                </p>
                            </div>

                            <div className="modal-create-actions">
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
