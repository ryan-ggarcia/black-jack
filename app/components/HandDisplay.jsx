'use client';

import React, { useRef, useState, useEffect } from 'react';
import PlayingCard from './PlayingCard';
import { calcularPontuacaoCartas, formatarSomaBadge } from '../utils/blackjackMath';

export default function HandDisplay({
    cartas = [],
    pontuacaoInfo = null,
    variant = 'player',
    rodId = null,
    parId = null,
    emptyLabel = 'Aguardando',
    label = ''
}) {
    const stripRef = useRef(null);
    const [containerWidth, setContainerWidth] = useState(variant === 'dealer' ? 280 : 156);
    const [viewportWidth, setViewportWidth] = useState(1280);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const atualizarDimensoes = () => {
            setViewportWidth(window.innerWidth);
            if (stripRef.current) {
                setContainerWidth(stripRef.current.clientWidth || (variant === 'dealer' ? 280 : 156));
            }
        };

        atualizarDimensoes();
        window.addEventListener('resize', atualizarDimensoes);

        let observer;
        if (typeof ResizeObserver !== 'undefined' && stripRef.current) {
            observer = new ResizeObserver((entries) => {
                for (const entry of entries) {
                    if (entry.contentRect?.width) {
                        setContainerWidth(entry.contentRect.width);
                    }
                }
            });
            observer.observe(stripRef.current);
        }

        return () => {
            window.removeEventListener('resize', atualizarDimensoes);
            if (observer) observer.disconnect();
        };
    }, [variant]);

    const listaCartas = Array.isArray(cartas) ? cartas : [];
    const infoCalculada = calcularPontuacaoCartas(listaCartas);

    const info =
        pontuacaoInfo &&
        typeof pontuacaoInfo.soma === 'number' &&
        Boolean(pontuacaoInfo.temOculta) === Boolean(infoCalculada.temOculta) &&
        (pontuacaoInfo.soma > 0 || infoCalculada.soma === 0)
            ? pontuacaoInfo
            : infoCalculada;

    const badgeTexto = formatarSomaBadge(info);

    const isCompactViewport = viewportWidth <= 640;
    const cardWidth = variant === 'dealer'
        ? (isCompactViewport ? 54 : 68)
        : (isCompactViewport ? 48 : 56);
    const idealMargin = variant === 'dealer' ? -10 : -18;
    const safeWidth = Math.max(cardWidth + 12, containerWidth - 6);

    let overlapMargin = 0;
    if (listaCartas.length > 1) {
        const neededWithIdeal = cardWidth + (listaCartas.length - 1) * (cardWidth + idealMargin);
        if (neededWithIdeal <= safeWidth) {
            overlapMargin = idealMargin;
        } else {
            const maxStep = Math.floor((safeWidth - cardWidth) / (listaCartas.length - 1));
            const clampedStep = Math.max(5, Math.min(cardWidth + idealMargin, maxStep));
            overlapMargin = clampedStep - cardWidth;
        }
    }

    let badgeClass = 'score-badge';
    if (info.estourou) {
        badgeClass = 'score-badge score-badge-bust';
    } else if (info.blackjack) {
        badgeClass = 'score-badge score-badge-bj';
    } else if (info.isSoft && !info.temOculta && info.soma < 21) {
        badgeClass = 'score-badge score-badge-soft';
    } else if (info.temOculta) {
        badgeClass = 'score-badge score-badge-hidden';
    }

    const showSoftTag = Boolean(info.isSoft && !info.temOculta && !info.blackjack && !info.estourou && info.soma < 21);

    return (
        <div className={`hand-display hand-display-${variant}`}>
            {(label || (listaCartas.length > 0 && badgeTexto)) && (
                <div className="hand-display-header">
                    {label && <span className="hand-display-label">{label}</span>}
                    {listaCartas.length > 0 && badgeTexto && (
                        <span
                            className={badgeClass}
                            aria-label={`Pontuação ${badgeTexto}${showSoftTag ? ' (mão Soft)' : ''}`}
                        >
                            <span>{badgeTexto}</span>
                            {showSoftTag && <span className="score-soft-tag">Soft</span>}
                        </span>
                    )}
                </div>
            )}

            <div ref={stripRef} className={`hand-cards-strip hand-cards-strip-${variant}`}>
                {listaCartas.length === 0 ? (
                    <div className={`hand-empty-slot hand-empty-slot-${variant}`}>
                        {emptyLabel}
                    </div>
                ) : (
                    listaCartas.map((carta, idx) => {
                        const codigo = carta?.codigo || 'CARD';
                        const visivel = carta?.visivel || 'S';
                        const cardKey = `${rodId ?? 0}-${parId ?? 'dealer'}-${idx}-${codigo}-${visivel}`;
                        const isDealerHoleReveal = variant === 'dealer' && idx === 1 && visivel === 'S';

                        return (
                            <div
                                key={cardKey}
                                className={`hand-card-item ${isDealerHoleReveal ? 'card-flip-item' : 'card-deal-item'}`}
                                style={{
                                    marginLeft: idx > 0 ? `${overlapMargin}px` : '0px',
                                    zIndex: idx + 1
                                }}
                            >
                                <PlayingCard
                                    card={carta}
                                    size={variant === 'dealer' ? 'md' : 'sm'}
                                />
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}
