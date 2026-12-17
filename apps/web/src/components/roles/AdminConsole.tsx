'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertOctagon, RotateCcw, ShieldAlert, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface AdminOverview {
  stats: {
    userCount: number;
    courseCount: number;
    enrollmentCount: number;
    certificateCount: number;
  };
  aiObservability: {
    totalRequests: number;
    avgLatencyMs: number;
    totalCostUsd: number;
    fallbackCount: number;
  };
  queueMetrics: { redisHealthy: boolean; queues: Record<string, unknown> };
  outbox: { pending: number; failed: number };
  flags: Array<{ id: string; key: string; enabled: boolean; description?: string | null }>;
  prompts: Array<{ id: string; promptKey: string; version: string; isActive: boolean; notes?: string | null }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    actor?: { email: string; fullName: string } | null;
  }>;
}

export function AdminConsole() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => apiFetch<AdminOverview>('/admin/overview'),
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () =>
      apiFetch<Array<{ id: string; role: string; user: { id: string; email: string; fullName: string } }>>(
        '/admin/users'
      ),
  });

  async function toggleFlag(key: string, enabled: boolean) {
    await apiFetch(`/admin/flags/${key}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
    setNotice(`Feature flag "${key}" set to ${enabled}.`);
    await queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  }

  async function activatePrompt(promptKey: string, version: string) {
    await apiFetch(`/admin/prompts/${promptKey}/activate`, {
      method: 'POST',
      body: JSON.stringify({ version }),
    });
    setNotice(`Prompt "${promptKey}" switched to ${version}.`);
    await queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  }

  async function simulateIncident(scenario: string) {
    const res = await apiFetch<{ action: string }>('/admin/incidents/simulate', {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    });
    setNotice(`Incident drill: ${res.action}`);
    await queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  }

  const data = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Platform Governance &amp; AI Operations
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage users, queues, AI kill switches, prompt rollbacks, audit logs, and controlled
          resilience drills.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">Users</p>
            <p className="mt-1 text-2xl font-bold">{data?.stats.userCount ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">Courses</p>
            <p className="mt-1 text-2xl font-bold">{data?.stats.courseCount ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-indigo-50 p-4">
            <p className="text-xs font-semibold text-indigo-800">AI Avg Latency</p>
            <p className="mt-1 text-2xl font-bold text-indigo-900">
              {data?.aiObservability.avgLatencyMs ?? 0} ms
            </p>
          </div>
          <div className="rounded-2xl bg-teal-50 p-4">
            <p className="text-xs font-semibold text-teal-800">Redis / Outbox</p>
            <p className="mt-1 text-sm font-bold text-teal-900">
              {data?.queueMetrics.redisHealthy ? 'Redis Healthy' : 'Outbox Fallback'} •{' '}
              {data?.outbox.pending ?? 0} pending
            </p>
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900">
          {notice}
        </div>
      )}

      {/* AI Feature Flags & Kill Switch + Prompt Version Rollback */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-rose-600" /> AI Kill Switch &amp; Feature Flags
          </h2>
          <div className="mt-4 space-y-3">
            {(data?.flags ?? []).map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
              >
                <div>
                  <p className="font-mono text-xs font-bold text-slate-900">{f.key}</p>
                  <p className="text-[11px] text-slate-500">{f.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFlag(f.key, !f.enabled)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold text-white ${
                    f.enabled ? 'bg-teal-600 hover:bg-teal-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {f.enabled ? 'ENABLED' : 'DISABLED'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <RotateCcw className="h-4 w-4 text-indigo-600" /> Prompt Registry &amp; Rollback
          </h2>
          <div className="mt-4 space-y-2.5">
            {(data?.prompts ?? []).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900">
                    {p.promptKey} • {p.version}
                  </p>
                  <p className="text-slate-500">{p.notes}</p>
                </div>
                {p.isActive ? (
                  <span className="rounded-full bg-teal-100 px-2.5 py-1 font-bold text-teal-800">
                    ACTIVE
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => activatePrompt(p.promptKey, p.version)}
                    className="rounded-lg border border-indigo-200 bg-white px-3 py-1 font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    Rollback to {p.version}
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
              <AlertOctagon className="h-3.5 w-3.5 text-amber-600" /> Controlled Incident Drills
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => simulateIncident('ai_kill_switch')}
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800"
              >
                Simulate AI Kill Switch
              </button>
              <button
                type="button"
                onClick={() => simulateIncident('prompt_rollback')}
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
              >
                Simulate Prompt Rollback
              </button>
              <button
                type="button"
                onClick={() => simulateIncident('restore_nominal')}
                className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800"
              >
                Restore Nominal State
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Users & Audit Log */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Users className="h-4 w-4 text-indigo-600" /> Organization Users &amp; Roles
          </h2>
          <div className="mt-3 space-y-2">
            {(usersQuery.data ?? []).map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{m.user.fullName}</p>
                  <p className="text-slate-500">{m.user.email}</p>
                </div>
                <span className="rounded-md bg-slate-900 px-2 py-0.5 font-semibold text-white">
                  {m.role}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Activity className="h-4 w-4 text-indigo-600" /> Security Audit Log
          </h2>
          <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
            {(data?.auditLogs ?? []).map((log) => (
              <div key={log.id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>{log.action}</span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="text-slate-500">
                  {log.entityType} • {log.actor?.email ?? 'system'}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
