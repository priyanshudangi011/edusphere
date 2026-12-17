import type { Metadata } from 'next';
import { Providers } from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'EduSphere — Intelligent Learning Management System',
  description:
    'Enterprise-grade LMS with server-authoritative assessments, rubric grading, verified certificates, and grounded AI study assistance.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
