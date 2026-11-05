import crypto from 'node:crypto';

/**
 * Utilitário seguro para hash e verificação de senhas usando scrypt nativo do Node.js
 */
export function hashSenha(senha) {
    if (!senha) throw new Error('A senha é obrigatória');
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = crypto.scryptSync(senha, salt, 64);
    return `${salt}:${derivedKey.toString('hex')}`;
}

export function verificarSenha(senha, hashArmazenado) {
    if (!senha || !hashArmazenado) return false;
    try {
        const partes = hashArmazenado.split(':');
        if (partes.length !== 2) return false;
        const [salt, key] = partes;
        const keyBuffer = Buffer.from(key, 'hex');
        const derivedKey = crypto.scryptSync(senha, salt, 64);
        return crypto.timingSafeEqual(keyBuffer, derivedKey);
    } catch {
        return false;
    }
}
