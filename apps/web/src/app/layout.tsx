import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Portfolio Builder',
  description:
    'Turn your CV and a short conversation into a personal website you own.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="logo">
              <span className="logo-mark" aria-hidden="true">
                ◆
              </span>
              Portfolio Builder
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
