'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface VerifyPayload {
  valid: boolean;
  revoked: boolean;
  revocationReason?: string | null;
  certificateCode: string;
  verificationHash: string;
  learnerName: string;
  courseTitle: string;
  finalScorePercent: string;
  issuedAt: string;
}

export default function VerifyCertificatePage() {
  const params = useParams<{ code: string }>();
  const code = String(params.code);

  const query = useQuery({
    queryKey: ['verify-cert', code],
    queryFn: () => apiFetch<VerifyPayload>(`/learning/certificates/verify/${encodeURIComponent(code)}`),
    retry: false,
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <Link href="/" className="text-xs font-semibold text-indigo-600 hover:underline">
          ← EduSphere Home
        </Link>

        {query.isLoading ? (
          <p className="mt-6 text-sm text-slate-500">Verifying credential...</p>
        ) : query.isError || !query.data ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">
            <ShieldAlert className="h-7 w-7 text-rose-600" />
            <h1 className="mt-2 text-lg font-bold">Certificate Not Found</h1>
            <p className="mt-1 text-sm">No verified certificate matches code {code}.</p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-bold ${
                query.data.valid ? 'bg-teal-100 text-teal-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              {query.data.valid ? (
                <>
                  <CheckCircle2 className="h-4 w-4" /> Authentic &amp; Active Certificate
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4" /> Revoked: {query.data.revocationReason}
                </>
              )}
            </div>

            <h1 className="text-2xl font-extrabold text-slate-900">{query.data.courseTitle}</h1>
            <p className="text-base text-slate-700">
              Recipient: <strong>{query.data.learnerName}</strong>
            </p>
            <div className="rounded-2xl bg-slate-50 p-4 text-xs text-slate-600 space-y-1">
              <p>
                <strong>Certificate Code:</strong>{' '}
                <span className="font-mono">{query.data.certificateCode}</span>
              </p>
              <p>
                <strong>Final Score:</strong> {query.data.finalScorePercent}%
              </p>
              <p>
                <strong>Issued At:</strong> {new Date(query.data.issuedAt).toLocaleString()}
              </p>
              <p className="break-all">
                <strong>SHA-256 Hash:</strong>{' '}
                <span className="font-mono">{query.data.verificationHash}</span>
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
