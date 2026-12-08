'use client';

import React from 'react';

export default function HeroCardsArt() {
    return (
        <div
            aria-hidden="true"
            style={{
                position: 'relative',
                width: '220px',
                height: '164px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
            }}
        >
            {/* Carta K de Paus */}
            <div
                className="playing-card playing-card-lg"
                style={{
                    position: 'absolute',
                    left: '22px',
                    top: '12px',
                    transform: 'rotate(-8deg)',
                    color: 'var(--card-ink-dark)'
                }}
            >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'flex-start', lineHeight: 1 }}>
                    <span style={{ fontWeight: 800, fontSize: '1.125rem' }}>K</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2.5a4.2 4.2 0 0 0-3.7 6.2 4.3 4.3 0 0 0-5.3 4.2 4.3 4.3 0 0 0 7.4 3c-.2 1.7-.9 3.3-2 4.6h7.2c-1.1-1.3-1.8-2.9-2-4.6a4.3 4.3 0 0 0 7.4-3 4.3 4.3 0 0 0-5.3-4.2A4.2 4.2 0 0 0 12 2.5z" />
                    </svg>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'flex-end', lineHeight: 1, transform: 'rotate(180deg)' }}>
                    <span style={{ fontWeight: 800, fontSize: '1.125rem' }}>K</span>
                </div>
            </div>

            {/* Carta A de Espadas */}
            <div
                className="playing-card playing-card-lg"
                style={{
                    position: 'absolute',
                    right: '24px',
                    top: '8px',
                    transform: 'rotate(6deg)',
                    color: 'var(--card-ink-cobalt)'
                }}
            >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'flex-start', lineHeight: 1 }}>
                    <span style={{ fontWeight: 800, fontSize: '1.125rem' }}>A</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2C9 6.5 4 9.8 4 14a4.5 4.5 0 0 0 7.2 3.6c-.2 1.6-.9 3-2 4.4h5.6c-1.1-1.4-1.8-2.8-2-4.4A4.5 4.5 0 0 0 20 14c0-4.2-5-7.5-8-12z" />
                    </svg>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'flex-end', lineHeight: 1, transform: 'rotate(180deg)' }}>
                    <span style={{ fontWeight: 800, fontSize: '1.125rem' }}>A</span>
                </div>
            </div>

            {/* Selo circular 21 em Soft Lavender */}
            <div
                style={{
                    position: 'absolute',
                    right: '10px',
                    bottom: '2px',
                    width: '48px',
                    height: '48px',
                    borderRadius: '9999px',
                    backgroundColor: 'var(--color-accent)',
                    color: 'var(--color-accent-fg)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '1rem',
                    fontVariantNumeric: 'tabular-nums',
                    boxShadow: 'var(--shadow-md)'
                }}
            >
                21
            </div>
        </div>
    );
}
