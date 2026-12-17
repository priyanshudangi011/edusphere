'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GraduationCap, Lock, Mail } from 'lucide-react';
import { useAuth } from '@/components/Providers';

const ENABLE_DEMO_SWITCHER =
  process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === 'true' ||
  process.env.NODE_ENV !== 'production';

const DEMO_ACCOUNTS = [
  { role: 'Learner', email: 'learner@edusphere.dev', name: 'Aarav Mehta' },
  { role: 'Instructor', email: 'instructor@edusphere.dev', name: 'Prof. Vikram Rao' },
  { role: 'Course Author', email: 'author@edusphere.dev', name: 'Neha Sharma' },
  { role: 'Assessor', email: 'assessor@edusphere.dev', name: 'Dr. Kabir Nair' },
  { role: 'Administrator', email: 'admin@edusphere.dev', name: 'Priyanshu Dangi' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState(ENABLE_DEMO_SWITCHER ? 'learner@edusphere.dev' : '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  async function quickLogin(demoEmail: string) {
    setEmail(demoEmail);
    setPassword('EduSphere!2026');
    setBusy(true);
    setError(null);
    try {
      await login(demoEmail, 'EduSphere!2026');
      router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl md:grid-cols-12">
        <div className="bg-slate-900 p-8 text-white md:col-span-5">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold">EduSphere</span>
          </Link>
          <h1 className="mt-6 text-2xl font-bold">Role-Based Workspace Access</h1>
          <p className="mt-2 text-sm text-slate-300">
            Select a synthetic assessment account below or sign in with your credentials. All
            permissions are enforced server-side.
          </p>

          {ENABLE_DEMO_SWITCHER ? (
            <div className="mt-6 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                One-Click Synthetic Role Switcher (Local/Test)
              </p>
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={busy}
                  onClick={() => quickLogin(acct.email)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-left text-xs transition hover:border-indigo-400 hover:bg-slate-800"
                >
                  <div>
                    <p className="font-semibold text-white">{acct.role}</p>
                    <p className="text-slate-400">{acct.name}</p>
                  </div>
                  <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 font-mono text-[10px] text-indigo-200">
                    Demo
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-slate-700 bg-slate-800/60 p-4 text-xs text-slate-300">
              <p className="font-semibold text-white">Protected Production Environment</p>
              <p className="mt-1">
                One-click privileged role switching is disabled in public deployments. Sign in with
                authorized credentials or register a Learner account.
              </p>
            </div>
          )}
        </div>

        <div className="p-8 md:col-span-7">
          <h2 className="text-2xl font-bold text-slate-900">Sign In</h2>
          <p className="mt-1 text-sm text-slate-600">
            New to EduSphere?{' '}
            <Link href="/register" className="font-semibold text-indigo-600 hover:underline">
              Create a learner account
            </Link>
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                Email address
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy ? 'Signing in...' : 'Sign In to Workspace'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
