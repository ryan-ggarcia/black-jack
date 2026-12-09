'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import { useEconomia } from '../../context/EconomiaContext';
import AppHeader from '../../components/AppHeader';
import AppFooter from '../../components/AppFooter';
import { API_BASE_URL } from '../../utils/apiConfig';
import { formatarMoedaBRL } from '../../utils/blackjackMath';

function formatarInteiro(valor) {
    return Number(valor || 0).toLocaleString('pt-BR');
}

function formatarDataHora(iso) {
    if (!iso) return '';
    try {
        const dt = new Date(iso);
        if (Number.isNaN(dt.getTime())) return '';
        return dt.toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return '';
    }
}

export default function FichasPage() {
    const router = useRouter();
    const { usuario, token, estaAutenticado, carregando: carregandoAuth, invalidarSessao } = useAuth();
    const {
        economia,
        carregando: carregandoEconomia,
        erro: erroEconomia,
        resgatando,
        comprandoPacoteId,
        countdownFormatado,
        podeResgatarLive,
        historico,
        total21s: total21sCumulativo,
        carregarEconomia,
        resgatarFichas,
        comprarPacote
    } = useEconomia();

    const [salaAtiva, setSalaAtiva] = useState(null);
    const [feedback, setFeedback] = useState(null);

    const carregarSalaAtiva = useCallback(async () => {
        if (!token) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/salas/minhas`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.status === 401 || res.status === 403) {
                invalidarSessao?.();
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (res.ok && Array.isArray(data.salas)) {
                const participando = data.salas.find(
                    (s) =>
                        s.usuarioParticipando === true ||
                        (Array.isArray(s.participantes) &&
                            s.participantes.some((p) => p.usuId === usuario?.id))
                );
                setSalaAtiva(participando || null);
            }
        } catch {
            // Falha silenciosa ao buscar sala ativa opcional
        }
    }, [token, usuario?.id, invalidarSessao]);

    useEffect(() => {
        if (!carregandoAuth && !estaAutenticado) {
            router.push('/login');
            return;
        }
        if (token) {
            carregarEconomia();
            carregarSalaAtiva();
        }
    }, [carregandoAuth, estaAutenticado, token, router, carregarEconomia, carregarSalaAtiva]);

    useEffect(() => {
        if (token && economia?.fichas !== undefined) {
            carregarSalaAtiva();
        }
    }, [token, economia?.fichas, carregarSalaAtiva]);

    const aplicarDeltaSalaAtiva = useCallback((deltaFichas) => {
        const delta = Number(deltaFichas || 0);
        if (!delta) return;
        setSalaAtiva((prev) => {
            if (!prev || !Array.isArray(prev.participantes)) return prev;
            return {
                ...prev,
                participantes: prev.participantes.map((p) =>
                    p.usuId === usuario?.id
                        ? { ...p, saldo: Number(p.saldo || 0) + delta }
                        : p
                )
            };
        });
    }, [usuario?.id]);

    const handleResgatar = async () => {
        setFeedback(null);
        const res = await resgatarFichas();
        if (res.ok) {
            aplicarDeltaSalaAtiva(res.valorResgatado || 400);
            await carregarSalaAtiva();
        }
        setFeedback({
            tipo: res.ok ? 'sucesso' : 'erro',
            texto: res.mensagem
        });
    };

    const handleComprar = async (pacoteId) => {
        setFeedback(null);
        const res = await comprarPacote(pacoteId);
        if (res.ok) {
            aplicarDeltaSalaAtiva(res.compra?.fichasCreditadas || res.compra?.fichas || 0);
            await carregarSalaAtiva();
        }
        setFeedback({
            tipo: res.ok ? 'sucesso' : 'erro',
            texto: res.mensagem
        });
    };

    if (carregandoAuth || !estaAutenticado) {
        return (
            <div className="page-shell page-shell-center">
                <p className="loading-copy">Carregando dados da carteira...</p>
            </div>
        );
    }

    const moedas21 = Number(economia?.moedas21 ?? 0);
    const fichasDisponiveis = Number(economia?.fichas ?? 0);
    const total21s = Number(economia?.total21s ?? economia?.totalVinteEUm ?? total21sCumulativo ?? 0);
    const valorResgate = Number(economia?.valorResgate ?? 400);
    const cooldownHoras = Number(economia?.cooldownHoras ?? 12);
    const pacotes = Array.isArray(economia?.pacotes) ? economia.pacotes : [];

    const saldoNaMesaAtiva = salaAtiva?.participantes?.find((p) => p.usuId === usuario?.id)?.saldo;

    return (
        <div className="page-shell">
            <AppHeader variant="private" activeRoute="fichas" />

            <main className="lobby-main">
                <div className="container-main">
                    {/* Cabeçalho da página */}
                    <div className="lobby-header-row">
                        <div>
                            <span className="eyebrow">ECONOMIA DO JOGADOR</span>
                            <h1 className="fichas-page-title">
                                Fichas &amp; Moedas 21
                            </h1>
                            <p className="fichas-page-subtitle">
                                Gerencie seu saldo virtual, resgate bônus gratuitos a cada {cooldownHoras} horas e troque suas Moedas 21 por pacotes de fichas.
                            </p>
                        </div>

                        <div className="fichas-header-actions">
                            <button
                                type="button"
                                onClick={() => {
                                    carregarEconomia();
                                    carregarSalaAtiva();
                                }}
                                disabled={carregandoEconomia}
                                className="btn btn-secondary btn-sm"
                            >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                                    <path d="M21 3v5h-5" />
                                </svg>
                                <span>{carregandoEconomia ? 'Atualizando...' : 'Atualizar'}</span>
                            </button>
                            <Link href="/lobby" className="btn btn-soft btn-sm">
                                Ir para Salas
                            </Link>
                        </div>
                    </div>

                    {(feedback || erroEconomia) && (
                        <div
                            className={`${feedback?.tipo === 'sucesso' ? 'alert-success' : 'alert-error'} fichas-alert`}
                            role={feedback?.tipo === 'sucesso' ? 'status' : 'alert'}
                        >
                            <span>{feedback?.texto || erroEconomia}</span>
                        </div>
                    )}

                    {/* Seção 1 — Resumo da Conta (3 KPIs limpos) */}
                    <section className="fichas-kpi-grid" aria-label="Resumo da conta">
                        <article className="surface-card fichas-kpi-card">
                            <div className="fichas-kpi-head">
                                <span className="fichas-kpi-label">Moedas 21 acumuladas</span>
                                <span className="fichas-kpi-icon fichas-kpi-icon-coin" aria-hidden="true">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                    </svg>
                                </span>
                            </div>
                            <div className="fichas-kpi-value tabular-nums">
                                {formatarInteiro(moedas21)}
                            </div>
                            <p className="fichas-kpi-note">
                                +1 moeda a cada 21 completado nas mesas
                            </p>
                        </article>

                        <article className="surface-card fichas-kpi-card">
                            <div className="fichas-kpi-head">
                                <span className="fichas-kpi-label">Fichas disponíveis</span>
                                <span className="fichas-kpi-icon" aria-hidden="true">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="9" />
                                        <circle cx="12" cy="12" r="4" />
                                    </svg>
                                </span>
                            </div>
                            <div className="fichas-kpi-value tabular-nums">
                                R$ {formatarMoedaBRL(saldoNaMesaAtiva != null ? saldoNaMesaAtiva : fichasDisponiveis)}
                            </div>
                            {salaAtiva ? (
                                <div className="fichas-kpi-link-row">
                                    <span className="fichas-kpi-note">Em jogo na Mesa #{salaAtiva.id}</span>
                                    <Link href={`/mesa/${salaAtiva.id}`} prefetch={false} className="fichas-inline-link">
                                        Voltar para Mesa #{salaAtiva.id} &rarr;
                                    </Link>
                                </div>
                            ) : (
                                <p className="fichas-kpi-note">
                                    Fichas na reserva entram automaticamente na próxima mesa
                                </p>
                            )}
                        </article>

                        <article className="surface-card fichas-kpi-card">
                            <div className="fichas-kpi-head">
                                <span className="fichas-kpi-label">Total de 21s completados</span>
                                <span className="fichas-kpi-icon fichas-kpi-icon-success" aria-hidden="true">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                        <polyline points="22 4 12 14.01 9 11.01" />
                                    </svg>
                                </span>
                            </div>
                            <div className="fichas-kpi-value tabular-nums">
                                {formatarInteiro(total21s)}
                            </div>
                            <p className="fichas-kpi-note">
                                Blackjacks naturais e mãos somando 21 pontos
                            </p>
                        </article>
                    </section>

                    {/* Seção 2 — Resgate Gratuito a cada 12 horas (+400 fichas) */}
                    <section className="banner-brand fichas-rescue-banner" aria-label="Resgate gratuito periódico">
                        <div className="fichas-rescue-content">
                            <div className="fichas-rescue-badge-row">
                                <span className="banner-chip">
                                    {podeResgatarLive ? 'Disponível agora' : 'Em recarga'}
                                </span>
                                <span className="banner-eyebrow">
                                    RESGATE GRATUITO A CADA {cooldownHoras} HORAS
                                </span>
                            </div>
                            <h2 className="fichas-rescue-title">
                                Receba +{formatarInteiro(valorResgate)} fichas gratuitas
                            </h2>
                            <p className="fichas-rescue-copy tabular-nums">
                                {podeResgatarLive
                                    ? 'Seu resgate gratuito está liberado. Clique ao lado para creditar +400 fichas na sua carteira e nas mesas ativas.'
                                    : `Próximo resgate em ${countdownFormatado}. Assim que o contador zerar, o botão será liberado automaticamente.`}
                            </p>
                        </div>

                        <div className="fichas-rescue-action">
                            {!podeResgatarLive && (
                                <div className="fichas-countdown-box tabular-nums" aria-live="off">
                                    <span className="fichas-countdown-label">Próximo resgate em</span>
                                    <strong className="fichas-countdown-time">{countdownFormatado}</strong>
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={handleResgatar}
                                disabled={!podeResgatarLive || resgatando || carregandoEconomia}
                                className="btn btn-white btn-lg tabular-nums"
                            >
                                {resgatando
                                    ? 'Resgatando...'
                                    : podeResgatarLive
                                        ? `Resgatar +${formatarInteiro(valorResgate)} fichas`
                                        : 'Resgate indisponível'}
                            </button>
                        </div>
                    </section>

                    {/* Seção 3 — Trocar Moedas 21 por Fichas (Pacotes) */}
                    <section className="fichas-section" aria-label="Trocar Moedas 21 por Fichas">
                        <div className="fichas-section-header">
                            <div>
                                <h2 className="fichas-section-title">Trocar Moedas 21 por Fichas</h2>
                                <p className="fichas-section-subtitle">
                                    Converta suas Moedas 21 em fichas para continuar apostando ou aumentar sua banca.
                                </p>
                            </div>
                            <span className="pill pill-warning tabular-nums">
                                Saldo atual: {formatarInteiro(moedas21)} {moedas21 === 1 ? 'Moeda 21' : 'Moedas 21'}
                            </span>
                        </div>

                        {carregandoEconomia && pacotes.length === 0 ? (
                            <div className="surface-card fichas-empty-card">
                                Carregando pacotes da loja...
                            </div>
                        ) : pacotes.length === 0 ? (
                            <div className="surface-card fichas-empty-card">
                                Nenhum pacote de troca disponível no momento.
                            </div>
                        ) : (
                            <div className="economy-packages-grid">
                                {pacotes.map((pacote) => {
                                    const custo = Number(pacote.custoMoedas21 ?? pacote.custoMoedas ?? 0);
                                    const fichasPacote = Number(pacote.fichas ?? pacote.quantidadeFichas ?? 0);
                                    const faltam = Math.max(0, custo - moedas21);
                                    const saldoInsuficiente = faltam > 0;
                                    const comprandoEste = comprandoPacoteId === pacote.id;

                                    return (
                                        <article
                                            key={pacote.id}
                                            className={`surface-card surface-card-interactive economy-package-card ${pacote.destaque ? 'economy-package-featured' : ''}`}
                                        >
                                            <div className="economy-package-top">
                                                <div className="economy-package-head">
                                                    <h3 className="economy-package-name">{pacote.nome}</h3>
                                                    {pacote.destaque && (
                                                        <span className="pill pill-brand">Mais vantajoso</span>
                                                    )}
                                                </div>

                                                <div className="economy-package-reward tabular-nums">
                                                    +{formatarInteiro(fichasPacote)} fichas
                                                </div>

                                                <p className="economy-package-desc">
                                                    {pacote.descricao || `Troque ${custo} ${custo === 1 ? 'Moeda 21' : 'Moedas 21'} por ${formatarInteiro(fichasPacote)} fichas.`}
                                                </p>
                                            </div>

                                            <div className="economy-package-footer">
                                                <div className="economy-package-cost-row">
                                                    <span className="pill pill-warning tabular-nums">
                                                        Custo: {formatarInteiro(custo)} {custo === 1 ? 'Moeda 21' : 'Moedas 21'}
                                                    </span>
                                                    {saldoInsuficiente && (
                                                        <span className="economy-missing-note tabular-nums">
                                                            {faltam === 1 ? 'Falta' : 'Faltam'} {formatarInteiro(faltam)} {faltam === 1 ? 'moeda' : 'moedas'}
                                                        </span>
                                                    )}
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => handleComprar(pacote.id)}
                                                    disabled={saldoInsuficiente || Boolean(comprandoPacoteId)}
                                                    className={`btn btn-full ${pacote.destaque ? 'btn-primary' : 'btn-soft'}`}
                                                >
                                                    {comprandoEste
                                                        ? 'Processando troca...'
                                                        : saldoInsuficiente
                                                            ? `Moedas insuficientes`
                                                            : `Trocar por +${formatarInteiro(fichasPacote)} fichas`}
                                                </button>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* Seção 4 — Histórico Recente */}
                    <section className="fichas-section" aria-label="Histórico recente">
                        <div className="fichas-section-header">
                            <div>
                                <h2 className="fichas-section-title">Histórico Recente</h2>
                                <p className="fichas-section-subtitle">
                                    Últimas movimentações de Moedas 21, resgates gratuitos e trocas de pacotes.
                                </p>
                            </div>
                        </div>

                        {historico.length === 0 ? (
                            <div className="surface-card fichas-empty-card">
                                <p className="fichas-empty-title">Nenhuma movimentação registrada ainda</p>
                                <p className="fichas-empty-sub">
                                    Resgate seu bônus de 12 horas ou complete 21 pontos em uma mesa para acumular Moedas 21.
                                </p>
                            </div>
                        ) : (
                            <div className="surface-card fichas-history-card">
                                <ul className="fichas-history-list">
                                    {historico.map((item, idx) => {
                                        const deltaFichas = Number(item.deltaFichas ?? item.fichas ?? 0);
                                        const deltaMoedas = Number(item.deltaMoedas21 ?? item.moedas21 ?? 0);
                                        const dataLabel = formatarDataHora(item.criadoEm || item.data || item.dt);

                                        return (
                                            <li key={item.id || idx} className="fichas-history-item">
                                                <div className="fichas-history-info">
                                                    <span className={`fichas-history-badge fichas-history-badge-${item.tipo || 'info'}`} aria-hidden="true">
                                                        {item.tipo === 'moeda21' ? '21' : item.tipo === 'resgate' ? '+F' : 'P'}
                                                    </span>
                                                    <div>
                                                        <div className="fichas-history-title">
                                                            {item.titulo || item.descricao || 'Movimentação de economia'}
                                                        </div>
                                                        <div className="fichas-history-meta">
                                                            {item.detalhe || ''}
                                                            {item.detalhe && dataLabel ? ' • ' : ''}
                                                            {dataLabel}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="fichas-history-deltas tabular-nums">
                                                    {deltaFichas > 0 && (
                                                        <span className="pill pill-success">
                                                            +{formatarInteiro(deltaFichas)} fichas
                                                        </span>
                                                    )}
                                                    {deltaMoedas > 0 && (
                                                        <span className="pill pill-warning">
                                                            +{formatarInteiro(deltaMoedas)} {deltaMoedas === 1 ? 'Moeda 21' : 'Moedas 21'}
                                                        </span>
                                                    )}
                                                    {deltaMoedas < 0 && (
                                                        <span className="pill pill-neutral">
                                                            {formatarInteiro(deltaMoedas)} {Math.abs(deltaMoedas) === 1 ? 'Moeda 21' : 'Moedas 21'}
                                                        </span>
                                                    )}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        )}
                    </section>
                </div>
            </main>

            <AppFooter />
        </div>
    );
}
