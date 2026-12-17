'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, History } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface SubmissionItem {
  id: string;
  status: string;
  textContent: string;
  submittedAt: string;
  user: { id: string; fullName: string; email: string };
  assignment: {
    id: string;
    title: string;
    maxPoints: number;
    course: { id: string; title: string };
    rubric?: {
      criteria: Array<{ id: string; title: string; description: string; maxPoints: number }>;
    } | null;
  };
  grade?: {
    id: string;
    numericScore: string;
    maxScore: string;
    percentage: string;
    letterGrade: string;
    status: string;
    overallFeedback?: string | null;
    revisions: Array<{ id: string; previousScore: string; newScore: string; reason: string; createdAt: string }>;
  } | null;
}

export function AssessorConsole() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState('');
  const [scores, setScores] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState('Strong architectural breakdown and clear boundary reasoning.');
  const [reviseReason, setReviseReason] = useState('');
  const [reviseScore, setReviseScore] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const queueQuery = useQuery({
    queryKey: ['assessor-queue'],
    queryFn: () => apiFetch<SubmissionItem[]>('/assessor/queue'),
  });

  const active =
    (queueQuery.data ?? []).find((s) => s.id === selectedId) ?? queueQuery.data?.[0];

  async function publishGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!active) return;
    const criteria = active.assignment.rubric?.criteria ?? [];
    const criteriaScores = criteria.map((c) => ({
      criterionId: c.id,
      pointsAwarded: scores[c.id] ?? Math.round(c.maxPoints * 0.85),
    }));

    await apiFetch(`/assessor/submissions/${active.id}/grade`, {
      method: 'POST',
      body: JSON.stringify({
        criteriaScores,
        overallFeedback: feedback,
        publishImmediately: true,
      }),
    });
    setStatusMsg('Rubric grade aggregated and published.');
    await queryClient.invalidateQueries({ queryKey: ['assessor-queue'] });
  }

  async function reviseGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!active?.grade) return;
    await apiFetch(`/assessor/grades/${active.grade.id}/revise`, {
      method: 'POST',
      body: JSON.stringify({
        newNumericScore: Number(reviseScore),
        reason: reviseReason,
      }),
    });
    setReviseReason('');
    setReviseScore('');
    setStatusMsg('Grade revision recorded in immutable audit history.');
    await queryClient.invalidateQueries({ queryKey: ['assessor-queue'] });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900">Assessor Evaluation Queue</h1>
        <p className="mt-1 text-sm text-slate-600">
          Evaluate learner submissions with structured rubrics, publish authoritative grades, and
          record audited re-evaluations.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          {statusMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase text-slate-500">
            <ClipboardCheck className="h-4 w-4 text-indigo-600" /> Submissions (
            {queueQuery.data?.length ?? 0})
          </h2>
          <div className="mt-3 space-y-2">
            {(queueQuery.data ?? []).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setSelectedId(sub.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                  sub.id === active?.id
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-100 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{sub.user.fullName}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      sub.status === 'GRADED'
                        ? 'bg-teal-100 text-teal-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {sub.status}
                  </span>
                </div>
                <p className="mt-1 text-slate-600">{sub.assignment.title}</p>
                <p className="text-[11px] text-slate-400">{sub.assignment.course.title}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
          {active ? (
            <>
              <div>
                <h2 className="text-lg font-bold text-slate-900">{active.assignment.title}</h2>
                <p className="text-xs text-slate-500">
                  Learner: {active.user.fullName} ({active.user.email})
                </p>
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
                  {active.textContent}
                </div>
              </div>

              <form onSubmit={publishGrade} className="space-y-4 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-bold text-slate-900">Rubric Scoring Matrix</h3>
                {(active.assignment.rubric?.criteria ?? []).map((c) => {
                  const currentVal = scores[c.id] ?? Math.round(c.maxPoints * 0.85);
                  return (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{c.title}</p>
                        <p className="text-xs text-slate-500">{c.description}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={c.maxPoints}
                          value={currentVal}
                          onChange={(e) =>
                            setScores((prev) => ({
                              ...prev,
                              [c.id]: Math.min(c.maxPoints, Math.max(0, Number(e.target.value))),
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-semibold"
                        />
                        <span className="text-xs text-slate-500">/ {c.maxPoints}</span>
                      </div>
                    </div>
                  );
                })}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Assessor Feedback
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> Publish Authoritative Grade
                </button>
              </form>

              {active.grade && (
                <div className="space-y-4 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between rounded-xl bg-teal-50 p-3.5 text-sm">
                    <span className="font-bold text-teal-900">
                      Current Published Grade: {active.grade.numericScore}/{active.grade.maxScore} (
                      {active.grade.percentage}% • {active.grade.letterGrade})
                    </span>
                    <span className="text-xs font-semibold text-teal-700">{active.grade.status}</span>
                  </div>

                  <form onSubmit={reviseGrade} className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="number"
                      required
                      min={0}
                      max={Number(active.grade.maxScore)}
                      value={reviseScore}
                      onChange={(e) => setReviseScore(e.target.value)}
                      placeholder="Revised score"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={reviseReason}
                      onChange={(e) => setReviseReason(e.target.value)}
                      placeholder="Audit reason for re-evaluation..."
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Record Audited Revision
                    </button>
                  </form>

                  {active.grade.revisions.length > 0 && (
                    <div>
                      <p className="flex items-center gap-1 text-xs font-bold uppercase text-slate-500">
                        <History className="h-3.5 w-3.5" /> Grade Revision History
                      </p>
                      <ul className="mt-2 space-y-1">
                        {active.grade.revisions.map((rev) => (
                          <li key={rev.id} className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                            {rev.previousScore} → <strong>{rev.newScore}</strong>: {rev.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-500">No submissions in evaluation queue.</p>
          )}
        </div>
      </div>
    </div>
  );
}
