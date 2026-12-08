'use client';

import React from 'react';
import AppHeader from './AppHeader';
import HeroCardsArt from './HeroCardsArt';

export default function AuthSplitShell({
    heroEyebrow,
    heroTitle,
    heroDescription,
    heroBullets = [],
    heroFooterText,
    headerAction,
    children
}) {
    return (
        <div className="page-shell">
            <AppHeader variant="auth" rightAction={headerAction} />

            <main className="auth-split-wrapper">
                <section className="auth-hero-pane" aria-label="Apresentação FIPP21">
                    <div className="auth-hero-content">
                        <p className="auth-hero-eyebrow">{heroEyebrow}</p>
                        <h1 className="auth-hero-title">{heroTitle}</h1>
                        <p className="auth-hero-body">{heroDescription}</p>

                        {heroBullets.length > 0 && (
                            <ul className="auth-hero-list">
                                {heroBullets.map((item) => (
                                    <li key={item} className="auth-hero-list-item">
                                        <svg
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2.25"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            aria-hidden="true"
                                        >
                                            <path d="M20 6 9 17l-5-5" />
                                        </svg>
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        )}

                        <div className="auth-hero-art-wrap" style={{ marginTop: 'var(--space-8)', display: 'flex', justifyContent: 'flex-start' }}>
                            <HeroCardsArt />
                        </div>
                    </div>

                    {heroFooterText && (
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-auth-hero-body)' }}>
                            {heroFooterText}
                        </p>
                    )}
                </section>

                <section className="auth-form-pane">
                    <div className="auth-form-card">
                        {children}
                    </div>
                </section>
            </main>
        </div>
    );
}
