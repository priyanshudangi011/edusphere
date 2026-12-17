'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, BookPlus, CheckCircle2, Layers, PlusCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  category: string;
  difficulty: string;
  status: 'DRAFT' | 'REVIEW' | 'PUBLISHED' | 'ARCHIVED';
  currentVersion: number;
}

interface CourseDetail {
  id: string;
  title: string;
  status: string;
  currentVersion: number;
  topics: Array<{
    id: string;
    title: string;
    lessons: Array<{ id: string; title: string; lessonType: string; durationMinutes: number }>;
  }>;
  versions: Array<{ id: string; versionNumber: number; status: string; changeSummary?: string | null }>;
}

export function AuthorStudio() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>('');
  const [newTitle, setNewTitle] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newCategory, setNewCategory] = useState('AI Engineering');
  const [topicTitle, setTopicTitle] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const coursesQuery = useQuery({
    queryKey: ['author-courses'],
    queryFn: () => apiFetch<CourseSummary[]>('/courses?scope=manage&pageSize=30'),
  });

  const activeId = selectedId || coursesQuery.data?.[0]?.id || '';

  const detailQuery = useQuery({
    queryKey: ['author-course-detail', activeId],
    queryFn: () => apiFetch<CourseDetail>(`/courses/${activeId}`),
    enabled: Boolean(activeId),
  });

  async function createCourse(e: React.FormEvent) {
    e.preventDefault();
    const created = await apiFetch<CourseSummary>('/courses', {
      method: 'POST',
      body: JSON.stringify({
        title: newTitle,
        slug: newSlug,
        subtitle: `${newTitle} — structured curriculum with assessments and projects.`,
        description: `Comprehensive course covering ${newTitle} with hands-on modules, quizzes, and rubric-graded capstone.`,
        category: newCategory,
        difficulty: 'INTERMEDIATE',
        estimatedMinutes: 240,
      }),
    });
    setNewTitle('');
    setNewSlug('');
    setSelectedId(created.id);
    setFeedback(`Created draft course "${created.title}" (v1).`);
    await queryClient.invalidateQueries({ queryKey: ['author-courses'] });
  }

  async function addTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId) return;
    await apiFetch(`/courses/${activeId}/topics`, {
      method: 'POST',
      body: JSON.stringify({ title: topicTitle }),
    });
    setTopicTitle('');
    setFeedback('Topic added to curriculum.');
    await queryClient.invalidateQueries({ queryKey: ['author-course-detail', activeId] });
  }

  async function addLesson(e: React.FormEvent) {
    e.preventDefault();
    const tId = selectedTopicId || detailQuery.data?.topics[0]?.id;
    if (!activeId || !tId) return;
    await apiFetch(`/courses/${activeId}/topics/${tId}/lessons`, {
      method: 'POST',
      body: JSON.stringify({
        title: lessonTitle,
        lessonType: 'READING',
        durationMinutes: 15,
        contentMarkdown: `# ${lessonTitle}\n\nAuthor-created reading module inside EduSphere Studio.`,
      }),
    });
    setLessonTitle('');
    setFeedback('Lesson added to topic.');
    await queryClient.invalidateQueries({ queryKey: ['author-course-detail', activeId] });
  }

  async function transitionStatus(status: 'DRAFT' | 'REVIEW' | 'PUBLISHED' | 'ARCHIVED') {
    if (!activeId) return;
    await apiFetch(`/courses/${activeId}/transition`, {
      method: 'POST',
      body: JSON.stringify({ status, changeSummary: `Studio transition to ${status}` }),
    });
    setFeedback(`Course transitioned to ${status} and new version snapshot recorded.`);
    await queryClient.invalidateQueries({ queryKey: ['author-courses'] });
    await queryClient.invalidateQueries({ queryKey: ['author-course-detail', activeId] });
  }

  async function reverseTopicsOrder() {
    const topics = detailQuery.data?.topics ?? [];
    if (topics.length < 2) return;
    await apiFetch(`/courses/${activeId}/reorder`, {
      method: 'POST',
      body: JSON.stringify({ topicIds: [...topics].reverse().map((t) => t.id) }),
    });
    setFeedback('Topic order updated.');
    await queryClient.invalidateQueries({ queryKey: ['author-course-detail', activeId] });
  }

  const detail = detailQuery.data;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold text-slate-900">Course Authoring Studio</h1>
        <p className="mt-1 text-sm text-slate-600">
          Author structured topics, lessons, quizzes, lifecycle states (Draft → Review → Published),
          and immutable version history.
        </p>

        <form onSubmit={createCourse} className="mt-5 grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            value={newTitle}
            onChange={(e) => {
              setNewTitle(e.target.value);
              if (!newSlug) {
                setNewSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)/g, '')
                );
              }
            }}
            placeholder="New course title..."
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
            placeholder="course-slug"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option>AI Engineering</option>
            <option>Web Development</option>
            <option>React</option>
            <option>Python</option>
            <option>Databases</option>
            <option>Cloud Computing</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <BookPlus className="h-4 w-4" /> Create Draft Course
          </button>
        </form>
      </div>

      {feedback && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          {feedback}
        </div>
      )}

      {/* 3-Pane Studio */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Managed Courses ({coursesQuery.data?.length ?? 0})
          </h2>
          <div className="mt-3 max-h-[460px] space-y-2 overflow-y-auto">
            {(coursesQuery.data ?? []).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                  c.id === activeId
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-100 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{c.title}</span>
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {c.status}
                  </span>
                </div>
                <p className="mt-1 text-slate-500">
                  {c.category} • v{c.currentVersion}
                </p>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
          {detail ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{detail.title}</h2>
                  <p className="text-xs text-slate-500">
                    Status: <span className="font-semibold">{detail.status}</span> • Version{' '}
                    {detail.currentVersion}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => transitionStatus('REVIEW')}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                  >
                    Submit Review
                  </button>
                  <button
                    type="button"
                    onClick={() => transitionStatus('PUBLISHED')}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Publish v{detail.currentVersion + 1}
                  </button>
                  <button
                    type="button"
                    onClick={reverseTopicsOrder}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" /> Reorder Topics
                  </button>
                </div>
              </div>

              {/* Add Topic & Lesson Forms */}
              <div className="grid gap-3 xl:grid-cols-2">
                <form onSubmit={addTopic} className="flex min-w-0 gap-2">
                  <input
                    type="text"
                    required
                    value={topicTitle}
                    onChange={(e) => setTopicTitle(e.target.value)}
                    placeholder="New topic title..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                  >
                    <PlusCircle className="h-3.5 w-3.5" /> Topic
                  </button>
                </form>

                <form onSubmit={addLesson} className="flex min-w-0 flex-wrap gap-2 sm:flex-nowrap">
                  <select
                    value={selectedTopicId || detail.topics[0]?.id || ''}
                    onChange={(e) => setSelectedTopicId(e.target.value)}
                    className="w-28 shrink-0 rounded-xl border border-slate-300 px-2 py-2 text-xs"
                  >
                    {detail.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="New lesson title..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
                  >
                    <PlusCircle className="h-3.5 w-3.5" /> Lesson
                  </button>
                </form>
              </div>

              {/* Curriculum Tree */}
              <div className="space-y-3">
                {detail.topics.map((t, idx) => (
                  <div key={t.id} className="rounded-xl border border-slate-200 p-3">
                    <p className="text-sm font-bold text-slate-900">
                      {idx + 1}. {t.title}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {t.lessons.map((l) => (
                        <li
                          key={l.id}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
                        >
                          <span>{l.title}</span>
                          <span className="text-slate-500">
                            {l.lessonType} • {l.durationMinutes}m
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {/* Version History */}
              <div className="border-t border-slate-100 pt-3">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
                  <Layers className="h-3.5 w-3.5" /> Version History
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {detail.versions.map((v) => (
                    <span
                      key={v.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700"
                    >
                      v{v.versionNumber} ({v.status})
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select or create a course to open the studio.</p>
          )}
        </div>
      </div>
    </div>
  );
}
