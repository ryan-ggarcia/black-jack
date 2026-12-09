'use client';

import React, { useState, useEffect, useRef, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../context/AuthContext';
import { useEconomia } from '../../../context/EconomiaContext';
import { useSocket } from '../../../context/SocketContext';
import AppHeader from '../../../components/AppHeader';
import BetControls from '../../../components/BetControls';
import HandDisplay from '../../../components/HandDisplay';
import { API_BASE_URL } from '../../../utils/apiConfig';
import {
    calcularPontuacaoCartas,
    formatarMoedaBRL,
    round2
} from '../../../utils/blackjackMath';

const FASE_LABELS = {
    AGUARDANDO_JOGADORES: 'Aguardando jogadores',
    AGUARDANDO_REINICIO: 'Aguardando reinício',
    APOSTAS: 'Fase de apostas',
    DISTRIBUICAO: 'Distribuindo cartas',
    TURNOS: 'Em jogo',
    DEALER: 'Turno do dealer',
    FINALIZADA: 'Rodada finalizada'
};

function resolverDeadline(deadlineMsServidor, tempoSegundos, duracaoBaseSegundos = null) {
    const seg = Number(tempoSegundos || 0);
    if (!Number.isFinite(seg) || seg <= 0) {
        return { deadlineMs: null, duracaoMs: 0 };
    }
    const now = Date.now();
    const maxDeadline = now + seg * 1000;
    let deadline = maxDeadline;
    if (typeof deadlineMsServidor === 'number' && Number.isFinite(deadlineMsServidor)) {
        deadline = Math.min(maxDeadline, Math.max(now, deadlineMsServidor));
    }
    const totalSeg = duracaoBaseSegundos ? Math.max(duracaoBaseSegundos, seg) : seg;
    return { deadlineMs: deadline, duracaoMs: totalSeg * 1000 };
}

function inferirResultadoTipo(res) {
    if (!res) return 'derrota';
    if (res.resultadoTipo) return res.resultadoTipo;
    if (res.status === 'Estourou') return 'estourou';
    const premio = Number(res.premio || 0);
    const aposta = Number(res.aposta || 0);
    if (premio > 0 && aposta > 0 && Math.abs(premio - aposta * 2.5) < 0.01) return 'blackjack';
    if (premio > 0 && aposta > 0 && Math.abs(premio - aposta) < 0.01) return 'empate';
    if (premio > 0) return 'vitoria';
    return 'derrota';
}

export default function MesaPage({ params }) {
    const resolvedParams = use(params);
    const salId = resolvedParams.id;

    const router = useRouter();
    const { usuario, token, estaAutenticado, carregando, invalidarSessao } = useAuth();
    const {
        abrirModal: abrirModalEconomia,
        carregarEconomia,
        registrarGanhoMoeda21,
        sincronizarMesaEconomia
    } = useEconomia();
    const {
        socket,
        conectado,
        entrarSala,
        apostar,
        pedirCarta,
        parar,
        dobrar,
        solicitarProximaRodada,
        sairSala,
        sairSalaConfirmado
    } = useSocket();

    const [salaInfo, setSalaInfo] = useState(null);
    const [estadoMesa, setEstadoMesa] = useState({
        fase: 'AGUARDANDO_JOGADORES',
        dealer: { cartas: [], pontuacao: 0, pontuacaoInfo: null },
        jogadores: [],
        jogadorTurnoAtual: null,
        rodId: null,
        maxRodadas: null,
        rodadasRealizadas: 0,
        maxJogadores: null,
        limiteRodadasAtingido: false
    });
    const [estadoMensagem, setEstadoMensagem] = useState('');
    const [apostaRascunho, setApostaRascunho] = useState(0);
    const [ultimaApostaConfirmada, setUltimaApostaConfirmada] = useState(0);
    const [enviandoAposta, setEnviandoAposta] = useState(false);
    const [acaoEmAndamento, setAcaoEmAndamento] = useState(false);
    const [solicitandoProxima, setSolicitandoProxima] = useState(false);
    const [resultadoRodada, setResultadoRodada] = useState(null);

    const [timerState, setTimerState] = useState({ deadlineMs: null, duracaoMs: 0 });
    const [tempoRestante, setTempoRestante] = useState(0);
    const [progressoTimerPct, setProgressoTimerPct] = useState(0);

    const [toast, setToast] = useState(null);
    const toastTimerRef = useRef(null);
    const redirectTimerRef = useRef(null);
    const saiuManualmenteRef = useRef(false);
    const saindoRef = useRef(false);
    const rodIdAtualRef = useRef(null);
    const usuarioIdRef = useRef(usuario?.id);

    useEffect(() => {
        usuarioIdRef.current = usuario?.id;
    }, [usuario?.id]);

    useEffect(() => {
        rodIdAtualRef.current = estadoMesa.rodId;
    }, [estadoMesa.rodId]);

    const mostrarToast = useCallback((texto, tipo = 'info', duracaoMs = 4500) => {
        if (!texto) return;
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
            toastTimerRef.current = null;
        }
        setToast({ id: Date.now(), tipo, texto });
        toastTimerRef.current = setTimeout(() => {
            setToast(null);
            toastTimerRef.current = null;
        }, duracaoMs);
    }, []);

    const limparToast = useCallback(() => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
            toastTimerRef.current = null;
        }
        setToast(null);
    }, []);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
        };
    }, []);

    // Redireciona se não estiver autenticado
    useEffect(() => {
        if (!carregando && !estaAutenticado) {
            router.push('/login');
        }
    }, [carregando, estaAutenticado, router]);

    // Carrega detalhes da sala pela API REST
    useEffect(() => {
        if (!token || !salId) return;

        let ativo = true;
        const carregarDetalhesSala = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/salas/${salId}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                if (res.status === 401 || res.status === 403) {
                    invalidarSessao?.();
                    return;
                }
                const data = await res.json();
                if (!ativo) return;
                if (res.ok) {
                    setSalaInfo(data.sala);
                    setEstadoMesa((prev) => ({
                        ...prev,
                        maxRodadas: data.sala?.maxRodadas !== undefined ? data.sala.maxRodadas : prev.maxRodadas,
                        rodadasRealizadas: data.sala?.rodadasRealizadas !== undefined
                            ? Number(data.sala.rodadasRealizadas)
                            : prev.rodadasRealizadas
                    }));
                } else {
                    router.push('/lobby');
                }
            } catch (err) {
                console.error('Erro ao carregar detalhes da sala:', err);
            }
        };

        carregarDetalhesSala();
        return () => {
            ativo = false;
        };
    }, [salId, token, router, invalidarSessao]);

    // Conexão via WebSocket: anexar TODOS os listeners ANTES de chamar entrarSala
    useEffect(() => {
        if (!socket || !conectado || !salId) return;

        saiuManualmenteRef.current = false;

        const handleSincronizarMesa = (dados) => {
            if (!dados) return;
            if (dados.salId != null && Number(dados.salId) !== Number(salId)) return;

            const listaJogadores = Array.isArray(dados.jogadores) ? dados.jogadores : [];
            const limiteAtingido = Boolean(dados.limiteRodadasAtingido);

            setEstadoMesa((prev) => ({
                fase: dados.fase || 'AGUARDANDO_JOGADORES',
                rodId: dados.rodId ?? null,
                dealer: dados.dealer || { cartas: [], pontuacao: 0, pontuacaoInfo: null },
                jogadores: listaJogadores,
                jogadorTurnoAtual: dados.jogadorTurnoAtual || null,
                maxRodadas: dados.maxRodadas !== undefined ? dados.maxRodadas : prev.maxRodadas,
                rodadasRealizadas: dados.rodadasRealizadas !== undefined
                    ? Number(dados.rodadasRealizadas)
                    : prev.rodadasRealizadas,
                maxJogadores: dados.maxJogadores !== undefined ? Number(dados.maxJogadores) : prev.maxJogadores,
                limiteRodadasAtingido: dados.limiteRodadasAtingido !== undefined
                    ? limiteAtingido
                    : prev.limiteRodadasAtingido
            }));

            const meuJogador = listaJogadores.find((j) => Number(j.usuId) === Number(usuarioIdRef.current));
            if (meuJogador) {
                const payloadSync = {};
                if (typeof meuJogador.totalMoedas21 === 'number') {
                    payloadSync.totalMoedas21 = meuJogador.totalMoedas21;
                }
                if (meuJogador.saldo != null && !Number.isNaN(Number(meuJogador.saldo))) {
                    payloadSync.fichas = Number(meuJogador.saldo);
                }
                if (Object.keys(payloadSync).length > 0) {
                    sincronizarMesaEconomia(payloadSync);
                }
            }

            if (dados.fase === 'FINALIZADA' && dados.ultimoResultado) {
                setResultadoRodada(dados.ultimoResultado);
            } else if (dados.fase !== 'FINALIZADA') {
                setResultadoRodada(null);
            }

            if (
                ['APOSTAS', 'TURNOS', 'FINALIZADA'].includes(dados.fase) &&
                !(dados.fase === 'FINALIZADA' && limiteAtingido) &&
                (dados.tempoRestante > 0 || dados.deadlineMs)
            ) {
                const baseSec = dados.fase === 'APOSTAS' ? 15 : dados.fase === 'TURNOS' ? 20 : 5;
                const seg = dados.tempoRestante > 0 ? Number(dados.tempoRestante) : baseSec;
                setTimerState(resolverDeadline(dados.deadlineMs, seg, baseSec));
            } else {
                setTimerState({ deadlineMs: null, duracaoMs: 0 });
            }

            setEnviandoAposta(false);
            setAcaoEmAndamento(false);
            setSolicitandoProxima(false);
        };

        const handleEstadoJogo = (dados) => {
            if (!dados) return;
            setTimerState({ deadlineMs: null, duracaoMs: 0 });
            setEnviandoAposta(false);
            setAcaoEmAndamento(false);
            setSolicitandoProxima(false);
            if (dados.mensagem) {
                setEstadoMensagem(dados.mensagem);
            }
            if (dados.fase === 'AGUARDANDO_JOGADORES' || dados.fase === 'AGUARDANDO_REINICIO') {
                setResultadoRodada(null);
                setApostaRascunho(0);
            }
            setEstadoMesa((prev) => ({
                ...prev,
                fase: dados.fase || prev.fase,
                rodId: dados.rodId !== undefined ? dados.rodId : prev.rodId,
                jogadorTurnoAtual: null
            }));
        };

        const handleFaseApostasIniciada = (dados) => {
            if (!dados) return;
            setResultadoRodada(null);
            setEstadoMensagem('');
            setEnviandoAposta(false);
            setAcaoEmAndamento(false);
            setSolicitandoProxima(false);
            setTimerState(resolverDeadline(dados.deadlineMs, dados.tempoSegundos || 15, 15));

            const elegiveis = Array.isArray(dados.participantesElegiveis) ? dados.participantesElegiveis : [];
            const meuElegivel = elegiveis.find((p) => Number(p.usuId) === Number(usuarioIdRef.current));
            if (meuElegivel && meuElegivel.saldo != null && !Number.isNaN(Number(meuElegivel.saldo))) {
                sincronizarMesaEconomia({ fichas: Number(meuElegivel.saldo) });
            }

            setEstadoMesa((prev) => {
                const elegiveisMap = new Map(elegiveis.map((p) => [p.parId, p]));

                const existentesIds = new Set();
                const atualizados = prev.jogadores.map((j) => {
                    existentesIds.add(j.parId);
                    const info = elegiveisMap.get(j.parId);
                    return {
                        ...j,
                        saldo: info ? info.saldo : j.saldo,
                        aposta: 0,
                        cartas: [],
                        pontuacao: 0,
                        pontuacaoInfo: null,
                        status: 'Aguardando',
                        podeDobrar: false,
                        resultadoTipo: null,
                        premio: 0,
                        lucroLiquido: 0,
                        moeda21Ganha: 0
                    };
                });

                for (const p of elegiveis) {
                    if (!existentesIds.has(p.parId)) {
                        atualizados.push({
                            parId: p.parId,
                            usuId: p.usuId,
                            usuNome: p.usuNome,
                            saldo: p.saldo,
                            ordem: p.ordem,
                            aposta: 0,
                            cartas: [],
                            pontuacao: 0,
                            pontuacaoInfo: null,
                            status: 'Aguardando',
                            podeDobrar: false,
                            resultadoTipo: null,
                            premio: 0,
                            lucroLiquido: 0,
                            moeda21Ganha: 0
                        });
                    }
                }

                return {
                    ...prev,
                    fase: 'APOSTAS',
                    rodId: dados.rodId ?? prev.rodId,
                    dealer: { cartas: [], pontuacao: 0, pontuacaoInfo: null },
                    jogadorTurnoAtual: null,
                    jogadores: atualizados,
                    maxRodadas: dados.maxRodadas !== undefined ? dados.maxRodadas : prev.maxRodadas,
                    rodadasRealizadas: dados.rodadasRealizadas !== undefined
                        ? Number(dados.rodadasRealizadas)
                        : prev.rodadasRealizadas,
                    limiteRodadasAtingido: Boolean(dados.limiteRodadasAtingido)
                };
            });
        };

        const handleApostaRegistrada = (dados) => {
            if (!dados) return;
            if (dados.rodId != null && rodIdAtualRef.current != null && Number(dados.rodId) !== Number(rodIdAtualRef.current)) {
                return;
            }
            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && Number(dados.rodId) !== Number(prev.rodId)) {
                    return prev;
                }
                return {
                    ...prev,
                    jogadores: prev.jogadores.map((j) =>
                        Number(j.parId) === Number(dados.parId)
                            ? {
                                ...j,
                                aposta: Number(dados.valor),
                                saldo: Number(dados.novoSaldo),
                                status: prev.fase === 'APOSTAS' ? 'Apostou' : j.status
                            }
                            : j
                    )
                };
            });

            if (dados.usuId != null && Number(dados.usuId) === Number(usuarioIdRef.current)) {
                setEnviandoAposta(false);
                if (dados.novoSaldo != null && !Number.isNaN(Number(dados.novoSaldo))) {
                    sincronizarMesaEconomia({ fichas: Number(dados.novoSaldo) });
                }
                if (!dados.dobrada && Number(dados.valor) >= 10) {
                    setUltimaApostaConfirmada(Number(dados.valor));
                }
            }
        };

        const handleFaseDistribuicaoIniciada = (dados) => {
            setTimerState({ deadlineMs: null, duracaoMs: 0 });
            setEnviandoAposta(false);
            setEstadoMesa((prev) => ({
                ...prev,
                fase: 'DISTRIBUICAO',
                rodId: dados?.rodId ?? prev.rodId
            }));
        };

        const handleTurnoJogadorIniciado = (dados) => {
            if (!dados) return;
            setAcaoEmAndamento(false);
            setTimerState(resolverDeadline(dados.deadlineMs, dados.tempoSegundos || 20, 20));
            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }
                return {
                    ...prev,
                    fase: 'TURNOS',
                    jogadorTurnoAtual: dados,
                    jogadores: prev.jogadores.map((j) =>
                        j.parId === dados.parId
                            ? {
                                ...j,
                                status: j.status === 'Apostou' || j.status === 'Aguardando' ? 'Jogando' : j.status,
                                podeDobrar: Boolean(dados.podeDobrar)
                            }
                            : j
                    )
                };
            });
        };

        const handleBlackjackNatural = (dados) => {
            if (!dados) return;
            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }
                return {
                    ...prev,
                    jogadores: prev.jogadores.map((j) =>
                        j.parId === dados.parId
                            ? {
                                ...j,
                                status: 'Blackjack!',
                                pontuacao: 21,
                                pontuacaoInfo: dados.pontuacaoInfo || {
                                    soma: 21,
                                    somaMinima: 11,
                                    isSoft: true,
                                    estourou: false,
                                    blackjack: true,
                                    temOculta: false
                                },
                                podeDobrar: false
                            }
                            : j
                    )
                };
            });
        };

        const handleCartaDistribuida = (dados) => {
            if (!dados) return;
            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }

                let eraJogadorLogado = false;
                const jogadoresAtualizados = prev.jogadores.map((j) => {
                    if (j.parId !== dados.parId) return j;
                    if (j.usuId === usuarioIdRef.current) eraJogadorLogado = true;

                    const novasCartas = [...(j.cartas || []), dados.carta];
                    const calcInfo = dados.pontuacaoInfo || calcularPontuacaoCartas(novasCartas);
                    const estourou = Boolean(dados.estourou ?? calcInfo.estourou);

                    return {
                        ...j,
                        cartas: novasCartas,
                        pontuacao: dados.soma ?? calcInfo.soma,
                        pontuacaoInfo: calcInfo,
                        podeDobrar: Boolean(dados.podeDobrar && novasCartas.length === 2),
                        status: estourou ? 'Estourou' : j.status
                    };
                });

                if (eraJogadorLogado && !dados.estourou && Number(dados.soma) !== 21) {
                    setAcaoEmAndamento(false);
                }

                const turnoAtualizado =
                    prev.jogadorTurnoAtual && prev.jogadorTurnoAtual.parId === dados.parId
                        ? { ...prev.jogadorTurnoAtual, podeDobrar: Boolean(dados.podeDobrar) }
                        : prev.jogadorTurnoAtual;

                return {
                    ...prev,
                    jogadores: jogadoresAtualizados,
                    jogadorTurnoAtual: turnoAtualizado
                };
            });
        };

        const handleJogadorEstourou = (dados) => {
            if (!dados) return;
            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }
                return {
                    ...prev,
                    jogadores: prev.jogadores.map((j) => {
                        if (j.parId !== dados.parId) return j;
                        const infoBase = dados.pontuacaoInfo || j.pontuacaoInfo || calcularPontuacaoCartas(j.cartas);
                        return {
                            ...j,
                            status: 'Estourou',
                            pontuacao: dados.soma ?? infoBase.soma,
                            pontuacaoInfo: { ...infoBase, estourou: true, soma: dados.soma ?? infoBase.soma },
                            podeDobrar: false
                        };
                    })
                };
            });
        };

        const handleJogadorParou = (dados) => {
            if (!dados) return;
            const statusFinal =
                dados.motivo === '21'
                    ? '21!'
                    : dados.motivo === 'dobrar'
                        ? 'Dobrou'
                        : 'Parou';

            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }
                return {
                    ...prev,
                    jogadores: prev.jogadores.map((j) => {
                        if (j.parId !== dados.parId) return j;
                        // NUNCA sobrescrever Estourou nem Blackjack!
                        if (j.status === 'Estourou' || j.status === 'Blackjack!') {
                            return { ...j, podeDobrar: false };
                        }
                        return { ...j, status: statusFinal, podeDobrar: false };
                    })
                };
            });
        };

        const handleDealerCartaRevelada = (dados) => {
            if (!dados) return;
            setTimerState({ deadlineMs: null, duracaoMs: 0 });
            setAcaoEmAndamento(false);

            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }
                const cartas = Array.isArray(dados.cartas) ? dados.cartas : prev.dealer.cartas;
                const info = dados.pontuacaoInfo || calcularPontuacaoCartas(cartas);
                return {
                    ...prev,
                    fase: 'DEALER',
                    jogadorTurnoAtual: null,
                    dealer: {
                        cartas,
                        pontuacao: dados.soma ?? info.soma,
                        pontuacaoInfo: info
                    }
                };
            });
        };

        const handleDealerHit = (dados) => {
            if (!dados) return;
            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }
                const novasCartas = [...(prev.dealer?.cartas || []), dados.carta];
                const info = dados.pontuacaoInfo || calcularPontuacaoCartas(novasCartas);
                return {
                    ...prev,
                    dealer: {
                        cartas: novasCartas,
                        pontuacao: dados.soma ?? info.soma,
                        pontuacaoInfo: info
                    }
                };
            });
        };

        const handleRodadaFinalizada = (dados) => {
            if (!dados) return;
            setAcaoEmAndamento(false);
            setEnviandoAposta(false);
            setSolicitandoProxima(false);

            const maxRod = dados.maxRodadas !== undefined ? dados.maxRodadas : null;
            const rodRealizadas = dados.rodadasRealizadas !== undefined ? Number(dados.rodadasRealizadas) : null;
            const limiteAtingido = Boolean(dados.limiteRodadasAtingido) ||
                (maxRod !== null && rodRealizadas !== null && rodRealizadas >= Number(maxRod));

            if (limiteAtingido) {
                setTimerState({ deadlineMs: null, duracaoMs: 0 });
            } else {
                const proxSeg = Number(dados.tempoProximaRodada || 5);
                setTimerState(resolverDeadline(dados.deadlineMs, proxSeg, proxSeg));
            }
            setResultadoRodada(dados);

            const resultadosList = Array.isArray(dados.resultados) ? dados.resultados : [];
            const meuResultado = resultadosList.find((r) => Number(r.usuId) === Number(usuarioIdRef.current));
            if (meuResultado) {
                const payloadSyncFim = {};
                if (meuResultado.saldoFinal != null && !Number.isNaN(Number(meuResultado.saldoFinal))) {
                    payloadSyncFim.fichas = Number(meuResultado.saldoFinal);
                }
                if (typeof meuResultado.totalMoedas21 === 'number') {
                    payloadSyncFim.totalMoedas21 = meuResultado.totalMoedas21;
                }
                if (Object.keys(payloadSyncFim).length > 0) {
                    sincronizarMesaEconomia(payloadSyncFim);
                }
            }

            const ganheiMoeda21 = Boolean(
                meuResultado &&
                (meuResultado.moeda21Ganha === true || Number(meuResultado.moeda21Ganha || 0) > 0)
            );

            if (ganheiMoeda21) {
                mostrarToast(
                    '21 completo! Você ganhou +1 Moeda 21 para trocar por fichas.',
                    'sucesso',
                    5500
                );
                registrarGanhoMoeda21({
                    totalMoedas21: meuResultado.totalMoedas21 !== undefined
                        ? Number(meuResultado.totalMoedas21)
                        : undefined,
                    salId,
                    rodId: dados.rodId ?? rodIdAtualRef.current
                });
            }
            carregarEconomia({ silencioso: true });

            setEstadoMesa((prev) => {
                if (dados.rodId != null && prev.rodId != null && dados.rodId !== prev.rodId) {
                    return prev;
                }

                const resultadosPorParId = new Map(resultadosList.map((r) => [r.parId, r]));
                const resultadosPorUsuId = new Map(resultadosList.map((r) => [r.usuId, r]));

                const jogadoresAtualizados = prev.jogadores.map((j) => {
                    const res = resultadosPorParId.get(j.parId) || resultadosPorUsuId.get(j.usuId);
                    if (!res) return { ...j, podeDobrar: false, moeda21Ganha: 0 };

                    const tipo = inferirResultadoTipo(res);
                    const premio = Number(res.premio ?? 0);
                    const lucro = res.lucroLiquido !== undefined
                        ? Number(res.lucroLiquido)
                        : round2(premio - Number(res.aposta ?? j.aposta ?? 0));
                    const moedaGanha = res.moeda21Ganha === true ? 1 : Number(res.moeda21Ganha || 0);

                    return {
                        ...j,
                        saldo: res.saldoFinal != null ? Number(res.saldoFinal) : j.saldo,
                        status: res.status || j.status,
                        resultadoTipo: tipo,
                        premio,
                        lucroLiquido: lucro,
                        resultadoMensagem: res.mensagem || '',
                        moeda21Ganha: moedaGanha,
                        totalMoedas21: res.totalMoedas21 !== undefined ? Number(res.totalMoedas21) : j.totalMoedas21,
                        podeDobrar: false
                    };
                });

                const dealerCartas = prev.dealer?.cartas || [];
                const dealerInfo =
                    dados.dealerPontuacaoInfo ||
                    (dealerCartas.length > 0 ? calcularPontuacaoCartas(dealerCartas) : prev.dealer?.pontuacaoInfo);

                const maxEfetivo = dados.maxRodadas !== undefined ? dados.maxRodadas : prev.maxRodadas;
                const realizadasEfetivo = dados.rodadasRealizadas !== undefined
                    ? Number(dados.rodadasRealizadas)
                    : prev.rodadasRealizadas;
                const limiteFinal = Boolean(dados.limiteRodadasAtingido) ||
                    (maxEfetivo !== null && realizadasEfetivo >= Number(maxEfetivo));

                return {
                    ...prev,
                    fase: 'FINALIZADA',
                    jogadorTurnoAtual: null,
                    maxRodadas: maxEfetivo,
                    rodadasRealizadas: realizadasEfetivo,
                    limiteRodadasAtingido: limiteFinal,
                    dealer: {
                        ...prev.dealer,
                        pontuacao: dados.somaDealer ?? prev.dealer?.pontuacao ?? 0,
                        pontuacaoInfo: dealerInfo
                    },
                    jogadores: jogadoresAtualizados
                };
            });
        };

        const handleMensagemMesa = (dados) => {
            if (!dados || !dados.texto) return;
            if (dados.rodId != null && rodIdAtualRef.current != null && dados.rodId !== rodIdAtualRef.current) {
                return;
            }
            mostrarToast(dados.texto, dados.tipo || 'info', 4500);
        };

        const handleErroJogo = (dados) => {
            setEnviandoAposta(false);
            setAcaoEmAndamento(false);
            setSolicitandoProxima(false);
            mostrarToast(dados?.mensagem || 'Operação não permitida no momento.', 'erro', 5000);
        };

        const handleSalaEncerrada = (dados) => {
            saiuManualmenteRef.current = true;
            setTimerState({ deadlineMs: null, duracaoMs: 0 });
            let msg = 'Esta sala foi fechada automaticamente após 12 horas sem movimentação.';
            let tipoToast = 'alerta';

            if (dados?.motivo === 'limite_rodadas') {
                msg = dados.mensagem || 'Sala encerrada: o limite de rodadas da mesa foi atingido.';
                tipoToast = 'info';
            } else if (dados?.motivo === 'nao_encontrada') {
                msg = dados.mensagem || 'Sala não encontrada ou já encerrada.';
                tipoToast = 'erro';
            } else if (dados?.mensagem) {
                msg = dados.mensagem;
            }

            mostrarToast(msg, tipoToast, 4500);
            if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
            redirectTimerRef.current = setTimeout(() => {
                router.push('/lobby');
            }, 2500);
        };

        // 1. Anexa TODOS os listeners antes de entrar na sala
        socket.on('sincronizar_mesa', handleSincronizarMesa);
        socket.on('estado_jogo', handleEstadoJogo);
        socket.on('fase_apostas_iniciada', handleFaseApostasIniciada);
        socket.on('aposta_registrada', handleApostaRegistrada);
        socket.on('fase_distribuicao_iniciada', handleFaseDistribuicaoIniciada);
        socket.on('turno_jogador_iniciado', handleTurnoJogadorIniciado);
        socket.on('blackjack_natural', handleBlackjackNatural);
        socket.on('carta_distribuida', handleCartaDistribuida);
        socket.on('jogador_estourou', handleJogadorEstourou);
        socket.on('jogador_stand', handleJogadorParou);
        socket.on('jogador_autostand', handleJogadorParou);
        socket.on('dealer_carta_revelada', handleDealerCartaRevelada);
        socket.on('dealer_hit', handleDealerHit);
        socket.on('rodada_finalizada', handleRodadaFinalizada);
        socket.on('mensagem_mesa', handleMensagemMesa);
        socket.on('erro_jogo', handleErroJogo);
        socket.on('sala_encerrada', handleSalaEncerrada);

        // 2. Emite entrar_sala após todos os listeners estarem prontos
        entrarSala(salId);

        return () => {
            socket.off('sincronizar_mesa', handleSincronizarMesa);
            socket.off('estado_jogo', handleEstadoJogo);
            socket.off('fase_apostas_iniciada', handleFaseApostasIniciada);
            socket.off('aposta_registrada', handleApostaRegistrada);
            socket.off('fase_distribuicao_iniciada', handleFaseDistribuicaoIniciada);
            socket.off('turno_jogador_iniciado', handleTurnoJogadorIniciado);
            socket.off('blackjack_natural', handleBlackjackNatural);
            socket.off('carta_distribuida', handleCartaDistribuida);
            socket.off('jogador_estourou', handleJogadorEstourou);
            socket.off('jogador_stand', handleJogadorParou);
            socket.off('jogador_autostand', handleJogadorParou);
            socket.off('dealer_carta_revelada', handleDealerCartaRevelada);
            socket.off('dealer_hit', handleDealerHit);
            socket.off('rodada_finalizada', handleRodadaFinalizada);
            socket.off('mensagem_mesa', handleMensagemMesa);
            socket.off('erro_jogo', handleErroJogo);
            socket.off('sala_encerrada', handleSalaEncerrada);

            if (!saiuManualmenteRef.current && socket.connected) {
                sairSala(salId);
            }
        };
    }, [
        socket,
        conectado,
        salId,
        entrarSala,
        sairSala,
        mostrarToast,
        router,
        carregarEconomia,
        registrarGanhoMoeda21,
        sincronizarMesaEconomia
    ]);

    // Timer determinístico baseado em deadlineMs (polling de 250ms, zero drift)
    useEffect(() => {
        if (!timerState.deadlineMs) {
            setTempoRestante(0);
            setProgressoTimerPct(0);
            return;
        }

        const atualizarTimer = () => {
            const restanteMs = Math.max(0, timerState.deadlineMs - Date.now());
            const segundos = Math.ceil(restanteMs / 1000);
            const pct = timerState.duracaoMs > 0
                ? Math.max(0, Math.min(100, (restanteMs / timerState.duracaoMs) * 100))
                : 0;
            setTempoRestante(segundos);
            setProgressoTimerPct(pct);
        };

        atualizarTimer();
        const interval = setInterval(atualizarTimer, 250);
        return () => clearInterval(interval);
    }, [timerState]);

    const participanteLogado = estadoMesa.jogadores.find((j) => j.usuId === usuario?.id);
    const saldoAnteriorRef = useRef(null);

    useEffect(() => {
        const saldoAtual = participanteLogado ? Number(participanteLogado.saldo) : null;
        const saldoAnterior = saldoAnteriorRef.current;
        if (saldoAtual !== null) {
            saldoAnteriorRef.current = saldoAtual;
        }
        if (
            conectado &&
            saldoAnterior !== null &&
            saldoAnterior < 10 &&
            saldoAtual !== null &&
            saldoAtual >= 10
        ) {
            if (estadoMesa.fase === 'AGUARDANDO_JOGADORES') {
                entrarSala(salId);
            } else if (estadoMesa.fase === 'AGUARDANDO_REINICIO') {
                solicitarProximaRodada(salId);
            }
        }
    }, [participanteLogado?.saldo, estadoMesa.fase, conectado, salId, entrarSala, solicitarProximaRodada]);

    const eMeuTurno = estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual?.usuId === usuario?.id;
    const apostaConfirmada = Number(participanteLogado?.aposta || 0);
    const jaApostei = apostaConfirmada > 0;

    const podeDobrarEfetivo = Boolean(
        eMeuTurno &&
        participanteLogado?.cartas?.length === 2 &&
        Number(participanteLogado?.aposta) > 0 &&
        Number(participanteLogado?.saldo) >= Number(participanteLogado?.aposta) &&
        (estadoMesa.jogadorTurnoAtual?.podeDobrar ?? true)
    );

    const handleConfirmarAposta = useCallback((valor) => {
        if (estadoMesa.fase !== 'APOSTAS' || enviandoAposta || jaApostei) return;
        const val = round2(valor);
        if (val < 10) return;
        setEnviandoAposta(true);
        const enviado = apostar(salId, val);
        if (!enviado) {
            setEnviandoAposta(false);
            mostrarToast('Conexão indisponível no momento. Aguarde reconectar.', 'alerta');
        }
    }, [estadoMesa.fase, enviandoAposta, jaApostei, apostar, salId, mostrarToast]);

    const handlePedirCarta = useCallback(() => {
        if (!eMeuTurno || acaoEmAndamento) return;
        setAcaoEmAndamento(true);
        if (!pedirCarta(salId)) {
            setAcaoEmAndamento(false);
            mostrarToast('Conexão indisponível no momento.', 'alerta');
        }
    }, [eMeuTurno, acaoEmAndamento, pedirCarta, salId, mostrarToast]);

    const handleParar = useCallback(() => {
        if (!eMeuTurno || acaoEmAndamento) return;
        setAcaoEmAndamento(true);
        if (!parar(salId)) {
            setAcaoEmAndamento(false);
            mostrarToast('Conexão indisponível no momento.', 'alerta');
        }
    }, [eMeuTurno, acaoEmAndamento, parar, salId, mostrarToast]);

    const handleDobrar = useCallback(() => {
        if (!podeDobrarEfetivo || acaoEmAndamento) return;
        setAcaoEmAndamento(true);
        if (!dobrar(salId)) {
            setAcaoEmAndamento(false);
            mostrarToast('Conexão indisponível no momento.', 'alerta');
        }
    }, [podeDobrarEfetivo, acaoEmAndamento, dobrar, salId, mostrarToast]);

    const handleSolicitarProximaRodada = useCallback(() => {
        if (solicitandoProxima) return;
        setSolicitandoProxima(true);
        if (!solicitarProximaRodada(salId)) {
            setSolicitandoProxima(false);
            mostrarToast('Conexão indisponível no momento.', 'alerta');
        }
    }, [solicitandoProxima, solicitarProximaRodada, salId, mostrarToast]);

    const handleSair = useCallback(async () => {
        if (saindoRef.current) return;
        saindoRef.current = true;
        saiuManualmenteRef.current = true;
        try {
            const confirmado = await sairSalaConfirmado(salId);
            if (!confirmado && token) {
                await fetch(`${API_BASE_URL}/api/salas/${salId}/sair`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}` }
                }).catch(() => null);
            }
        } finally {
            router.push('/lobby');
        }
    }, [sairSalaConfirmado, salId, token, router]);

    // Atalhos de teclado H (Pedir), S (Parar) e D (Dobrar) durante o turno do jogador
    useEffect(() => {
        if (!eMeuTurno) return;

        const handleKey = (event) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            const target = event.target;
            const tag = target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
                return;
            }

            const key = event.key.toLowerCase();
            if (key === 'h') {
                event.preventDefault();
                handlePedirCarta();
            } else if (key === 's') {
                event.preventDefault();
                handleParar();
            } else if (key === 'd' && podeDobrarEfetivo) {
                event.preventDefault();
                handleDobrar();
            }
        };

        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [eMeuTurno, podeDobrarEfetivo, handlePedirCarta, handleParar, handleDobrar]);

    const faseFormatada = FASE_LABELS[estadoMesa.fase] || estadoMesa.fase.replaceAll('_', ' ');
    const apostaExibida = apostaConfirmada > 0
        ? apostaConfirmada
        : (estadoMesa.fase === 'APOSTAS' ? apostaRascunho : 0);

    const rotuloApostaMetric = apostaConfirmada > 0
        ? 'Aposta na mesa'
        : (estadoMesa.fase === 'APOSTAS' ? 'Aposta preparada' : 'Aposta na mesa');

    const meuResultadoRodada = resultadoRodada?.resultados?.find(
        (r) => r.usuId === usuario?.id || (participanteLogado && r.parId === participanteLogado.parId)
    );

    const maxJogadoresEfetivo = Number(estadoMesa.maxJogadores ?? salaInfo?.maxJogadores ?? 12);
    const maxRodadasEfetivo = estadoMesa.maxRodadas ?? salaInfo?.maxRodadas ?? null;
    const rodadasRealizadasEfetivo = Number(estadoMesa.rodadasRealizadas ?? salaInfo?.rodadasRealizadas ?? 0);
    const limiteRodadasAtingido = Boolean(
        estadoMesa.limiteRodadasAtingido ||
        resultadoRodada?.limiteRodadasAtingido ||
        (maxRodadasEfetivo !== null && rodadasRealizadasEfetivo >= Number(maxRodadasEfetivo))
    );

    const rodadaAtualNumero = maxRodadasEfetivo !== null
        ? estadoMesa.fase === 'FINALIZADA'
            ? Math.min(Number(maxRodadasEfetivo), Math.max(1, rodadasRealizadasEfetivo))
            : ['APOSTAS', 'DISTRIBUICAO', 'TURNOS', 'DEALER'].includes(estadoMesa.fase)
                ? Math.min(Number(maxRodadasEfetivo), rodadasRealizadasEfetivo + 1)
                : Math.min(Number(maxRodadasEfetivo), rodadasRealizadasEfetivo + (estadoMesa.rodId ? 1 : 0))
        : null;

    const eUltimaRodada = Boolean(
        maxRodadasEfetivo !== null &&
        (limiteRodadasAtingido || (rodadaAtualNumero !== null && rodadaAtualNumero >= Number(maxRodadasEfetivo) && rodadaAtualNumero > 0))
    );

    const meuGanhouMoeda21 = Boolean(
        meuResultadoRodada &&
        (meuResultadoRodada.moeda21Ganha === true || Number(meuResultadoRodada.moeda21Ganha || 0) > 0)
    );

    const mostrarControlesAposta =
        estadoMesa.fase === 'APOSTAS' ||
        (['AGUARDANDO_JOGADORES', 'AGUARDANDO_REINICIO'].includes(estadoMesa.fase) &&
            Boolean(participanteLogado) &&
            Number(participanteLogado.saldo) < 10);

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
                tableMoedas21={
                    participanteLogado && typeof participanteLogado.totalMoedas21 === 'number'
                        ? participanteLogado.totalMoedas21
                        : undefined
                }
            />

            {/* Toast Flutuante Fixo (Zero Layout Shift) */}
            {toast && (
                <div
                    className={`table-toast table-toast-${toast.tipo}`}
                    role={toast.tipo === 'erro' ? 'alert' : 'status'}
                    aria-live="polite"
                >
                    <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        style={{ flexShrink: 0 }}
                    >
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 8v4" />
                        <path d="M12 16h.01" />
                    </svg>
                    <span className="table-toast-text">{toast.texto}</span>
                    <button
                        type="button"
                        onClick={limparToast}
                        className="table-toast-close"
                        aria-label="Fechar aviso"
                    >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                        </svg>
                    </button>
                </div>
            )}

            {/* Sub-barra informativa da mesa */}
            <div className="table-subbar">
                <div className="table-subbar-inner">
                    <div className="table-subbar-group">
                        <h1 className="table-room-title">
                            {salaInfo?.nome || `Mesa #${salId}`}
                        </h1>
                        <span className="pill pill-lavender">{faseFormatada}</span>
                        {tempoRestante > 0 && ['APOSTAS', 'TURNOS', 'FINALIZADA'].includes(estadoMesa.fase) && (
                            <span className="pill pill-brand tabular-nums">
                                {tempoRestante}s
                            </span>
                        )}
                    </div>

                    <div className="table-subbar-group">
                        <span className="tabular-nums table-subbar-meta">
                            {estadoMesa.jogadores.length} / {maxJogadoresEfetivo} {maxJogadoresEfetivo === 1 ? 'jogador' : 'jogadores'}
                        </span>
                        {maxRodadasEfetivo !== null && Number(maxRodadasEfetivo) > 0 ? (
                            <span
                                className={`pill tabular-nums ${eUltimaRodada ? 'pill-warning' : 'pill-neutral'}`}
                                title={eUltimaRodada ? 'Esta é a rodada final da mesa' : 'Progresso de rodadas da mesa'}
                            >
                                {limiteRodadasAtingido
                                    ? `Rodada ${maxRodadasEfetivo} / ${maxRodadasEfetivo} (Final)`
                                    : eUltimaRodada
                                        ? `Última rodada (${rodadaAtualNumero} / ${maxRodadasEfetivo})`
                                        : `Rodada ${rodadaAtualNumero} / ${maxRodadasEfetivo}`}
                            </span>
                        ) : (
                            estadoMesa.rodId && (
                                <span className="tabular-nums table-subbar-round">
                                    RODADA #{estadoMesa.rodId}
                                </span>
                            )
                        )}
                        <span className={`pill ${conectado ? 'pill-success' : 'pill-warning'}`}>
                            <span className="status-dot" aria-hidden="true" />
                            {conectado ? 'Conectado' : 'Reconectando'}
                        </span>
                    </div>
                </div>
            </div>

            {/* Feltro da Mesa */}
            <main className="table-stage">
                <div className="bj-table-felt">
                    {/* Zona do Dealer com Badge Automático */}
                    <section className="bj-dealer-zone" aria-label="Mão do Dealer">
                        <HandDisplay
                            variant="dealer"
                            label="DEALER"
                            cartas={estadoMesa.dealer?.cartas || []}
                            pontuacaoInfo={estadoMesa.dealer?.pontuacaoInfo}
                            rodId={estadoMesa.rodId}
                            parId="dealer"
                            emptyLabel="Dealer"
                        />
                    </section>

                    {/* Centro do Feltro */}
                    <div className="bj-center-info">
                        <div className="bj-watermark-title">BLACKJACK PAGA 3:2</div>
                        <div className="bj-watermark-sub">Dealer compra até 16 e para com 17+</div>

                        {estadoMesa.fase === 'APOSTAS' && (
                            <div className="bj-phase-banner">
                                <span className="pill pill-lavender tabular-nums">
                                    {jaApostei
                                        ? `Aposta confirmada • Aguardando mesa${tempoRestante > 0 ? ` (${tempoRestante}s)` : ''}`
                                        : `Faça sua aposta${tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}`}
                                </span>
                                {tempoRestante > 0 && (
                                    <div className="phase-progress-track" aria-hidden="true">
                                        <div
                                            className="phase-progress-fill"
                                            style={{ width: `${progressoTimerPct}%` }}
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        {estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual && (
                            eMeuTurno ? (
                                <span className="pill pill-neutral" style={{ marginTop: 'var(--space-1)' }}>
                                    Sua vez: Pedir (H), Parar (S){podeDobrarEfetivo ? ' ou Dobrar (D)' : ''}
                                </span>
                            ) : (
                                <span className="pill pill-lavender tabular-nums" style={{ marginTop: 'var(--space-1)' }}>
                                    Vez de {estadoMesa.jogadorTurnoAtual.usuNome}
                                    {tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}
                                </span>
                            )
                        )}

                        {estadoMesa.fase === 'FINALIZADA' && resultadoRodada && (
                            <div className="bj-round-summary-stack">
                                <div className="bj-round-summary" role="status" aria-live="polite">
                                    <span className="bj-round-summary-dealer tabular-nums">
                                        Crupiê: <strong>{resultadoRodada.somaDealer} pts</strong>
                                        {resultadoRodada.dealerEstourou
                                            ? ' (Estourou)'
                                            : resultadoRodada.dealerBlackjack
                                                ? ' (Blackjack)'
                                                : ''}
                                    </span>
                                    {meuResultadoRodada && (
                                        <span className="bj-round-summary-sep" aria-hidden="true">&bull;</span>
                                    )}
                                    {meuResultadoRodada && (
                                        <span className="bj-round-summary-self tabular-nums">
                                            {meuResultadoRodada.mensagem || 'Rodada encerrada'}
                                        </span>
                                    )}
                                    {meuGanhouMoeda21 && (
                                        <span className="pill pill-warning bj-coin21-pill tabular-nums">
                                            +1 Moeda 21
                                        </span>
                                    )}
                                </div>
                                {limiteRodadasAtingido && (
                                    <div className="bj-round-limit-notice" role="status">
                                        Última rodada concluída — a sala será encerrada em instantes.
                                    </div>
                                )}
                            </div>
                        )}

                        {(estadoMesa.fase === 'AGUARDANDO_JOGADORES' || estadoMesa.fase === 'AGUARDANDO_REINICIO') && (
                            <span className="pill pill-neutral" style={{ marginTop: 'var(--space-1)' }}>
                                {estadoMensagem || (estadoMesa.fase === 'AGUARDANDO_REINICIO'
                                    ? 'Aguardando reinício da rodada...'
                                    : 'Aguardando participantes elegíveis para iniciar...')}
                            </span>
                        )}
                    </div>

                    {/* Assentos dos Jogadores */}
                    <section className="bj-seats-grid" aria-label="Participantes na mesa">
                        {estadoMesa.jogadores.map((jogador) => {
                            const eEsteJogador = jogador.usuId === usuario?.id;
                            const eTurnoDeste = estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual?.parId === jogador.parId;
                            const estourou = jogador.status === 'Estourou' || jogador.resultadoTipo === 'estourou';
                            const isFinalizada = estadoMesa.fase === 'FINALIZADA';

                            const seatClassNames = [
                                'bj-seat',
                                eEsteJogador ? 'bj-seat-self' : '',
                                eTurnoDeste ? 'bj-seat-active' : ''
                            ].filter(Boolean).join(' ');

                            const tipoRes = isFinalizada
                                ? (jogador.resultadoTipo || (estourou ? 'estourou' : null))
                                : null;

                            let resultBadgeNode = null;
                            if (isFinalizada && tipoRes) {
                                if (tipoRes === 'blackjack') {
                                    resultBadgeNode = (
                                        <span className="seat-result-badge seat-result-bj tabular-nums">
                                            Blackjack +R$ {formatarMoedaBRL(jogador.premio)}
                                        </span>
                                    );
                                } else if (tipoRes === 'vitoria') {
                                    resultBadgeNode = (
                                        <span className="seat-result-badge seat-result-win tabular-nums">
                                            Vitória +R$ {formatarMoedaBRL(jogador.premio)}
                                        </span>
                                    );
                                } else if (tipoRes === 'empate') {
                                    resultBadgeNode = (
                                        <span className="seat-result-badge seat-result-push tabular-nums">
                                            Empate &bull; R$ {formatarMoedaBRL(jogador.premio)} devolvidos
                                        </span>
                                    );
                                } else if (tipoRes === 'estourou') {
                                    resultBadgeNode = (
                                        <span className="seat-result-badge seat-result-loss">
                                            Estourou
                                        </span>
                                    );
                                } else {
                                    resultBadgeNode = (
                                        <span className="seat-result-badge seat-result-loss">
                                            Derrota
                                        </span>
                                    );
                                }
                            } else if (jogador.status && !['Jogando', 'Aguardando'].includes(jogador.status)) {
                                const statusClass =
                                    jogador.status === 'Estourou'
                                        ? 'pill-danger'
                                        : (jogador.status === 'Blackjack!' || jogador.status === '21!' || jogador.status === 'Apostou')
                                            ? 'pill-success'
                                            : jogador.status === 'Dobrou'
                                                ? 'pill-brand'
                                                : 'pill-neutral';
                                resultBadgeNode = (
                                    <span className={`pill ${statusClass}`}>
                                        {jogador.status}
                                    </span>
                                );
                            }

                            return (
                                <article
                                    key={jogador.parId}
                                    className={seatClassNames}
                                    aria-current={eTurnoDeste ? 'step' : undefined}
                                >
                                    {eTurnoDeste && (
                                        <div className="seat-turn-header">
                                            <span className="pill pill-lavender tabular-nums">
                                                {eEsteJogador
                                                    ? `SUA VEZ${tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}`
                                                    : `JOGANDO${tempoRestante > 0 ? ` • ${tempoRestante}s` : ''}`}
                                            </span>
                                            <div className="turn-progress-track" aria-hidden="true">
                                                <div
                                                    className="turn-progress-fill"
                                                    style={{ width: `${progressoTimerPct}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Cartas + Badge Automático de Soma */}
                                    <HandDisplay
                                        variant="player"
                                        cartas={jogador.cartas || []}
                                        pontuacaoInfo={jogador.pontuacaoInfo}
                                        rodId={estadoMesa.rodId}
                                        parId={jogador.parId}
                                        emptyLabel={eEsteJogador ? 'Sua mão' : 'Aguardando'}
                                    />

                                    {/* Nome + Marcador persistente Você */}
                                    <div className="seat-player-row">
                                        <span className="seat-player-name">
                                            {jogador.usuNome}
                                        </span>
                                        {eEsteJogador && (
                                            <span className="seat-self-tag">Você</span>
                                        )}
                                    </div>

                                    {/* Aposta e Saldo */}
                                    <div className="seat-finance-row tabular-nums">
                                        {Number(jogador.aposta) > 0 && (
                                            <span className="seat-bet-amount">
                                                Aposta: R$ {formatarMoedaBRL(jogador.aposta)}
                                            </span>
                                        )}
                                        <span>Saldo: R$ {formatarMoedaBRL(jogador.saldo)}</span>
                                    </div>

                                    {/* Badge de Status / Resultado */}
                                    <div className="seat-badges-stack">
                                        {resultBadgeNode}
                                        {isFinalizada && Number(jogador.moeda21Ganha || 0) > 0 && (
                                            <span className="seat-coin21-badge tabular-nums">
                                                +1 Moeda 21
                                            </span>
                                        )}
                                    </div>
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
                        <span className="table-metric-label">{rotuloApostaMetric}</span>
                        <span className="table-metric-value">
                            R$ {formatarMoedaBRL(apostaExibida)}
                        </span>
                    </div>

                    <div className="table-actionbar-center">
                        {mostrarControlesAposta ? (
                            participanteLogado ? (
                                <BetControls
                                    saldo={participanteLogado.saldo}
                                    apostaConfirmada={apostaConfirmada}
                                    ultimaAposta={ultimaApostaConfirmada}
                                    enviandoAposta={enviandoAposta}
                                    podeApostar={estadoMesa.fase === 'APOSTAS'}
                                    rodId={estadoMesa.rodId}
                                    onConfirmarAposta={handleConfirmarAposta}
                                    onVoltarLobby={handleSair}
                                    onAbrirEconomia={abrirModalEconomia}
                                    onApostaRascunhoChange={setApostaRascunho}
                                />
                            ) : (
                                <span className="table-status-copy">
                                    Sincronizando seu assento na mesa...
                                </span>
                            )
                        ) : eMeuTurno ? (
                            <div className="turn-actions-group" role="group" aria-label="Ações da jogada">
                                <button
                                    type="button"
                                    onClick={handlePedirCarta}
                                    disabled={acaoEmAndamento}
                                    className="btn btn-primary"
                                >
                                    Pedir carta (H)
                                </button>
                                <button
                                    type="button"
                                    onClick={handleParar}
                                    disabled={acaoEmAndamento}
                                    className="btn btn-secondary"
                                >
                                    Parar (S)
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDobrar}
                                    disabled={!podeDobrarEfetivo || acaoEmAndamento}
                                    className="btn btn-soft"
                                    title={
                                        podeDobrarEfetivo
                                            ? 'Dobrar a aposta e comprar exatamente 1 carta (Atalho: D)'
                                            : 'Disponível apenas com 2 cartas iniciais e saldo suficiente'
                                    }
                                >
                                    Dobrar (D)
                                </button>
                            </div>
                        ) : estadoMesa.fase === 'FINALIZADA' ? (
                            limiteRodadasAtingido ? (
                                <div className="round-end-controls">
                                    <span className="round-end-limit-copy">
                                        Última rodada concluída — a sala será encerrada em instantes.
                                    </span>
                                </div>
                            ) : (
                                <div className="round-end-controls">
                                    <span className="round-end-countdown tabular-nums">
                                        {tempoRestante > 0
                                            ? `Próxima rodada em ${tempoRestante}s`
                                            : 'Preparando próxima rodada...'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleSolicitarProximaRodada}
                                        disabled={solicitandoProxima}
                                        className="btn btn-primary btn-sm"
                                    >
                                        {solicitandoProxima ? 'Aguardando mesa...' : 'Nova rodada agora'}
                                    </button>
                                </div>
                            )
                        ) : (
                            <span className="table-status-copy">
                                {estadoMesa.fase === 'TURNOS' && estadoMesa.jogadorTurnoAtual
                                    ? `Aguardando jogada de ${estadoMesa.jogadorTurnoAtual.usuNome}...`
                                    : estadoMesa.fase === 'DEALER'
                                        ? 'Crupiê revelando cartas...'
                                        : estadoMesa.fase === 'DISTRIBUICAO'
                                            ? 'Distribuindo cartas iniciais...'
                                            : estadoMesa.fase === 'AGUARDANDO_REINICIO'
                                                ? 'Aguardando reinício da rodada...'
                                                : 'Aguardando próxima rodada...'}
                            </span>
                        )}
                    </div>

                    <div className="table-metric table-metric-right">
                        <span className="table-metric-label">Seu saldo</span>
                        <span className="table-metric-value">
                            R$ {formatarMoedaBRL(participanteLogado ? participanteLogado.saldo : 0)}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}
