'use client';

import React from 'react';
import Link from 'next/link';

export default function BrandMark({ href = '/' }) {
    return (
        <Link href={href} className="brand-mark" aria-label="FIPP21 - Página inicial">
            <span className="brand-mark-num">21</span>
            <span className="brand-mark-sep" aria-hidden="true">/</span>
            <span className="brand-mark-label">FIPP21</span>
        </Link>
    );
}
