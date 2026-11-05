import './globals.css';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';

export const metadata = {
    title: 'FIPP21 - Plataforma Multiplayer de Blackjack',
    description: 'Jogo de cartas 21 multiplayer em tempo real com regras autênticas de cassino, mesas exclusivas e saldo virtual.'
};

export default function RootLayout({ children }) {
    return (
        <html lang="pt-BR">
            <body suppressHydrationWarning>
                <AuthProvider>
                    <SocketProvider>
                        {children}
                    </SocketProvider>
                </AuthProvider>
            </body>
        </html>
    );
}
