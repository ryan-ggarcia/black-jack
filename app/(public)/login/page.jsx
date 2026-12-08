'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import AuthSplitShell from '../../components/AuthSplitShell';

export default function LoginPage() {
    const [email, setEmail] = useState('');
    const [senha, setSenha] = useState('');
    const [mostrarSenha, setMostrarSenha] = useState(false);
    const [erro, setErro] = useState('');
    const [submetendo, setSubmetendo] = useState(false);
    const { login } = useAuth();
    const router = useRouter();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErro('');
        setSubmetendo(true);

        try {
            await login(email, senha);
            router.push('/lobby');
        } catch (err) {
            setErro(err.message || 'Falha ao autenticar.');
        } finally {
            setSubmetendo(false);
        }
    };

    return (
        <AuthSplitShell
            heroEyebrow="SUA MESA DE BLACKJACK"
            heroTitle="A próxima jogada é sua."
            heroDescription="Escolha sua mesa, acompanhe as jogadas em tempo real e faça cada carta contar."
            heroFooterText="FIPP21 • Clube de 21 • Fichas virtuais sem dinheiro real"
            headerAction={
                <Link href="/cadastro" className="btn btn-soft btn-sm">
                    Criar conta
                </Link>
            }
        >
            <div style={{ marginBottom: 'var(--space-6)' }}>
                <p className="eyebrow" style={{ marginBottom: 'var(--space-2)' }}>BEM-VINDO À MESA</p>
                <h2
                    style={{
                        fontSize: 'var(--text-3xl)',
                        fontWeight: 800,
                        letterSpacing: '-0.025em',
                        color: 'var(--text-primary)',
                        marginBottom: '6px'
                    }}
                >
                    Entre no jogo.
                </h2>
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                    Suas próximas rodadas começam aqui.
                </p>
            </div>

            {erro && (
                <div className="alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 8v4" />
                        <path d="M12 16h.01" />
                    </svg>
                    <span>{erro}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <div className="field-group">
                    <label htmlFor="login-email" className="field-label">E-mail</label>
                    <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu@email.com"
                        className="field-input"
                    />
                </div>

                <div className="field-group">
                    <label htmlFor="login-senha" className="field-label">Senha</label>
                    <div className="field-input-wrap">
                        <input
                            id="login-senha"
                            type={mostrarSenha ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            value={senha}
                            onChange={(e) => setSenha(e.target.value)}
                            placeholder="••••••••"
                            className="field-input field-input-has-action"
                        />
                        <button
                            type="button"
                            onClick={() => setMostrarSenha((prev) => !prev)}
                            className="field-input-action"
                            aria-pressed={mostrarSenha}
                            aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                        >
                            {mostrarSenha ? 'Ocultar' : 'Mostrar'}
                        </button>
                    </div>
                </div>

                <button
                    type="submit"
                    disabled={submetendo}
                    className="btn btn-primary btn-lg btn-full"
                    style={{ marginTop: 'var(--space-2)' }}
                >
                    <span>{submetendo ? 'Entrando...' : 'Entrar na conta'}</span>
                    {!submetendo && (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 12h14" />
                            <path d="m12 5 7 7-7 7" />
                        </svg>
                    )}
                </button>
            </form>

            <p style={{ textAlign: 'center', marginTop: 'var(--space-6)', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                Ainda não tem conta?{' '}
                <Link href="/cadastro" style={{ color: 'var(--color-primary-soft-fg)', fontWeight: 700 }}>
                    Criar conta
                </Link>
            </p>
        </AuthSplitShell>
    );
}
