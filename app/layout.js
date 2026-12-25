import '@fontsource-variable/inter';
import './globals.css';
import Notices from '../components/Notices';
import Pwa from '../components/Pwa';
import Nav from '../components/Nav';
import Xmas from '../components/Xmas';

export const metadata = {
  title: 'Mechwart Tippverseny',
  description: 'Tippelj a Mechwart Esport Bajnokság CS2 és LoL meccseire, gyűjtsd a pontokat, és legyél te a Tippkirály!',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Mechwart', statusBarStyle: 'black-translucent' },
};

export const viewport = { themeColor: '#050915', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="hu">
      <body>
        <div className="bg" aria-hidden="true" />
        <Nav />
        {children}
        <Notices />
        <Pwa />
        <Xmas />
      </body>
    </html>
  );
}
