import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth';
import { Nav } from '@/components/Nav';
import './globals.css';

export const metadata: Metadata = {
  title: 'Event Management',
  description: 'Create events, discover upcoming events, and manage registrations.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <Nav />
          <main className="wrap">{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}
