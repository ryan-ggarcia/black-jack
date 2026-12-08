'use client';

import React from 'react';
import Link from 'next/link';

export default function AppFooter() {
    return (
        <footer className="app-footer">
            <div className="app-footer-inner">
                <span>FIPP21 &bull; Blackjack Multiplayer em Tempo Real</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                    <span>Fichas virtuais &bull; Zero dinheiro real</span>
                    <Link
                        href="/sobre"
                        style={{ color: 'var(--color-primary-soft-fg)', fontWeight: 600 }}
                    >
                        Regras oficiais
                    </Link>
                </div>
            </div>
        </footer>
    );
}
