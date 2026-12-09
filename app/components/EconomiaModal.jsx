'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useEconomia } from '../context/EconomiaContext';
import { formatarMoedaBRL } from '../utils/blackjackMath';

function formatarInteiro(valor) {
    return Number(valor || 0).toLocaleString('pt-BR');
}

export default function EconomiaModal() {
    const {
        economia,
        carregando,
        resgatando,
        comprandoPacoteId,
        countdownFormatado,
        podeResgatarLive,
        modalAberto,
        fecharModal,
        resgatarFichas,
        comprarPacote
    } = useEconomia();

    const [feedback, setFeedback] = useState(null);

    useEffect(() => {
        if (!modalAberto) {
            setFeedback(null);
            return;
        }
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                fecharModal();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [modalAberto, fecharModal]);

    if (!modalAberto) return null;

    const fichasAtuais = Number(economia?.fichas ?? 0);
    const moedasAtuais = Number(economia?.moedas21 ?? 0);
    const valorResgate = Number(economia?.valorResgate ?? 400);
    const cooldownHoras = Number(economia?.cooldownHoras ?? 12);
    const pacotes = Array.isArray(economia?.pacotes) ? economia.pacotes : [];

    const handleResgatar = async () => {
        setFeedback(null);
        const resultado = await resgatarFichas();
        setFeedback({
            tipo: resultado.ok ? 'sucesso' : 'erro',
            texto: resultado.mensagem
        });
    };

    const handleComprar = async (pacoteId) => {
        setFeedback(null);
        const resultado = await comprarPacote(pacoteId);
        setFeedback({
            tipo: resultado.ok ? 'sucesso' : 'erro',
            texto: resultado.mensagem
        });
    };

    return (
        <div
            className="modal-backdrop"
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    fecharModal();
                }
            }}
        >
            <div
                className="modal-card modal-card-economy"
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-economia-titulo"
            >
                <div className="modal-economy-header">
                    <div>
                        <span className="eyebrow">CARTEIRA &amp; LOJA 21</span>
                        <h2 id="modal-economia-titulo" className="modal-economy-title">
                            Fichas &amp; Moedas 21
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={fecharModal}
                        className="modal-close-btn"
                        aria-label="Fechar painel de Economia"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                        </svg>
                    </button>
                </div>

                {/* Resumo rápido de saldo */}
                <div className="economy-modal-stats">
                    <div className="economy-stat-chip">
                        <span className="economy-stat-label">Fichas disponíveis</span>
                        <strong className="economy-stat-value tabular-nums">
                            R$ {formatarMoedaBRL(fichasAtuais)}
                        </strong>
                    </div>
                    <div className="economy-stat-chip economy-stat-chip-coin">
                        <span className="economy-stat-label">Moedas 21 acumuladas</span>
                        <strong className="economy-stat-value tabular-nums">
                            {formatarInteiro(moedasAtuais)} {moedasAtuais === 1 ? 'moeda' : 'moedas'}
                        </strong>
                    </div>
                </div>

                {feedback && (
                    <div
                        className={feedback.tipo === 'sucesso' ? 'alert-success' : 'alert-error'}
                        role={feedback.tipo === 'sucesso' ? 'status' : 'alert'}
                    >
                        <span>{feedback.texto}</span>
                    </div>
                )}

                {/* Resgate gratuito a cada 12h */}
                <section className="banner-brand economy-rescue-card" aria-label="Resgate gratuito de fichas">
                    <div className="economy-rescue-copy">
                        <div className="economy-rescue-badges">
                            <span className="banner-chip">
                                {podeResgatarLive ? 'Disponível agora' : `Intervalo ${cooldownHoras}h`}
                            </span>
                        </div>
                        <h3 className="economy-rescue-title">
                            Resgate gratuito +{formatarInteiro(valorResgate)} fichas
                        </h3>
                        <p className="economy-rescue-desc tabular-nums">
                            {podeResgatarLive
                                ? 'Seu bônus periódico está liberado e entra imediatamente nas suas mesas ativas.'
                                : `Próximo resgate em ${countdownFormatado}`}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={handleResgatar}
                        disabled={!podeResgatarLive || resgatando || carregando}
                        className="btn btn-white economy-rescue-btn tabular-nums"
                    >
                        {resgatando
                            ? 'Resgatando...'
                            : podeResgatarLive
                                ? `Resgatar +${formatarInteiro(valorResgate)} fichas`
                                : `Aguarde ${countdownFormatado}`}
                    </button>
                </section>

                {/* Vitrine de Pacotes */}
                <section className="economy-packages-section" aria-label="Trocar Moedas 21 por Fichas">
                    <div className="economy-section-head">
                        <h3 className="economy-section-title">Trocar Moedas 21 por Fichas</h3>
                        <span className="economy-section-note">
                            +1 Moeda 21 a cada 21 pontos sem estourar
                        </span>
                    </div>

                    {carregando && pacotes.length === 0 ? (
                        <p className="economy-empty-note">Carregando pacotes disponíveis...</p>
                    ) : pacotes.length === 0 ? (
                        <p className="economy-empty-note">Nenhum pacote disponível no momento.</p>
                    ) : (
                        <div className="economy-packages-grid economy-packages-grid-modal">
                            {pacotes.map((pacote) => {
                                const custo = Number(pacote.custoMoedas21 ?? pacote.custoMoedas ?? 0);
                                const fichasPacote = Number(pacote.fichas ?? pacote.quantidadeFichas ?? 0);
                                const faltam = Math.max(0, custo - moedasAtuais);
                                const saldoInsuficiente = faltam > 0;
                                const comprandoEste = comprandoPacoteId === pacote.id;

                                return (
                                    <article
                                        key={pacote.id}
                                        className={`surface-card economy-package-card ${pacote.destaque ? 'economy-package-featured' : ''}`}
                                    >
                                        <div className="economy-package-top">
                                            <div className="economy-package-head">
                                                <h4 className="economy-package-name">{pacote.nome}</h4>
                                                {pacote.destaque && (
                                                    <span className="pill pill-brand">Destaque</span>
                                                )}
                                            </div>
                                            <div className="economy-package-reward tabular-nums">
                                                +{formatarInteiro(fichasPacote)} fichas
                                            </div>
                                            {pacote.descricao && (
                                                <p className="economy-package-desc">{pacote.descricao}</p>
                                            )}
                                        </div>

                                        <div className="economy-package-footer">
                                            <span className="pill pill-warning tabular-nums">
                                                {formatarInteiro(custo)} {custo === 1 ? 'Moeda 21' : 'Moedas 21'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleComprar(pacote.id)}
                                                disabled={saldoInsuficiente || Boolean(comprandoPacoteId)}
                                                className={`btn btn-sm btn-full ${pacote.destaque ? 'btn-primary' : 'btn-soft'}`}
                                            >
                                                {comprandoEste
                                                    ? 'Trocando...'
                                                    : saldoInsuficiente
                                                        ? `${faltam === 1 ? 'Falta' : 'Faltam'} ${formatarInteiro(faltam)} ${faltam === 1 ? 'moeda' : 'moedas'}`
                                                        : 'Trocar agora'}
                                            </button>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>

                <div className="modal-economy-footer">
                    <Link
                        href="/fichas"
                        onClick={fecharModal}
                        className="btn btn-secondary btn-sm"
                    >
                        <span>Ver página completa de Fichas</span>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 12h14" />
                            <path d="m12 5 7 7-7 7" />
                        </svg>
                    </Link>
                    <button
                        type="button"
                        onClick={fecharModal}
                        className="btn btn-ghost btn-sm"
                    >
                        Fechar
                    </button>
                </div>
            </div>
        </div>
    );
}
