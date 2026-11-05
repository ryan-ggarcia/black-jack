import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'fipp21_secret_key_super_segura_jwt_2025_blackjack';

export default function authMiddleware(req, res, next) {
    let token = null;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
    } else if (req.headers['x-access-token']) {
        token = req.headers['x-access-token'];
    }

    if (!token) {
        return res.status(401).json({
            sucesso: false,
            mensagem: 'Acesso negado. Token de autenticação não fornecido.'
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded;
        next();
    } catch (err) {
        return res.status(401).json({
            sucesso: false,
            mensagem: 'Token inválido ou expirado.'
        });
    }
}
