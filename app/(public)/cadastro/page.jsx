'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import AuthSplitShell from '../../components/AuthSplitShell';

export default function CadastroPage() {
    const [nome, setNome] = useState('');
    const [email, setEmail] = useState('');
    const [senha, setSenha] = useState('');
    const [confirmarSenha, setConfirmarSenha] = useState('');
    const [mostrarSenha, setMostrarSenha] = useState(false);
    const [erro, setErro] = useState('');
    const [submetendo, setSubmetendo] = useState(false);
    const { registrar } = useAuth();
    const router = useRouter();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErro('');

        if (senha !== confirmarSenha) {
            setErro('As senhas não coincidem.');
            return;
        }

        if (senha.length < 6) {
            setErro('A senha deve ter no mínimo 6 caracteres.');
            return;
        }

        setSubmetendo(true);

        try {
            await registrar(nome, email, senha);
            router.push('/lobby');
        } catch (err) {
            setErro(err.message || 'Falha ao registrar.');
        } finally {
            setSubmetendo(false);
        }
    };

    return (
        <AuthSplitShell
            heroEyebrow="CADASTRO GRATUITO"
            heroTitle="Comece com R$ 1.000 em fichas."
            heroDescription="Crie sua conta em segundos e entre nas mesas de Blackjack em tempo real."
            heroBullets={[
                'Mesas multiplayer sincronizadas em tempo real',
                'Pagamento 3:2 no Blackjack natural',
                'Fichas virtuais gratuitas, sem dinheiro real'
            ]}
            heroFooterText="FIPP21 • Clube de 21 • Acesso imediato ao lobby"
            headerAction={
                <Link href="/login" className="btn btn-secondary btn-sm">
                    Entrar
                </Link>
            }
        >
            <div style={{ marginBottom: 'var(--space-6)' }}>
                <p className="eyebrow" style={{ marginBottom: 'var(--space-2)' }}>NOVA CONTA</p>
                <h2
                    style={{
                        fontSize: 'var(--text-3xl)',
                        fontWeight: 800,
                        letterSpacing: '-0.025em',
                        color: 'var(--text-primary)',
                        marginBottom: '6px'
                    }}
                >
                    Criar conta.
                </h2>
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                    Preencha seus dados para começar a jogar.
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

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className="field-group">
                    <label htmlFor="cad-nome" className="field-label">Nome completo ou apelido</label>
                    <input
                        id="cad-nome"
                        type="text"
                        autoComplete="name"
                        required
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        placeholder="Ex: Lucas"
                        className="field-input"
                    />
                </div>

                <div className="field-group">
                    <label htmlFor="cad-email" className="field-label">E-mail</label>
                    <input
                        id="cad-email"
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
                    <label htmlFor="cad-senha" className="field-label">Senha (mínimo 6 caracteres)</label>
                    <div className="field-input-wrap">
                        <input
                            id="cad-senha"
                            type={mostrarSenha ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            minLength={6}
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

                <div className="field-group">
                    <label htmlFor="cad-confirmar-senha" className="field-label">Confirmar senha</label>
                    <input
                        id="cad-confirmar-senha"
                        type={mostrarSenha ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmarSenha}
                        onChange={(e) => setConfirmarSenha(e.target.value)}
                        placeholder="••••••••"
                        className="field-input"
                    />
                </div>

                <button
                    type="submit"
                    disabled={submetendo}
                    className="btn btn-primary btn-lg btn-full"
                    style={{ marginTop: 'var(--space-2)' }}
                >
                    <span>{submetendo ? 'Criando conta...' : 'Criar conta e jogar'}</span>
                    {!submetendo && (
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 12h14" />
                            <path d="m12 5 7 7-7 7" />
                        </svg>
                    )}
                </button>
            </form>

            <p style={{ textAlign: 'center', marginTop: 'var(--space-6)', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                Já possui cadastro?{' '}
                <Link href="/login" style={{ color: 'var(--color-primary-soft-fg)', fontWeight: 700 }}>
                    Faça login
                </Link>
            </p>
        </AuthSplitShell>
    );
}
