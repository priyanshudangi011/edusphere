'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Award, BookOpen, CalendarClock, CheckCircle2, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface LearnerDashboardData {
  enrollments: Array<{
    id: string;
    courseId: string;
    status: string;
    progressPercent: number;
    course: {
      id: string;
      slug: string;
      title: string;
      category: string;
      difficulty: string;
      estimatedMinutes: number;
    };
  }>;
  grades: Array<{
    id: string;
    numericScore: string;
    maxScore: string;
    percentage: string;
    letterGrade: string;
    status: string;
    overallFeedback?: string | null;
    attempt?: { assessmentVersion: { assessment: { title: string } } } | null;
    submission?: { assignment: { title: string } } | null;
  }>;
  certificates: Array<{
    id: string;
    certificateCode: string;
    courseTitleSnapshot: string;
    finalScorePercent: string;
  }>;
  reminders: Array<{
    id: string;
    title: string;
    scheduledFor: string;
  }>;
  recommendations: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    difficulty: string;
    priceCents: number;
  }>;
}

export function LearnerDashboard({ fullName }: { fullName: string }) {
  const query = useQuery({
    queryKey: ['learner-dashboard'],
    queryFn: () => apiFetch<LearnerDashboardData>('/learning/dashboard'),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white" />
        <div className="grid gap-4 md:grid-cols-3">
          <div className="h-44 animate-pulse rounded-2xl bg-white" />
          <div className="h-44 animate-pulse rounded-2xl bg-white" />
          <div className="h-44 animate-pulse rounded-2xl bg-white" />
        </div>
      </div>
    );
  }

  const data = query.data;
  const enrollments = data?.enrollments ?? [];
  const grades = data?.grades ?? [];
  const certs = data?.certificates ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Welcome back, {fullName}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track active courses, complete sequential checkpoints, and earn verified certificates.
          </p>
        </div>
        <div className="flex gap-3">
          <div className="rounded-2xl bg-indigo-50 px-4 py-2.5 text-center">
            <p className="text-xl font-bold text-indigo-700">{enrollments.length}</p>
            <p className="text-[11px] font-semibold text-indigo-900">Enrolled</p>
          </div>
          <div className="rounded-2xl bg-teal-50 px-4 py-2.5 text-center">
            <p className="text-xl font-bold text-teal-700">{certs.length}</p>
            <p className="text-[11px] font-semibold text-teal-900">Certificates</p>
          </div>
        </div>
      </div>

      {/* Continue Learning */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Continue Learning</h2>
          <Link href="/" className="text-xs font-semibold text-indigo-600 hover:underline">
            Browse Catalog
          </Link>
        </div>
        {enrollments.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            You have not enrolled in any courses yet.{' '}
            <Link href="/" className="font-semibold text-indigo-600 underline">
              Explore courses
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {enrollments.map((enr) => (
              <div
                key={enr.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-700">
                      {enr.course.category}
                    </span>
                    <span className="text-slate-500">{enr.status}</span>
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-slate-900">{enr.course.title}</h3>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Progress</span>
                    <span>{enr.progressPercent}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${enr.progressPercent}%` }}
                    />
                  </div>
                  <Link
                    href={`/learn/${enr.courseId}`}
                    className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-indigo-600"
                  >
                    {enr.progressPercent >= 100 ? 'Review & Certificate' : 'Continue Lesson'}{' '}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Gradebook + Study Reminders */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <BookOpen className="h-4 w-4 text-indigo-600" /> Gradebook &amp; Assessor Feedback
          </h2>
          {grades.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              Complete a quiz or submit an assignment to view published grades here.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {grades.map((g) => (
                <div key={g.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900">
                      {g.attempt?.assessmentVersion.assessment.title ??
                        g.submission?.assignment.title ??
                        'Course Evaluation'}
                    </p>
                    <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                      {g.percentage}% ({g.letterGrade})
                    </span>
                  </div>
                  {g.overallFeedback && (
                    <p className="mt-1 text-xs text-slate-600">{g.overallFeedback}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <CalendarClock className="h-4 w-4 text-amber-500" /> Approved Study Reminders
            </h2>
            {(data?.reminders ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Use the AI Assistant to propose and approve a personalized study reminder.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data?.reminders.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-900">{r.title}</span>
                    <span className="text-slate-600">
                      {new Date(r.scheduledFor).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" /> Recommended Next Courses
            </h2>
            <div className="mt-3 space-y-2">
              {(data?.recommendations ?? []).map((rec) => (
                <Link
                  key={rec.id}
                  href={`/courses/${rec.slug}`}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{rec.title}</p>
                    <p className="text-slate-500">
                      {rec.category} • {rec.difficulty}
                    </p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-slate-300" />
                </Link>
              ))}
            </div>
          </div>

          {certs.length > 0 && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold text-teal-900">
                  <Award className="h-4 w-4" /> Latest Certificate
                </span>
                <Link href="/certificates" className="text-xs font-semibold text-teal-700 underline">
                  View All
                </Link>
              </div>
              <p className="mt-1 text-xs text-teal-800">{certs[0].courseTitleSnapshot}</p>
              <p className="mt-0.5 font-mono text-[11px] text-teal-700">{certs[0].certificateCode}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
