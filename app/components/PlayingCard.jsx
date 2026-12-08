'use client';

import React from 'react';

const SUIT_META = {
    S: { label: 'Espadas', tone: 'dark' },
    C: { label: 'Paus', tone: 'dark' },
    H: { label: 'Copas', tone: 'red' },
    D: { label: 'Ouros', tone: 'red' }
};

function SuitGlyph({ suit, size = 14 }) {
    if (suit === 'S') {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C9 6.5 4 9.8 4 14a4.5 4.5 0 0 0 7.2 3.6c-.2 1.6-.9 3-2 4.4h5.6c-1.1-1.4-1.8-2.8-2-4.4A4.5 4.5 0 0 0 20 14c0-4.2-5-7.5-8-12z" />
            </svg>
        );
    }
    if (suit === 'H') {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 21.35 10.55 20.03C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
        );
    }
    if (suit === 'D') {
        return (
            <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2 4.5 12 12 22l7.5-10L12 2z" />
            </svg>
        );
    }
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2.5a4.2 4.2 0 0 0-3.7 6.2 4.3 4.3 0 0 0-5.3 4.2 4.3 4.3 0 0 0 7.4 3c-.2 1.7-.9 3.3-2 4.6h7.2c-1.1-1.3-1.8-2.9-2-4.6a4.3 4.3 0 0 0 7.4-3 4.3 4.3 0 0 0-5.3-4.2A4.2 4.2 0 0 0 12 2.5z" />
        </svg>
    );
}

function parseCardCode(codigo) {
    if (!codigo || typeof codigo !== 'string') return null;
    const upper = codigo.trim().toUpperCase();
    if (upper === 'CARD_BACK' || upper.length < 2) return null;
    const suit = upper.slice(-1);
    if (!SUIT_META[suit]) return null;
    const rawRank = upper.slice(0, -1);
    const rank = rawRank === '0' ? '10' : rawRank;
    return { rank, suit };
}

export default function PlayingCard({ card, size = 'md', style, className = '' }) {
    const sizeClass = size === 'sm' ? 'playing-card-sm' : size === 'lg' ? 'playing-card-lg' : '';

    if (!card || card.visivel === 'N' || card.codigo === 'CARD_BACK') {
        return (
            <div
                className={`playing-card playing-card-back ${sizeClass} ${className}`.trim()}
                style={style}
                aria-label="Carta oculta"
            >
                <span
                    style={{
                        fontWeight: 800,
                        fontSize: size === 'sm' ? '0.875rem' : '1.125rem',
                        letterSpacing: '-0.02em'
                    }}
                >
                    21
                </span>
            </div>
        );
    }

    const parsed = parseCardCode(card.codigo);
    if (!parsed) {
        return (
            <div className={`playing-card ${sizeClass} ${className}`.trim()} style={style}>
                {card.imagem ? (
                    <img
                        src={card.imagem}
                        alt={card.codigo || 'Carta'}
                        style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '6px' }}
                    />
                ) : (
                    <span style={{ color: 'var(--card-ink-dark)', fontWeight: 800 }}>{card.codigo}</span>
                )}
            </div>
        );
    }

    const meta = SUIT_META[parsed.suit];
    const inkColor = meta.tone === 'red' ? 'var(--card-ink-red)' : 'var(--card-ink-dark)';
    const rankSize = size === 'sm' ? '0.75rem' : size === 'lg' ? '1.125rem' : '0.875rem';
    const cornerSuit = size === 'sm' ? 10 : size === 'lg' ? 14 : 11;
    const centerSuit = size === 'sm' ? 20 : size === 'lg' ? 32 : 24;

    return (
        <div
            className={`playing-card ${sizeClass} ${className}`.trim()}
            style={{ color: inkColor, ...style }}
            aria-label={`${parsed.rank} de ${meta.label}`}
        >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'flex-start', lineHeight: 1 }}>
                <span style={{ fontWeight: 800, fontSize: rankSize }}>{parsed.rank}</span>
                <SuitGlyph suit={parsed.suit} size={cornerSuit} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <SuitGlyph suit={parsed.suit} size={centerSuit} />
            </div>

            <div
                style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    alignSelf: 'flex-end',
                    lineHeight: 1,
                    transform: 'rotate(180deg)'
                }}
                aria-hidden="true"
            >
                <span style={{ fontWeight: 800, fontSize: rankSize }}>{parsed.rank}</span>
                <SuitGlyph suit={parsed.suit} size={cornerSuit} />
            </div>
        </div>
    );
}
