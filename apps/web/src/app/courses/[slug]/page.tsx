'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Lock,
  PlayCircle,
  User,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  difficulty: string;
  estimatedMinutes: number;
  priceCents: number;
  prerequisitesText?: string | null;
  author: { fullName: string; bio?: string | null };
  topics: Array<{
    id: string;
    title: string;
    lessons: Array<{
      id: string;
      title: string;
      lessonType: string;
      durationMinutes: number;
      isFreePreview: boolean;
      prerequisites: Array<{ prerequisiteLessonId: string }>;
    }>;
  }>;
  enrollment?: { id: string; status: string; progressPercent: number } | null;
}

export default function CourseDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params.slug);
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const courseQuery = useQuery({
    queryKey: ['course', slug],
    queryFn: () => apiFetch<CourseDetail>(`/courses/${slug}`),
  });

  async function handleEnroll() {
    if (!user) {
      router.push('/login');
      return;
    }
    const course = courseQuery.data;
    if (!course) return;
    setBusy(true);
    setErr(null);

    try {
      if (course.priceCents > 0) {
        const checkout = await apiFetch<{ transaction: { id: string } }>('/payments/sandbox/checkout', {
          method: 'POST',
          body: JSON.stringify({ courseId: course.id }),
        });
        await apiFetch(`/payments/sandbox/confirm/${checkout.transaction.id}`, {
          method: 'POST',
        });
      } else {
        await apiFetch(`/learning/courses/${course.id}/enroll`, {
          method: 'POST',
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['course', slug] });
      await queryClient.invalidateQueries({ queryKey: ['learner-dashboard'] });
      router.push(`/learn/${course.id}`);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Enrollment failed');
    } finally {
      setBusy(false);
    }
  }

  const course = courseQuery.data;

  return (
    <AppShell courseContext={course ? { id: course.id, title: course.title } : undefined}>
      <div className="mx-auto max-w-6xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Catalog
        </Link>

        {courseQuery.isLoading ? (
          <div className="mt-6 h-64 animate-pulse rounded-2xl bg-white p-8" />
        ) : !course ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            Course not found.
          </div>
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-700">
                    {course.category}
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                    {course.difficulty}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> {course.estimatedMinutes} mins
                  </span>
                </div>
                <h1 className="mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl">
                  {course.title}
                </h1>
                <p className="mt-2 text-base text-slate-600">{course.subtitle}</p>
                <p className="mt-4 text-sm leading-relaxed text-slate-700">{course.description}</p>

                {course.prerequisitesText && (
                  <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    <span className="font-bold">Prerequisites: </span>
                    {course.prerequisitesText}
                  </div>
                )}
              </div>

              {/* Curriculum Accordion */}
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Course Curriculum</h2>
                <div className="mt-4 space-y-4">
                  {course.topics.map((topic, tIdx) => (
                    <div key={topic.id} className="overflow-hidden rounded-2xl border border-slate-200">
                      <div className="bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900">
                        {tIdx + 1}. {topic.title}
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {topic.lessons.map((lesson) => (
                          <li
                            key={lesson.id}
                            className="flex items-center justify-between px-4 py-3 text-sm"
                          >
                            <div className="flex items-center gap-2.5">
                              {lesson.lessonType === 'VIDEO' ? (
                                <PlayCircle className="h-4 w-4 text-indigo-600" />
                              ) : (
                                <FileText className="h-4 w-4 text-teal-600" />
                              )}
                              <span className="font-medium text-slate-800">{lesson.title}</span>
                              {lesson.isFreePreview && (
                                <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700">
                                  Free Preview
                                </span>
                              )}
                              {lesson.prerequisites.length > 0 && (
                                <span title="Sequential prerequisite required">
                                  <Lock className="h-3.5 w-3.5 text-slate-400" />
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-500">{lesson.durationMinutes}m</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Enrollment Sidebar */}
            <aside className="space-y-5 lg:col-span-4">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Enrollment
                </p>
                <p className="mt-2 text-3xl font-extrabold text-slate-900">
                  {course.priceCents === 0 ? 'Free' : `$${(course.priceCents / 100).toFixed(2)}`}
                </p>
                {course.priceCents > 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    Sandbox checkout simulation only — no real charges.
                  </p>
                )}

                {err && (
                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                    {err}
                  </div>
                )}

                {course.enrollment ? (
                  <div className="mt-5 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-teal-700">
                      <CheckCircle2 className="h-4 w-4" /> Enrolled ({course.enrollment.progressPercent}%)
                    </div>
                    <Link
                      href={`/learn/${course.id}`}
                      className="block w-full rounded-xl bg-indigo-600 py-3 text-center text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                      Continue Learning
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleEnroll}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {course.priceCents > 0 && <CreditCard className="h-4 w-4" />}
                    {busy
                      ? 'Processing...'
                      : course.priceCents > 0
                        ? 'Sandbox Pay & Enroll'
                        : 'Enroll Now'}
                  </button>
                )}

                <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-600">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <User className="h-4 w-4 text-indigo-600" />
                    Author: {course.author.fullName}
                  </div>
                  <p className="mt-1">{course.author.bio ?? 'Senior Engineering Instructor'}</p>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}
