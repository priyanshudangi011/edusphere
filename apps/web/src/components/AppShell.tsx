'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Bell,
  BookOpen,
  Compass,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '@/components/Providers';
import { AiAssistantDrawer } from '@/components/AiAssistantDrawer';
import { apiFetch } from '@/lib/api';

export function AppShell({
  children,
  courseContext,
}: {
  children: React.ReactNode;
  courseContext?: { id: string; title: string };
}) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const notifQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; title: string; body: string; readAt: string | null }>; unreadCount: number }>(
        '/notifications'
      ),
    enabled: Boolean(user),
  });

  const navItems = [
    { href: '/dashboard', label: 'Workspace', icon: LayoutDashboard },
    { href: '/', label: 'Course Catalog', icon: Compass },
    { href: '/certificates', label: 'Certificates', icon: Award },
  ];

  const roleBadgeColor: Record<string, string> = {
    LEARNER: 'bg-indigo-500/20 text-indigo-200',
    INSTRUCTOR: 'bg-teal-500/20 text-teal-200',
    COURSE_AUTHOR: 'bg-amber-500/20 text-amber-200',
    ASSESSOR: 'bg-purple-500/20 text-purple-200',
    ADMIN: 'bg-rose-500/20 text-rose-200',
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-slate-100 lg:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 shadow-sm">
            <GraduationCap className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-white">EduSphere</span>
            <p className="text-[11px] text-slate-400">Orion LMS Platform</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary Sidebar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}

          {user && (
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="mt-4 flex w-full items-center gap-3 rounded-xl border border-indigo-500/30 bg-indigo-950/50 px-3.5 py-2.5 text-sm font-medium text-indigo-200 hover:bg-indigo-900/60"
            >
              <Sparkles className="h-4 w-4 text-amber-400" />
              AI Learning Assistant
            </button>
          )}
        </nav>

        <div className="border-t border-slate-800 p-4">
          {user ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
                  <p className="truncate text-xs text-slate-400">{user.email}</p>
                </div>
              </div>
              <span
                className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  roleBadgeColor[user.role] ?? 'bg-slate-700 text-slate-200'
                }`}
              >
                {user.role}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  router.push('/login');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="block rounded-xl bg-indigo-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Sign In
            </Link>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <div className="relative flex w-64 flex-col bg-slate-900 p-4 text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="font-bold">EduSphere</span>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              <span className="font-medium text-slate-900">
                {user ? `${user.organizationSlug} • ${user.role}` : 'EduSphere Academy'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => setAiOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Ask AI
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifOpen((v) => !v)}
                    aria-label="Notifications"
                    className="relative rounded-full border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <Bell className="h-4 w-4" />
                    {(notifQuery.data?.unreadCount ?? 0) > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                        {notifQuery.data?.unreadCount}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Notifications
                      </p>
                      <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                        {(notifQuery.data?.items ?? []).length === 0 ? (
                          <p className="text-xs text-slate-500">All caught up.</p>
                        ) : (
                          notifQuery.data?.items.slice(0, 6).map((n) => (
                            <div key={n.id} className="rounded-xl bg-slate-50 p-2.5 text-xs">
                              <p className="font-semibold text-slate-900">{n.title}</p>
                              <p className="mt-0.5 text-slate-600">{n.body}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
            <Link
              href="/verify/EDU-ORION-2026-0001"
              className="hidden items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600" /> Verify Cert
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>

      {user && (
        <AiAssistantDrawer
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          courseId={courseContext?.id}
          courseTitle={courseContext?.title}
        />
      )}
    </div>
  );
}
