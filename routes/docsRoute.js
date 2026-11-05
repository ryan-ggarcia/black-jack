import { Router } from 'express';

const router = Router();

const swaggerSpec = {
    openapi: '3.0.0',
    info: {
        title: 'FIPP21 - Blackjack Multiplayer API',
        version: '1.0.0',
        description: 'Documentação da API RESTful do jogo de Blackjack Multiplayer (21) desenvolvido para a FIPP.'
    },
    servers: [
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
        }
    },
    paths: {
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
                    401: { description: 'Não autorizado.' }
                }
            }
        },
        '/api/salas': {
            get: {
                summary: 'Listar todas as salas ativas',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Lista de salas ativas.' }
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
                                    nome: { type: 'string', example: 'Mesa High Roller #1' }
                                },
                                required: ['nome']
                            }
                        }
                    }
                },
                responses: {
                    201: { description: 'Sala criada com sucesso.' }
                }
            }
        },
        '/api/salas/{id}': {
            get: {
                summary: 'Obter detalhes da sala e participantes ativos',
                tags: ['Salas'],
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
                ],
                responses: {
                    200: { description: 'Detalhes da sala.' },
                    404: { description: 'Sala não encontrada.' }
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
                    200: { description: 'Entrada na sala confirmada.' }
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
                    200: { description: 'Saída realizada com sucesso.' }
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
