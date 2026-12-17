'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Award, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

export default function CertificatesPage() {
  const query = useQuery({
    queryKey: ['learner-dashboard'],
    queryFn: () =>
      apiFetch<{
        certificates: Array<{
          id: string;
          certificateCode: string;
          courseTitleSnapshot: string;
          learnerNameSnapshot: string;
          finalScorePercent: string;
          issuedAt: string;
          verificationHash: string;
        }>;
      }>('/learning/dashboard'),
  });

  const certs = query.data?.certificates ?? [];

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-extrabold text-slate-900">Certificate Gallery</h1>
          <p className="mt-1 text-sm text-slate-600">
            Cryptographically verifiable completion certificates issued by EduSphere.
          </p>
        </div>

        {certs.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Complete 100% of lessons and pass course assessments to earn your first certificate.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {certs.map((c) => (
              <div
                key={c.id}
                className="rounded-3xl border-2 border-indigo-100 bg-gradient-to-br from-white to-indigo-50/40 p-6 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-800">
                    <Award className="h-3.5 w-3.5" /> Verified Credential
                  </span>
                  <span className="font-mono text-xs text-slate-500">{c.certificateCode}</span>
                </div>
                <h2 className="mt-4 text-lg font-extrabold text-slate-900">
                  {c.courseTitleSnapshot}
                </h2>
                <p className="mt-1 text-sm text-slate-600">Awarded to {c.learnerNameSnapshot}</p>
                <p className="mt-2 text-xs font-semibold text-indigo-700">
                  Final Score: {c.finalScorePercent}% • Issued{' '}
                  {new Date(c.issuedAt).toLocaleDateString()}
                </p>
                <Link
                  href={`/verify/${c.certificateCode}`}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Public Verification Page
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
