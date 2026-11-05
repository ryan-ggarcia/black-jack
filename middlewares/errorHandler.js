export default function errorHandler(err, req, res, next) {
    console.error('[Erro na Aplicação]:', err);

    const status = err.status || err.statusCode || 500;
    const mensagem = err.message || 'Ocorreu um erro interno no servidor.';

    res.status(status).json({
        sucesso: false,
        mensagem,
        detalhes: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
}
