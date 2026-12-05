import type { Metadata } from 'next';
import { APP_NAME } from '@tycoon-yatra/shared';
import './globals.css';

export const metadata: Metadata = {
  title: `${APP_NAME} — World Tour Property Trading`,
  description: 'A playful multiplayer world-tour property-trading board game.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-amber-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
