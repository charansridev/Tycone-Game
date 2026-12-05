import type { Metadata, Viewport } from 'next';
import { APP_NAME } from '@tycoon-yatra/shared';
import './globals.css';

export const metadata: Metadata = {
  title: `${APP_NAME} — World Tour Property Trading`,
  description: 'A playful multiplayer world-tour property-trading board game.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-amber-50 text-slate-900 antialiased transition-colors dark:bg-slate-950 dark:text-slate-100">
        {children}
      </body>
    </html>
  );
}
