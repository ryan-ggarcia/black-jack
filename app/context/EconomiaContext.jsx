'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { API_BASE_URL } from '../utils/apiConfig';
import EconomiaModal from '../components/EconomiaModal';

const EconomiaContext = createContext(null);

const HISTORICO_MAX = 25;

function normalizarItemHistorico(item, idx = 0) {
    const tipoRaw = String(item?.tipo || 'info').toLowerCase();
    const tipo = tipoRaw.includes('21') || tipoRaw === 'moeda21'
        ? 'moeda21'
        : tipoRaw.includes('resgat')
            ? 'resgate'
            : tipoRaw.includes('compr') || tipoRaw.includes('troca') || tipoRaw.includes('pacot')
                ? 'compra'
                : tipoRaw;

    const deltaFichas = Number(
        item?.deltaFichas ?? item?.fichasCreditadas ?? item?.valorResgatado ?? item?.fichas ?? 0
    );

    let deltaMoedas21 = Number(item?.deltaMoedas21 ?? item?.moedas21 ?? 0);
    if (!deltaMoedas21 && item?.custoMoedas21) {
        deltaMoedas21 = -Math.abs(Number(item.custoMoedas21));
    }

    return {
        ...item,
        id: item?.id || `hist-${idx}-${item?.criadoEm || item?.data || item?.timestamp || ''}`,
        tipo,
        titulo: item?.titulo || item?.descricao || (
            tipo === 'resgate'
                ? 'Resgate gratuito de 12h'
                : tipo === 'moeda21'
                    ? '21 completo na mesa'
                    : 'Troca de Moedas 21'
        ),
        detalhe: item?.detalhe || item?.referencia || '',
        deltaFichas,
        deltaMoedas21,
        criadoEm: item?.criadoEm || item?.data || item?.timestamp || item?.dt || ''
    };
}

export function formatarCountdownHMS(ms) {
    const safeMs = Math.max(0, Number(ms || 0));
    const totalSec = Math.ceil(safeMs / 1000);
    const horas = Math.floor(totalSec / 3600);
    const minutos = Math.floor((totalSec % 3600) / 60);
    const segundos = totalSec % 60;
    return [horas, minutos, segundos]
        .map((n) => String(n).padStart(2, '0'))
        .join(':');
}

function resolverDeadlineResgate(economia) {
    if (!economia) return null;
    if (economia.podeResgatar === true) return null;

    if (typeof economia.restanteMs === 'number' && Number.isFinite(economia.restanteMs)) {
        if (economia.restanteMs <= 0) return null;
        return Date.now() + economia.restanteMs;
    }

    if (economia.proximoResgateEm) {
        const parsed = Date.parse(economia.proximoResgateEm);
        if (Number.isFinite(parsed) && parsed > Date.now()) {
            return parsed;
        }
    }

    return null;
}

export function EconomiaProvider({ children }) {
    const { token, usuario, estaAutenticado, invalidarSessao } = useAuth();

    const [economia, setEconomia] = useState(null);
    const [carregando, setCarregando] = useState(false);
    const [erro, setErro] = useState('');
    const [resgatando, setResgatando] = useState(false);
    const [comprandoPacoteId, setComprandoPacoteId] = useState(null);
    const [modalAberto, setModalAberto] = useState(false);
    const [historicoLocal, setHistoricoLocal] = useState([]);
    const [total21sLocal, setTotal21sLocal] = useState(0);

    const [deadlineMs, setDeadlineMs] = useState(null);
    const [restanteMs, setRestanteMs] = useState(0);
    const autoRefreshTriggeredRef = useRef(false);
    const economiaVersionRef = useRef(0);
    const pendingMesaSyncRef = useRef(null);

    const storageKey = usuario?.id ? `fipp21_economia_hist_${usuario.id}` : null;
    const total21sStorageKey = usuario?.id ? `fipp21_total21s_${usuario.id}` : null;

    // Carrega histórico local do usuário e contador cumulativo de 21s
    useEffect(() => {
        if (!storageKey || typeof window === 'undefined') {
            setHistoricoLocal([]);
            setTotal21sLocal(0);
            return;
        }
        try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    setHistoricoLocal(parsed);
                } else {
                    setHistoricoLocal([]);
                }
            } else {
                setHistoricoLocal([]);
            }
        } catch {
            setHistoricoLocal([]);
        }

        if (total21sStorageKey) {
            try {
                const rawTotal = localStorage.getItem(total21sStorageKey);
                const parsedTotal = Number(rawTotal);
                setTotal21sLocal(Number.isFinite(parsedTotal) && parsedTotal > 0 ? Math.floor(parsedTotal) : 0);
            } catch {
                setTotal21sLocal(0);
            }
        }
    }, [storageKey, total21sStorageKey]);

    const adicionarHistorico = useCallback((item) => {
        if (!item) return;
        setHistoricoLocal((prev) => {
            if (item.dedupeKey && prev.some((entry) => entry.dedupeKey === item.dedupeKey)) {
                return prev;
            }
            const proximo = [
                {
                    id: item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    criadoEm: item.criadoEm || new Date().toISOString(),
                    ...item
                },
                ...prev
            ].slice(0, HISTORICO_MAX);

            if (storageKey && typeof window !== 'undefined') {
                try {
                    localStorage.setItem(storageKey, JSON.stringify(proximo));
                } catch {
                    // Ignora falha de escrita de localStorage
                }
            }
            return proximo;
        });
    }, [storageKey]);

    const persistirTotal21s = useCallback((proximoValor) => {
        const valorLimpo = Math.max(0, Math.floor(Number(proximoValor || 0)));
        setTotal21sLocal((prev) => {
            const finalVal = Math.max(prev, valorLimpo);
            if (total21sStorageKey && typeof window !== 'undefined') {
                try {
                    localStorage.setItem(total21sStorageKey, String(finalVal));
                } catch {
                    // Ignora falha de escrita
                }
            }
            return finalVal;
        });
    }, [total21sStorageKey]);

    const aplicarEconomia = useCallback((dadosEconomia, { versaoSnapshot = null } = {}) => {
        if (!dadosEconomia) return;
        let dadosFinais = dadosEconomia;
        const pending = pendingMesaSyncRef.current;

        if (versaoSnapshot !== null && versaoSnapshot !== economiaVersionRef.current && pending) {
            dadosFinais = {
                ...dadosEconomia,
                ...(typeof pending.fichas === 'number' ? { fichas: pending.fichas } : {}),
                ...(typeof pending.totalMoedas21 === 'number' ? { moedas21: pending.totalMoedas21 } : {})
            };
        } else {
            pendingMesaSyncRef.current = null;
        }

        setEconomia(dadosFinais);
        if (typeof dadosFinais.total21s === 'number' && Number.isFinite(dadosFinais.total21s)) {
            persistirTotal21s(dadosFinais.total21s);
        } else if (typeof dadosFinais.totalVinteEUm === 'number' && Number.isFinite(dadosFinais.totalVinteEUm)) {
            persistirTotal21s(dadosFinais.totalVinteEUm);
        } else if (typeof dadosFinais.moedas21 === 'number' && Number.isFinite(dadosFinais.moedas21)) {
            persistirTotal21s(dadosFinais.moedas21);
        }

        const novoDeadline = resolverDeadlineResgate(dadosFinais);
        autoRefreshTriggeredRef.current = false;
        setDeadlineMs(novoDeadline);
        if (novoDeadline) {
            setRestanteMs(Math.max(0, novoDeadline - Date.now()));
        } else {
            setRestanteMs(0);
        }
    }, [persistirTotal21s]);

    const carregarEconomia = useCallback(async ({ silencioso = false } = {}) => {
        if (!token) {
            pendingMesaSyncRef.current = null;
            setEconomia(null);
            setDeadlineMs(null);
            setRestanteMs(0);
            return null;
        }

        if (!silencioso) setCarregando(true);
        setErro('');
        const versaoSnapshot = economiaVersionRef.current;

        try {
            const res = await fetch(`${API_BASE_URL}/api/economia`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json().catch(() => ({}));

            if (res.status === 401 || res.status === 403) {
                invalidarSessao?.();
                pendingMesaSyncRef.current = null;
                setEconomia(null);
                setDeadlineMs(null);
                setRestanteMs(0);
                setModalAberto(false);
                return null;
            }

            if (!res.ok) {
                throw new Error(data.mensagem || 'Não foi possível carregar os dados da sua economia.');
            }

            if (data.economia) {
                aplicarEconomia(data.economia, { versaoSnapshot });
                return data.economia;
            }
            return null;
        } catch (err) {
            if (!silencioso) {
                setErro(err.message || 'Erro de comunicação ao carregar economia.');
            }
            return null;
        } finally {
            if (!silencioso) setCarregando(false);
        }
    }, [token, aplicarEconomia, invalidarSessao]);

    useEffect(() => {
        if (estaAutenticado && token) {
            carregarEconomia();
        } else {
            pendingMesaSyncRef.current = null;
            setEconomia(null);
            setDeadlineMs(null);
            setRestanteMs(0);
            setModalAberto(false);
        }
    }, [estaAutenticado, token, carregarEconomia]);

    // Contador regressivo ao vivo a cada 1s sem drift (calculado sobre timestamp deadlineMs)
    useEffect(() => {
        if (!deadlineMs) {
            setRestanteMs(0);
            return;
        }

        const atualizar = () => {
            const diff = Math.max(0, deadlineMs - Date.now());
            setRestanteMs(diff);
            if (diff === 0 && !autoRefreshTriggeredRef.current) {
                autoRefreshTriggeredRef.current = true;
                setDeadlineMs(null);
                setEconomia((prev) => (prev ? { ...prev, podeResgatar: true, restanteMs: 0 } : prev));
                carregarEconomia({ silencioso: true });
            }
        };

        atualizar();
        const interval = setInterval(atualizar, 1000);
        return () => clearInterval(interval);
    }, [deadlineMs, carregarEconomia]);

    const resgatarFichas = useCallback(async () => {
        if (!token || resgatando) {
            return { ok: false, mensagem: 'Sessão indisponível para resgate.' };
        }

        setResgatando(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/economia/resgatar`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json().catch(() => ({}));

            if (res.status === 401 || res.status === 403) {
                invalidarSessao?.();
                pendingMesaSyncRef.current = null;
                setEconomia(null);
                setDeadlineMs(null);
                setRestanteMs(0);
                setModalAberto(false);
                return {
                    ok: false,
                    status: res.status,
                    mensagem: data.mensagem || 'Sessão expirada. Faça login novamente.',
                    economia: null
                };
            }

            if (data.economia) {
                economiaVersionRef.current += 1;
                aplicarEconomia(data.economia);
            } else if (res.status === 429 && (data.restanteMs != null || data.proximoResgateEm)) {
                const novoDeadline = resolverDeadlineResgate({
                    podeResgatar: false,
                    restanteMs: data.restanteMs,
                    proximoResgateEm: data.proximoResgateEm
                });
                setDeadlineMs(novoDeadline);
                setRestanteMs(novoDeadline ? Math.max(0, novoDeadline - Date.now()) : 0);
            }

            if (!res.ok) {
                return {
                    ok: false,
                    status: res.status,
                    mensagem: data.mensagem || 'Resgate ainda em cooldown. Aguarde o término do intervalo.',
                    economia: data.economia || null
                };
            }

            const valorResgatado = Number(data.valorResgatado || data.economia?.valorResgate || 400);
            adicionarHistorico({
                tipo: 'resgate',
                titulo: 'Resgate gratuito de 12h',
                detalhe: `Crédito gratuito liberado`,
                deltaFichas: valorResgatado,
                deltaMoedas21: 0
            });

            return {
                ok: true,
                status: res.status,
                mensagem: data.mensagem || `Resgate de +${valorResgatado} fichas realizado com sucesso!`,
                valorResgatado,
                economia: data.economia || null
            };
        } catch {
            return {
                ok: false,
                status: 500,
                mensagem: 'Erro de comunicação ao tentar resgatar fichas.'
            };
        } finally {
            setResgatando(false);
        }
    }, [token, resgatando, aplicarEconomia, adicionarHistorico, invalidarSessao]);

    const comprarPacote = useCallback(async (pacoteId) => {
        if (!token || !pacoteId || comprandoPacoteId) {
            return { ok: false, mensagem: 'Operação indisponível no momento.' };
        }

        setComprandoPacoteId(pacoteId);
        try {
            const res = await fetch(`${API_BASE_URL}/api/economia/comprar`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ pacoteId })
            });
            const data = await res.json().catch(() => ({}));

            if (res.status === 401 || res.status === 403) {
                invalidarSessao?.();
                pendingMesaSyncRef.current = null;
                setEconomia(null);
                setDeadlineMs(null);
                setRestanteMs(0);
                setModalAberto(false);
                return {
                    ok: false,
                    status: res.status,
                    mensagem: data.mensagem || 'Sessão expirada. Faça login novamente.',
                    economia: null
                };
            }

            if (data.economia) {
                economiaVersionRef.current += 1;
                aplicarEconomia(data.economia);
            }

            if (!res.ok) {
                return {
                    ok: false,
                    status: res.status,
                    mensagem: data.mensagem || 'Não foi possível concluir a troca do pacote.',
                    economia: data.economia || null
                };
            }

            const compra = data.compra || {};
            const fichasCreditadas = Number(compra.fichasCreditadas || compra.fichas || 0);
            const custoMoedas = Number(compra.custoMoedas21 ?? compra.custoMoedas ?? 0);

            adicionarHistorico({
                tipo: 'compra',
                titulo: compra.nome || 'Troca de Moedas 21',
                detalhe: custoMoedas > 0 ? `Troca por ${custoMoedas} ${custoMoedas === 1 ? 'Moeda 21' : 'Moedas 21'}` : 'Pacote adquirido',
                deltaFichas: fichasCreditadas,
                deltaMoedas21: custoMoedas > 0 ? -custoMoedas : 0
            });

            return {
                ok: true,
                status: res.status,
                mensagem: data.mensagem || `Pacote adquirido! +${fichasCreditadas} fichas creditadas.`,
                compra,
                economia: data.economia || null
            };
        } catch {
            return {
                ok: false,
                status: 500,
                mensagem: 'Erro de comunicação ao adquirir pacote.'
            };
        } finally {
            setComprandoPacoteId(null);
        }
    }, [token, comprandoPacoteId, aplicarEconomia, adicionarHistorico, invalidarSessao]);

    const registrarGanhoMoeda21 = useCallback(({ totalMoedas21, salId, rodId } = {}) => {
        economiaVersionRef.current += 1;
        if (typeof totalMoedas21 === 'number') {
            pendingMesaSyncRef.current = {
                ...(pendingMesaSyncRef.current || {}),
                totalMoedas21
            };
        }
        setEconomia((prev) => {
            if (!prev) return prev;
            const proximoMoedas = typeof totalMoedas21 === 'number'
                ? totalMoedas21
                : Number(prev.moedas21 || 0) + 1;
            const proximoTotal21s = typeof prev.total21s === 'number'
                ? Math.max(prev.total21s + 1, proximoMoedas)
                : Math.max(total21sLocal + 1, proximoMoedas);
            persistirTotal21s(proximoTotal21s);
            return {
                ...prev,
                moedas21: proximoMoedas,
                total21s: proximoTotal21s
            };
        });

        adicionarHistorico({
            dedupeKey: salId && rodId ? `21-${salId}-${rodId}` : undefined,
            tipo: 'moeda21',
            titulo: '21 completo na mesa',
            detalhe: salId ? `Mesa #${salId}${rodId ? ` • Rodada #${rodId}` : ''}` : 'Prêmio por somar 21 pontos',
            deltaFichas: 0,
            deltaMoedas21: 1
        });
    }, [adicionarHistorico, total21sLocal, persistirTotal21s]);

    const sincronizarMesaEconomia = useCallback(({ totalMoedas21, fichas } = {}) => {
        const temMoedas = typeof totalMoedas21 === 'number' && Number.isFinite(totalMoedas21);
        const temFichas = typeof fichas === 'number' && Number.isFinite(fichas);
        if (!temMoedas && !temFichas) return;

        economiaVersionRef.current += 1;
        pendingMesaSyncRef.current = {
            ...(pendingMesaSyncRef.current || {}),
            ...(temMoedas ? { totalMoedas21 } : {}),
            ...(temFichas ? { fichas } : {})
        };

        if (temMoedas) {
            persistirTotal21s(totalMoedas21);
        }

        setEconomia((prev) => {
            if (!prev) return prev;
            const mudouMoedas = temMoedas && totalMoedas21 !== prev.moedas21;
            const mudouFichas = temFichas && fichas !== prev.fichas;
            if (!mudouMoedas && !mudouFichas) return prev;
            return {
                ...prev,
                moedas21: temMoedas ? totalMoedas21 : prev.moedas21,
                fichas: temFichas ? fichas : prev.fichas
            };
        });
    }, [persistirTotal21s]);

    const abrirModal = useCallback(() => {
        setModalAberto(true);
        carregarEconomia({ silencioso: true });
    }, [carregarEconomia]);

    const fecharModal = useCallback(() => {
        setModalAberto(false);
    }, []);

    const podeResgatarLive = Boolean(
        economia && (economia.podeResgatar === true || (deadlineMs === null && restanteMs <= 0))
    );

    const countdownFormatado = useMemo(() => formatarCountdownHMS(restanteMs), [restanteMs]);

    const historico = useMemo(() => {
        const remoto = Array.isArray(economia?.historico)
            ? economia.historico
            : Array.isArray(economia?.movimentacoes)
                ? economia.movimentacoes
                : [];
        if (remoto.length > 0) {
            return remoto.map(normalizarItemHistorico);
        }
        return historicoLocal;
    }, [economia, historicoLocal]);

    const total21s = useMemo(() => {
        if (typeof economia?.total21s === 'number' && Number.isFinite(economia.total21s)) {
            return Math.max(0, Math.floor(economia.total21s));
        }
        if (typeof economia?.totalVinteEUm === 'number' && Number.isFinite(economia.totalVinteEUm)) {
            return Math.max(0, Math.floor(economia.totalVinteEUm));
        }
        const moedasAtuais = Math.max(0, Math.floor(Number(economia?.moedas21 ?? 0)));
        const gastosEmCompras = historicoLocal.reduce((acc, item) => {
            const delta = Number(item?.deltaMoedas21 ?? 0);
            return delta < 0 ? acc + Math.abs(delta) : acc;
        }, 0);
        return Math.max(total21sLocal, moedasAtuais + gastosEmCompras);
    }, [economia, historicoLocal, total21sLocal]);

    return (
        <EconomiaContext.Provider
            value={{
                economia,
                carregando,
                erro,
                resgatando,
                comprandoPacoteId,
                restanteMs,
                countdownFormatado,
                podeResgatarLive,
                historico,
                total21s,
                modalAberto,
                abrirModal,
                fecharModal,
                carregarEconomia,
                resgatarFichas,
                comprarPacote,
                registrarGanhoMoeda21,
                sincronizarMesaEconomia
            }}
        >
            {children}
            {estaAutenticado && <EconomiaModal />}
        </EconomiaContext.Provider>
    );
}

export function useEconomia() {
    const context = useContext(EconomiaContext);
    if (!context) {
        throw new Error('useEconomia deve ser utilizado dentro de um EconomiaProvider');
    }
    return context;
}
