import './globals.css';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { EconomiaProvider } from './context/EconomiaContext';
import { SocketProvider } from './context/SocketContext';

export const metadata = {
    title: 'FIPP21 - Plataforma Multiplayer de Blackjack',
    description: 'Jogo de cartas 21 multiplayer em tempo real com regras autênticas, mesas exclusivas e saldo virtual.'
};

const themeInitScript = `
(function () {
  try {
    var saved = localStorage.getItem('fipp21_theme');
    var theme = (saved === 'light' || saved === 'dark')
      ? saved
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
`;

export default function RootLayout({ children }) {
    return (
        <html lang="pt-BR" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
            </head>
            <body suppressHydrationWarning>
                <ThemeProvider>
                    <AuthProvider>
                        <EconomiaProvider>
                            <SocketProvider>
                                {children}
                            </SocketProvider>
                        </EconomiaProvider>
                    </AuthProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}
