import { Router } from 'express';

const router = Router();

const swaggerSpec = {
    openapi: '3.0.0',
    info: {
        title: 'FIPP21 - Blackjack Multiplayer API',
        version: '2.0.0',
        description:
            'Documentação completa da API RESTful da plataforma FIPP21 (Blackjack Multiplayer em Tempo Real): Autenticação JWT, Salas com limites configuráveis de jogadores (1–12) e rodadas (1–50 ou ilimitadas), presença em tempo real e Economia (Fichas, resgate gratuito a cada 12h e Moedas 21).'
    },
    servers: [
        {
            url: '/',
            description: 'Servidor Atual'
        },
        {
            url: 'http://localhost:5000',
            description: 'Servidor Local de Desenvolvimento'
        }
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT'
            }
        },
        schemas: {
            Erro: {
                type: 'object',
                properties: {
                    sucesso: { type: 'boolean', example: false },
                    mensagem: { type: 'string', example: 'Descrição do erro.' }
                }
            },
            Sala: {
                type: 'object',
                properties: {
                    id: { type: 'integer', example: 22 },
                    nome: { type: 'string', example: 'Mesa High Roller #1' },
                    usuId: { type: 'integer', example: 1 },
                    criadorNome: { type: 'string', example: 'Guilherme' },
                    totalJogadores: { type: 'integer', example: 1 },
                    maxJogadores: { type: 'integer', minimum: 1, maximum: 12, example: 6 },
                    lotada: { type: 'boolean', example: false },
                    maxRodadas: { type: 'integer', nullable: true, minimum: 1, maximum: 50, example: 10 },
                    rodadasRealizadas: { type: 'integer', example: 0 },
                    fase: { type: 'string', example: 'APOSTAS' }
                }
            },
            Economia: {
                type: 'object',
                properties: {
                    usuId: { type: 'integer', example: 1 },
                    fichas: { type: 'number', example: 1000 },
                    moedas21: { type: 'integer', example: 2 },
                    total21s: { type: 'integer', example: 2 },
                    podeResgatar: { type: 'boolean', example: true },
                    valorResgate: { type: 'number', example: 400 },
                    cooldownHoras: { type: 'number', example: 12 },
                    proximoResgateEm: { type: 'string', format: 'date-time', nullable: true },
                    restanteMs: { type: 'integer', example: 0 }
                }
            }
        }
    },
    paths: {
        '/api/health': {
            get: {
                summary: 'Verificar saúde e disponibilidade do servidor',
                tags: ['Sistema'],
                responses: {
                    200: { description: 'Servidor operacional.' }
                }
            }
        },
        '/api/auth/register': {
            post: {
                summary: 'Registrar um novo usuário',
                tags: ['Autenticação'],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    nome: { type: 'string', example: 'Guilherme' },
                                    email: { type: 'string', example: 'gui@email.com' },
                                    senha: { type: 'string', example: 'senha123' }
                                },
                                required: ['nome', 'email', 'senha']
                            }
                        }
                    }
                },
                responses: {
                    201: { description: 'Usuário registrado com sucesso.' },
                    400: { description: 'Dados inválidos.' },
                    409: { description: 'E-mail já cadastrado.' }
                }
            }
        },
        '/api/auth/login': {
            post: {
                summary: 'Realizar login e obter token JWT',
                tags: ['Autenticação'],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    email: { type: 'string', example: 'gui@email.com' },
                                    senha: { type: 'string', example: 'senha123' }
                                },
                                required: ['email', 'senha']
                            }
                        }
                    }
                },
                responses: {
                    200: { description: 'Login efetuado com sucesso.' },
                    400: { description: 'E-mail ou senha não informados.' },
                    401: { description: 'Credenciais inválidas.' }
                }
            }
        },
        '/api/auth/me': {
            get: {
                summary: 'Obter dados do usuário autenticado',
                tags: ['Autenticação'],
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Dados do usuário.' },
                    401: { description: 'Não autorizado.' },
                    404: { description: 'Usuário não encontrado.' }
                }
            }
        },
        '/api/salas': {
            get: {
                summary: 'Listar todas as salas ativas (com presença e limites)',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Lista de salas ativas enriquecidas com participantes, fase, maxJogadores e maxRodadas.' },
                    401: { description: 'Não autorizado.' }
                }
            },
            post: {
                summary: 'Criar uma nova sala de jogo',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    nome: { type: 'string', example: 'Mesa High Roller #1' },
                                    maxJogadores: {
                                        type: 'integer',
                                        minimum: 1,
                                        maximum: 12,
                                        default: 12,
                                        description: 'Limite máximo de jogadores simultâneos na sala (1 a 12).',
                                        example: 6
                                    },
                                    maxRodadas: {
                                        type: 'integer',
                                        nullable: true,
                                        minimum: 1,
                                        maximum: 50,
                                        description: 'Quantidade máxima de rodadas (1 a 50) ou null para rodadas ilimitadas.',
                                        example: 10
                                    }
                                },
                                required: ['nome']
                            }
                        }
                    }
                },
                responses: {
                    201: { description: 'Sala criada com sucesso.' },
                    400: { description: 'Nome ausente ou limites maxJogadores/maxRodadas fora do intervalo permitido.' },
                    401: { description: 'Não autorizado.' }
                }
            }
        },
        '/api/salas/minhas': {
            get: {
                summary: 'Listar salas criadas ou participadas pelo usuário com status de presença ao vivo',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Lista de salas do usuário com statusPresenca (jogando, aguardando, ausente).' },
                    401: { description: 'Não autorizado.' }
                }
            }
        },
        '/api/salas/{id}': {
            get: {
                summary: 'Obter detalhes da sala, limites e participantes ativos',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
                ],
                responses: {
                    200: { description: 'Detalhes da sala e participantes ativos.' },
                    400: { description: 'Identificador de sala inválido.' },
                    401: { description: 'Não autorizado.' },
                    404: { description: 'Sala não encontrada ou encerrada.' }
                }
            }
        },
        '/api/salas/{id}/entrar': {
            post: {
                summary: 'Entrar em uma sala como participante ativo',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
                ],
                responses: {
                    200: { description: 'Entrada na sala confirmada.' },
                    400: { description: 'Identificador de sala inválido.' },
                    401: { description: 'Não autorizado.' },
                    404: { description: 'Sala não encontrada ou encerrada.' },
                    409: { description: 'Sala lotada (limite maxJogadores atingido).' }
                }
            }
        },
        '/api/salas/{id}/sair': {
            post: {
                summary: 'Sair de uma sala de jogo',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
                ],
                responses: {
                    200: { description: 'Saída realizada com sucesso.' },
                    400: { description: 'Identificador de sala inválido.' },
                    401: { description: 'Não autorizado.' }
                }
            }
        },
        '/api/economia': {
            get: {
                summary: 'Consultar carteira do jogador (fichas, Moedas 21, pacotes e status do resgate de 12h)',
                tags: ['Economia'],
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Resumo completo da economia do usuário autenticado.' },
                    401: { description: 'Não autorizado.' }
                }
            }
        },
        '/api/economia/resgatar': {
            post: {
                summary: 'Resgatar bônus gratuito de +400 fichas (disponível a cada 12 horas)',
                tags: ['Economia'],
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Resgate de +400 fichas creditado na carteira e sincronizado nas mesas ativas.' },
                    401: { description: 'Não autorizado.' },
                    429: { description: 'Cooldown de 12 horas ainda em andamento (retorna restanteMs e proximoResgateEm).' }
                }
            }
        },
        '/api/economia/comprar': {
            post: {
                summary: 'Trocar Moedas 21 por um pacote de fichas (Pacote Bronze, Prata ou Ouro)',
                tags: ['Economia'],
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    pacoteId: {
                                        type: 'string',
                                        enum: ['pack_pequeno', 'pack_medio', 'pack_grande'],
                                        description: 'Identificador do pacote: pack_pequeno (1 M21 -> +250), pack_medio (3 M21 -> +900) ou pack_grande (5 M21 -> +1800).',
                                        example: 'pack_pequeno'
                                    }
                                },
                                required: ['pacoteId']
                            }
                        }
                    }
                },
                responses: {
                    200: { description: 'Troca concluída e fichas creditadas com sincronização nas mesas ativas.' },
                    400: { description: 'Pacote inválido ou Moedas 21 insuficientes.' },
                    401: { description: 'Não autorizado.' }
                }
            }
        }
    }
};

router.get('/json', (req, res) => {
    res.json(swaggerSpec);
});

router.get('/', (req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <title>FIPP21 - Documentação Swagger API</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
    <style>
        body { margin: 0; background-color: #0b131e; color: #fff; }
        .swagger-ui { filter: invert(88%) hue-rotate(180deg); }
        .swagger-ui .topbar { display: none; }
    </style>
</head>
<body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js"></script>
    <script>
        window.onload = () => {
            window.ui = SwaggerUIBundle({
                url: '/api/docs/json',
                dom_id: '#swagger-ui',
                deepLinking: true,
                presets: [
                    SwaggerUIBundle.presets.apis,
                    SwaggerUIBundle.SwaggerUIStandalonePreset
                ]
            });
        };
    </script>
</body>
</html>`);
});

export default router;
