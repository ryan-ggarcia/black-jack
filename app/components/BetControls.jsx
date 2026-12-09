'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { formatarMoedaBRL, parseValorAposta, round2 } from '../utils/blackjackMath';

const CHIPS = [10, 25, 50, 100, 500];
const MIN_APOSTAS = 10;

function formatarInputValor(valor) {
    const num = round2(valor);
    if (num <= 0) return '';
    return num.toFixed(2).replace('.', ',');
}

export default function BetControls({
    saldo = 0,
    apostaConfirmada = 0,
    ultimaAposta = 0,
    enviandoAposta = false,
    podeApostar = true,
    rodId = null,
    onConfirmarAposta,
    onVoltarLobby,
    onReentrarSala,
    onAbrirEconomia,
    onApostaRascunhoChange
}) {
    const saldoDisponivel = Math.floor(Math.max(0, Number(saldo || 0)) * 100) / 100;
    const jaApostei = Number(apostaConfirmada) > 0;

    const [valorAposta, setValorAposta] = useState(0);
    const [inputText, setInputText] = useState('');
    const [chipStack, setChipStack] = useState([]);

    // Reinicia o rascunho ao iniciar uma nova rodada sem aposta confirmada
    useEffect(() => {
        if (!jaApostei) {
            setValorAposta(0);
            setInputText('');
            setChipStack([]);
            onApostaRascunhoChange?.(0);
        }
    }, [rodId, jaApostei, onApostaRascunhoChange]);

    const atualizarValor = (novoValor, novoStack) => {
        const ajustado = round2(novoValor);
        setValorAposta(ajustado);
        setInputText(ajustado > 0 ? formatarInputValor(ajustado) : '');
        if (novoStack !== undefined) {
            setChipStack(novoStack);
        }
        onApostaRascunhoChange?.(ajustado);
    };

    // Estado de aposta já confirmada na mesa
    if (jaApostei) {
        return (
            <div className="bet-confirmed-state" role="status" aria-live="polite">
                <span className="pill pill-success">
                    <span className="status-dot" aria-hidden="true" />
                    Aposta na mesa
                </span>
                <strong className="bet-confirmed-amount tabular-nums">
                    R$ {formatarMoedaBRL(apostaConfirmada)}
                </strong>
                <span className="bet-confirmed-note">
                    Aguardando os demais jogadores e o início da distribuição...
                </span>
            </div>
        );
    }

    // Estado claro de saldo insuficiente (< R$ 10,00)
    if (saldoDisponivel < MIN_APOSTAS) {
        return (
            <div className="bet-insufficient-state" role="status" aria-live="polite">
                <div className="bet-insufficient-copy">
                    <span className="pill pill-danger">Saldo insuficiente</span>
                    <span className="bet-insufficient-text">
                        Seu saldo atual é <strong className="tabular-nums">R$ {formatarMoedaBRL(saldoDisponivel)}</strong>.
                        O mínimo para apostar é R$ 10,00.
                    </span>
                </div>
                <div className="bet-insufficient-actions">
                    {onAbrirEconomia && (
                        <button
                            type="button"
                            onClick={onAbrirEconomia}
                            className="btn btn-primary btn-sm"
                        >
                            Resgatar / Trocar fichas
                        </button>
                    )}
                    <Link href="/fichas" className="btn btn-soft btn-sm">
                        Conseguir mais fichas
                    </Link>
                    {!onAbrirEconomia && onReentrarSala && (
                        <button
                            type="button"
                            onClick={onReentrarSala}
                            className="btn btn-secondary btn-sm"
                        >
                            Reentrar na mesa
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onVoltarLobby}
                        className="btn btn-secondary btn-sm"
                    >
                        Voltar às salas
                    </button>
                </div>
            </div>
        );
    }

    // Bloqueia controles de aposta quando a mesa não estiver em fase de apostas
    if (!podeApostar) {
        return (
            <span className="table-status-copy">
                Aguardando reinício da rodada...
            </span>
        );
    }

    const handleChipClick = (ficha) => {
        if (enviandoAposta) return;
        const proximo = round2(valorAposta + ficha);
        if (proximo > saldoDisponivel) return;
        atualizarValor(proximo, [...chipStack, { prevValor: valorAposta, ficha }]);
    };

    const handleInputChange = (e) => {
        const raw = e.target.value;
        setInputText(raw);
        const parsed = parseValorAposta(raw);
        setValorAposta(parsed);
        setChipStack([]);
        onApostaRascunhoChange?.(parsed);
    };

    const handleInputBlur = () => {
        if (valorAposta > 0) {
            setInputText(formatarInputValor(valorAposta));
        } else {
            setInputText('');
        }
    };

    const handleDesfazer = () => {
        if (chipStack.length === 0 || enviandoAposta) return;
        const novoStack = chipStack.slice(0, -1);
        const ultimo = chipStack[chipStack.length - 1];
        atualizarValor(ultimo.prevValor, novoStack);
    };

    const handleLimpar = () => {
        if (enviandoAposta) return;
        atualizarValor(0, []);
    };

    const handleRepetir = () => {
        if (enviandoAposta) return;
        const rep = round2(ultimaAposta);
        if (rep < MIN_APOSTAS || rep > saldoDisponivel) return;
        atualizarValor(rep, [...chipStack, { prevValor: valorAposta, ficha: rep }]);
    };

    const handleDobrar = () => {
        if (enviandoAposta || valorAposta <= 0 || valorAposta >= saldoDisponivel) return;
        const dobrado = Math.min(saldoDisponivel, round2(valorAposta * 2));
        atualizarValor(dobrado, [...chipStack, { prevValor: valorAposta, ficha: round2(dobrado - valorAposta) }]);
    };

    const handleMaximo = () => {
        if (enviandoAposta || saldoDisponivel < MIN_APOSTAS) return;
        if (round2(valorAposta) === saldoDisponivel) return;
        atualizarValor(saldoDisponivel, [...chipStack, { prevValor: valorAposta, ficha: round2(saldoDisponivel - valorAposta) }]);
    };

    const valorValido = valorAposta >= MIN_APOSTAS && valorAposta <= saldoDisponivel;

    let erroInline = '';
    if (valorAposta > saldoDisponivel) {
        erroInline = `Valor excede seu saldo (máx. R$ ${formatarMoedaBRL(saldoDisponivel)}).`;
    } else if (valorAposta > 0 && valorAposta < MIN_APOSTAS) {
        erroInline = 'Aposta mínima de R$ 10,00.';
    } else if (valorAposta === 0 && inputText.trim() !== '') {
        erroInline = 'Digite um valor numérico válido (mín. R$ 10,00).';
    }

    const podeRepetir = Number(ultimaAposta) >= MIN_APOSTAS && Number(ultimaAposta) <= saldoDisponivel;
    const podeDobrar = valorAposta > 0 && valorAposta < saldoDisponivel;

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!podeApostar || !valorValido || enviandoAposta) return;
        onConfirmarAposta?.(valorAposta);
    };

    return (
        <form className="bet-controls" onSubmit={handleSubmit} noValidate>
            <div className="bet-controls-row">
                {/* Fichas Acumulativas */}
                <div className="bet-chips-group" role="group" aria-label="Somar fichas à aposta preparada">
                    {CHIPS.map((val) => {
                        const desabilitada = enviandoAposta || round2(valorAposta + val) > saldoDisponivel;
                        return (
                            <button
                                key={val}
                                type="button"
                                disabled={desabilitada}
                                onClick={() => handleChipClick(val)}
                                className={`chip chip-${val}`}
                                aria-label={`Adicionar R$ ${val} à aposta`}
                                title={desabilitada ? `Excede saldo disponível` : `Somar +R$ ${val}`}
                            >
                                +{val}
                            </button>
                        );
                    })}
                </div>

                {/* Input Numérico + Rótulo Aposta Preparada */}
                <div className="bet-input-area">
                    <div className="bet-draft-header">
                        <span className="bet-draft-label">Aposta preparada</span>
                        {erroInline ? (
                            <span className="bet-inline-error" role="alert" title={erroInline}>
                                {erroInline}
                            </span>
                        ) : (
                            <span className="bet-inline-hint">Mín. R$ 10,00</span>
                        )}
                    </div>
                    <div className="bet-input-wrap">
                        <span className="bet-input-prefix" aria-hidden="true">R$</span>
                        <label htmlFor="bet-amount-input" className="sr-only">
                            Valor da aposta preparada em reais
                        </label>
                        <input
                            id="bet-amount-input"
                            type="text"
                            inputMode="decimal"
                            placeholder="10,00"
                            value={inputText}
                            onChange={handleInputChange}
                            onBlur={handleInputBlur}
                            disabled={enviandoAposta}
                            aria-invalid={Boolean(erroInline)}
                            className={`bet-amount-input tabular-nums ${erroInline ? 'bet-amount-input-error' : ''}`}
                        />
                    </div>
                </div>

                {/* Ações Rápidas */}
                <div className="bet-quick-actions" role="group" aria-label="Ações rápidas de aposta">
                    <button
                        type="button"
                        onClick={handleDesfazer}
                        disabled={enviandoAposta || chipStack.length === 0}
                        className="btn-chip-util"
                        title="Desfazer última ficha adicionada"
                    >
                        Desfazer
                    </button>
                    <button
                        type="button"
                        onClick={handleLimpar}
                        disabled={enviandoAposta || (valorAposta <= 0 && inputText === '')}
                        className="btn-chip-util"
                        title="Zerar aposta preparada"
                    >
                        Limpar
                    </button>
                    <button
                        type="button"
                        onClick={handleRepetir}
                        disabled={enviandoAposta || !podeRepetir}
                        className="btn-chip-util"
                        title={podeRepetir ? `Repetir última aposta (R$ ${formatarMoedaBRL(ultimaAposta)})` : 'Nenhuma aposta anterior disponível'}
                    >
                        Repetir
                    </button>
                    <button
                        type="button"
                        onClick={handleDobrar}
                        disabled={enviandoAposta || !podeDobrar}
                        className="btn-chip-util tabular-nums"
                        title="Dobrar valor preparado"
                    >
                        2&times;
                    </button>
                    <button
                        type="button"
                        onClick={handleMaximo}
                        disabled={enviandoAposta || round2(valorAposta) === saldoDisponivel}
                        className="btn-chip-util"
                        title={`Apostar saldo máximo (R$ ${formatarMoedaBRL(saldoDisponivel)})`}
                    >
                        Máx
                    </button>
                </div>

                {/* Botão Confirmar Aposta */}
                <button
                    type="submit"
                    disabled={!valorValido || enviandoAposta}
                    className="btn btn-primary bet-confirm-btn tabular-nums"
                >
                    {enviandoAposta
                        ? 'Confirmando...'
                        : `Confirmar aposta (R$ ${formatarMoedaBRL(valorAposta)})`}
                </button>
            </div>
        </form>
    );
}
