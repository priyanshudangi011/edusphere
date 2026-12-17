'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Megaphone, Send, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface InstructorOverview {
  courses: Array<{
    id: string;
    title: string;
    category: string;
    status: string;
    enrollmentCount: number;
    certificateCount: number;
  }>;
  cohortRows: Array<{
    enrollmentId: string;
    courseId: string;
    courseTitle: string;
    learnerId: string;
    learnerName: string;
    learnerEmail: string;
    progressPercent: number;
    daysSinceEnroll: number;
    avgQuizScore: number | null;
    riskLevel: 'HIGH' | 'MEDIUM' | 'ON_TRACK';
    riskReasons: string[];
  }>;
  analyticsEngine: {
    summary?: {
      average_progress_percent?: number;
      completion_rate_percent?: number;
      risk_breakdown?: Record<string, number>;
    };
  };
}

export function InstructorDashboard() {
  const queryClient = useQueryClient();
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['instructor-overview'],
    queryFn: () => apiFetch<InstructorOverview>('/instructor/overview'),
  });

  async function postAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const courseId = selectedCourseId || query.data?.courses[0]?.id;
    if (!courseId) return;
    await apiFetch(`/instructor/courses/${courseId}/announcements`, {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, body: annBody }),
    });
    setAnnTitle('');
    setAnnBody('');
    setStatusMsg('Course announcement published to cohort.');
    await queryClient.invalidateQueries({ queryKey: ['instructor-overview'] });
  }

  async function sendIntervention(learnerId: string, courseId: string, learnerName: string) {
    await apiFetch('/instructor/interventions', {
      method: 'POST',
      body: JSON.stringify({
        targetUserId: learnerId,
        courseId,
        message: `Hi ${learnerName}, checking in on your course pace—join Friday office hours or ask the AI assistant for a 20-minute catch-up plan!`,
      }),
    });
    setStatusMsg(`Supportive intervention sent to ${learnerName}.`);
  }

  const data = query.data;
  const rows = data?.cohortRows ?? [];
  const atRiskCount = rows.filter((r) => r.riskLevel !== 'ON_TRACK').length;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900">Instructor Cohort &amp; Analytics</h1>
        <p className="mt-1 text-sm text-slate-600">
          Monitor learner pace, explainable at-risk indicators, and supportive interventions.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">Assigned Courses</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{data?.courses.length ?? 0}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">Active Enrollments</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{rows.length}</p>
          </div>
          <div className="rounded-2xl bg-amber-50 p-4">
            <p className="text-xs font-semibold text-amber-800">At-Risk Learners</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{atRiskCount}</p>
          </div>
          <div className="rounded-2xl bg-teal-50 p-4">
            <p className="text-xs font-semibold text-teal-800">Avg Progress</p>
            <p className="mt-1 text-2xl font-bold text-teal-900">
              {data?.analyticsEngine?.summary?.average_progress_percent ??
                (rows.length
                  ? Math.round(rows.reduce((a, b) => a + b.progressPercent, 0) / rows.length)
                  : 0)}
              %
            </p>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          {statusMsg}
        </div>
      )}

      {/* Cohort Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <Users className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Learner Cohort Monitoring</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Learner</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Quiz Avg</th>
                <th className="px-4 py-3">Explainable Risk</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.enrollmentId}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{r.learnerName}</p>
                    <p className="text-xs text-slate-500">{r.learnerEmail}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{r.courseTitle}</td>
                  <td className="px-4 py-3 font-semibold">{r.progressPercent}%</td>
                  <td className="px-4 py-3">
                    {r.avgQuizScore !== null ? `${r.avgQuizScore}%` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        r.riskLevel === 'HIGH'
                          ? 'bg-rose-100 text-rose-800'
                          : r.riskLevel === 'MEDIUM'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-teal-100 text-teal-800'
                      }`}
                    >
                      {r.riskLevel !== 'ON_TRACK' && <AlertTriangle className="h-3 w-3" />}
                      {r.riskLevel}
                    </span>
                    {r.riskReasons.length > 0 && (
                      <p className="mt-1 text-[11px] text-slate-500">{r.riskReasons.join('; ')}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => sendIntervention(r.learnerId, r.courseId, r.learnerName)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Send Check-In
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Course Announcement */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Megaphone className="h-4 w-4 text-indigo-600" /> Publish Course Announcement
        </h2>
        <form onSubmit={postAnnouncement} className="mt-4 grid gap-3 sm:grid-cols-3">
          <select
            value={selectedCourseId || data?.courses[0]?.id || ''}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            {(data?.courses ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder="Announcement title"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Message to learners..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Send className="h-3.5 w-3.5" /> Post
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
