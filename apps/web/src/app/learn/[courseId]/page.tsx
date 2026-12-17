'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  PlayCircle,
  Send,
  Timer,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch, getApiBaseUrl, getStoredAccessToken } from '@/lib/api';

interface LessonMeta {
  id: string;
  title: string;
  lessonType: string;
  durationMinutes: number;
  isFreePreview: boolean;
  prerequisites: Array<{ prerequisiteLessonId: string }>;
  resources: Array<{ id: string; title: string }>;
}

interface CoursePlayerData {
  id: string;
  title: string;
  slug: string;
  topics: Array<{ id: string; title: string; lessons: LessonMeta[] }>;
  assessments: Array<{
    id: string;
    title: string;
    versions: Array<{ id: string; timeLimitMinutes: number; maxAttempts: number; passingScorePct: number }>;
  }>;
  courseAssignments: Array<{
    id: string;
    title: string;
    instructions: string;
    maxPoints: number;
  }>;
  enrollment?: {
    id: string;
    progressPercent: number;
    lessonProgress: Array<{ lessonId: string; status: string }>;
  } | null;
}

interface ActiveLessonDetail {
  id: string;
  title: string;
  lessonType: string;
  contentMarkdown: string;
  resources: Array<{ id: string; title: string }>;
}

interface AssessmentDetail {
  id: string;
  title: string;
  version: {
    id: string;
    timeLimitMinutes: number;
    maxAttempts: number;
    passingScorePct: number;
    questions: Array<{
      id: string;
      prompt: string;
      points: number;
      options: Array<{ id: string; label: string }>;
    }>;
  };
  attempts: Array<{
    id: string;
    attemptNumber: number;
    status: string;
    percentage?: string | null;
    passed?: boolean | null;
  }>;
}

export default function LessonPlayerPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = String(params.courseId);
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Quiz state
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string[]>>({});
  const [assignmentText, setAssignmentText] = useState('');

  const courseQuery = useQuery({
    queryKey: ['player-course', courseId],
    queryFn: () => apiFetch<CoursePlayerData>(`/courses/${courseId}`),
  });

  const course = courseQuery.data;
  const allLessons = course?.topics.flatMap((t) => t.lessons) ?? [];
  const completedIds = new Set(
    (course?.enrollment?.lessonProgress ?? [])
      .filter((p) => p.status === 'COMPLETED')
      .map((p) => p.lessonId)
  );
  const currentLessonId = selectedLessonId || allLessons[0]?.id || '';

  const lessonQuery = useQuery({
    queryKey: ['player-lesson', currentLessonId],
    queryFn: () => apiFetch<ActiveLessonDetail>(`/learning/lessons/${currentLessonId}`),
    enabled: Boolean(currentLessonId),
    retry: false,
  });

  const activeAssessmentId = course?.assessments[0]?.id ?? '';
  const assessmentQuery = useQuery({
    queryKey: ['player-assessment', activeAssessmentId],
    queryFn: () => apiFetch<AssessmentDetail>(`/learning/assessments/${activeAssessmentId}`),
    enabled: Boolean(activeAssessmentId),
  });

  async function markComplete() {
    if (!currentLessonId) return;
    setErrMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ progressPercent: number }>(
        `/learning/lessons/${currentLessonId}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ watchedSeconds: 600 }),
        }
      );
      setStatusMsg(`Lesson completed! Course progress: ${res.progressPercent}%`);
      await queryClient.invalidateQueries({ queryKey: ['player-course', courseId] });
      await queryClient.invalidateQueries({ queryKey: ['learner-dashboard'] });
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : 'Unable to complete lesson');
    }
  }

  async function startQuizAttempt() {
    if (!activeAssessmentId) return;
    setErrMsg(null);
    try {
      const attempt = await apiFetch<{ id: string }>(
        `/learning/assessments/${activeAssessmentId}/attempts`,
        { method: 'POST' }
      );
      setActiveAttemptId(attempt.id);
      setStatusMsg('Timed attempt started on server clock.');
      await queryClient.invalidateQueries({ queryKey: ['player-assessment', activeAssessmentId] });
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : 'Cannot start attempt');
    }
  }

  async function submitQuizAttempt(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAttemptId) return;
    setErrMsg(null);
    try {
      const answers = Object.entries(selectedAnswers).map(([questionId, selectedOptionIds]) => ({
        questionId,
        selectedOptionIds,
      }));
      const res = await apiFetch<{ percentage: string; passed: boolean }>(
        `/learning/attempts/${activeAttemptId}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers, idempotencyKey: `ui-${activeAttemptId}` }),
        }
      );
      setActiveAttemptId(null);
      setStatusMsg(`Quiz graded: ${res.percentage}% (${res.passed ? 'PASSED' : 'NOT PASSED'})`);
      await queryClient.invalidateQueries({ queryKey: ['player-assessment', activeAssessmentId] });
      await queryClient.invalidateQueries({ queryKey: ['learner-dashboard'] });
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Quiz submission failed');
    }
  }

  async function submitAssignment(e: React.FormEvent) {
    e.preventDefault();
    const assignment = course?.courseAssignments[0];
    if (!assignment) return;
    setErrMsg(null);
    try {
      await apiFetch(`/learning/assignments/${assignment.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          textContent: assignmentText,
          idempotencyKey: `sub-${assignment.id}-${Date.now()}`,
        }),
      });
      setAssignmentText('');
      setStatusMsg('Assignment submitted to Assessor evaluation queue.');
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Assignment submission failed');
    }
  }

  async function claimCertificate() {
    setErrMsg(null);
    try {
      const cert = await apiFetch<{ certificateCode: string }>(
        `/learning/courses/${courseId}/certificate`,
        { method: 'POST' }
      );
      setStatusMsg(`Certificate issued: ${cert.certificateCode}`);
      router.push(`/verify/${cert.certificateCode}`);
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : 'Not yet eligible for certificate');
    }
  }

  async function downloadResource(resourceId: string, title: string) {
    const token = getStoredAccessToken();
    const resp = await fetch(`${getApiBaseUrl()}/media/resources/${resourceId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!resp.ok) {
      setErrMsg('Enrollment required to download resource');
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = title;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeLessonMeta = allLessons.find((l) => l.id === currentLessonId);

  return (
    <AppShell courseContext={course ? { id: course.id, title: course.title } : undefined}>
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/dashboard" className="text-xs font-semibold text-indigo-600 hover:underline">
              ← Back to Workspace
            </Link>
            <h1 className="text-xl font-extrabold text-slate-900">{course?.title ?? 'Loading...'}</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
              Progress: {course?.enrollment?.progressPercent ?? 0}%
            </span>
            <button
              type="button"
              onClick={claimCertificate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Award className="h-4 w-4" /> Claim Certificate
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
            {errMsg}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Main Lesson Content */}
          <div className="space-y-6 lg:col-span-8">
            {lessonQuery.isError ? (
              <div className="rounded-3xl border border-amber-200 bg-amber-50 p-8 text-center">
                <Lock className="mx-auto h-8 w-8 text-amber-600" />
                <h2 className="mt-3 text-lg font-bold text-amber-900">Lesson Locked by Prerequisite</h2>
                <p className="mt-1 text-sm text-amber-800">
                  {(lessonQuery.error as Error)?.message ??
                    'Complete the preceding lesson before accessing this module.'}
                </p>
              </div>
            ) : lessonQuery.data ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase text-indigo-600">
                      {lessonQuery.data.lessonType}
                    </span>
                    <h2 className="text-xl font-bold text-slate-900">{lessonQuery.data.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={markComplete}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Mark Complete
                  </button>
                </div>

                {lessonQuery.data.lessonType === 'VIDEO' && (
                  <div className="mt-4 overflow-hidden rounded-2xl bg-slate-900 p-6 text-white">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <PlayCircle className="h-10 w-10 text-indigo-400" />
                        <div>
                          <p className="text-sm font-bold">Protected EduSphere Video Stream</p>
                          <p className="text-xs text-slate-400">
                            Chapters: 00:00 Objectives • 03:00 Architecture • 08:00 Verification
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-teal-500/20 px-2.5 py-1 text-[11px] font-semibold text-teal-300">
                        Authorized
                      </span>
                    </div>
                  </div>
                )}

                <div className="mt-5 whitespace-pre-wrap rounded-2xl bg-slate-50 p-5 text-sm leading-relaxed text-slate-800">
                  {lessonQuery.data.contentMarkdown}
                </div>

                {lessonQuery.data.resources.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-bold uppercase text-slate-500">
                      Downloadable Study Resources
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {lessonQuery.data.resources.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => downloadResource(r.id, r.title)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5 text-indigo-600" /> {r.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-48 animate-pulse rounded-3xl bg-white" />
            )}

            {/* Quiz Section */}
            {assessmentQuery.data && activeLessonMeta?.lessonType === 'QUIZ' && (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {assessmentQuery.data.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Time Limit: {assessmentQuery.data.version.timeLimitMinutes}m • Max Attempts:{' '}
                      {assessmentQuery.data.version.maxAttempts} • Passing:{' '}
                      {assessmentQuery.data.version.passingScorePct}%
                    </p>
                  </div>
                  {!activeAttemptId && (
                    <button
                      type="button"
                      onClick={startQuizAttempt}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600"
                    >
                      <Timer className="h-4 w-4" /> Start Timed Attempt
                    </button>
                  )}
                </div>

                {activeAttemptId && (
                  <form onSubmit={submitQuizAttempt} className="mt-5 space-y-5">
                    {assessmentQuery.data.version.questions.map((q, qIdx) => (
                      <div key={q.id} className="rounded-2xl border border-slate-200 p-4">
                        <p className="text-sm font-semibold text-slate-900">
                          {qIdx + 1}. {q.prompt}{' '}
                          <span className="text-xs text-slate-500">({q.points} pts)</span>
                        </p>
                        <div className="mt-3 space-y-2">
                          {q.options.map((opt) => (
                            <label
                              key={opt.id}
                              className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50"
                            >
                              <input
                                type="radio"
                                name={`q-${q.id}`}
                                checked={(selectedAnswers[q.id] ?? [])[0] === opt.id}
                                onChange={() =>
                                  setSelectedAnswers((prev) => ({ ...prev, [q.id]: [opt.id] }))
                                }
                              />
                              <span>{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                    <button
                      type="submit"
                      className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                      Submit Assessment Answers
                    </button>
                  </form>
                )}

                {assessmentQuery.data.attempts.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="text-xs font-bold uppercase text-slate-500">Attempt History</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {assessmentQuery.data.attempts.map((a) => (
                        <span
                          key={a.id}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            a.passed
                              ? 'bg-teal-100 text-teal-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          Attempt #{a.attemptNumber}: {a.status}{' '}
                          {a.percentage ? `(${a.percentage}%)` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Assignment Submission Section */}
            {course?.courseAssignments[0] && activeLessonMeta?.lessonType === 'ASSIGNMENT' && (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-lg font-bold text-slate-900">
                  {course.courseAssignments[0].title}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {course.courseAssignments[0].instructions}
                </p>
                <form onSubmit={submitAssignment} className="mt-4 space-y-3">
                  <textarea
                    rows={4}
                    required
                    minLength={10}
                    value={assignmentText}
                    onChange={(e) => setAssignmentText(e.target.value)}
                    placeholder="Write your architectural solution or upload link..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Send className="h-3.5 w-3.5" /> Submit Assignment
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Right Curriculum Sidebar */}
          <aside className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
            <h2 className="px-2 text-sm font-bold uppercase tracking-wide text-slate-500">
              Curriculum Outline
            </h2>
            <div className="mt-3 space-y-4">
              {(course?.topics ?? []).map((topic, tIdx) => (
                <div key={topic.id}>
                  <p className="px-2 text-xs font-bold text-slate-900">
                    {tIdx + 1}. {topic.title}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {topic.lessons.map((lesson) => {
                      const isDone = completedIds.has(lesson.id);
                      const isLocked = lesson.prerequisites.some(
                        (pr) => !completedIds.has(pr.prerequisiteLessonId)
                      );
                      const isActive = lesson.id === currentLessonId;
                      return (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedLessonId(lesson.id)}
                            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                              isActive
                                ? 'bg-indigo-600 font-semibold text-white'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              {isDone ? (
                                <CheckCircle2
                                  className={`h-4 w-4 ${isActive ? 'text-white' : 'text-teal-600'}`}
                                />
                              ) : isLocked ? (
                                <Lock
                                  className={`h-3.5 w-3.5 ${isActive ? 'text-white' : 'text-slate-400'}`}
                                />
                              ) : (
                                <FileText className="h-3.5 w-3.5" />
                              )}
                              <span className="line-clamp-1">{lesson.title}</span>
                            </span>
                            <span className="ml-2 shrink-0 opacity-75">{lesson.durationMinutes}m</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
