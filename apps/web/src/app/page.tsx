'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  BookOpen,
  Clock,
  GraduationCap,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiFetch, getApiBaseUrl } from '@/lib/api';
import { useAuth } from '@/components/Providers';

interface CourseItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  estimatedMinutes: number;
  priceCents: number;
  thumbnailUrl?: string | null;
  author: { id: string; fullName: string };
  _count: { topics: number; enrollments: number };
}

const CATEGORIES = [
  'All',
  'Web Development',
  'JavaScript',
  'React',
  'Python',
  'Java',
  'Databases',
  'Cloud Computing',
  'AI Engineering',
];

export default function HomePage() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [difficulty, setDifficulty] = useState('ALL');

  const coursesQuery = useQuery({
    queryKey: ['catalog', search, category, difficulty],
    queryFn: () => {
      const params = new URLSearchParams({ pageSize: '30' });
      if (search.trim()) params.set('search', search.trim());
      if (category !== 'All') params.set('category', category);
      if (difficulty !== 'ALL') params.set('difficulty', difficulty);
      return apiFetch<CourseItem[]>(`/courses?${params.toString()}`);
    },
  });

  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1$/, '');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">EduSphere</span>
              <span className="ml-2 hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 sm:inline">
                Orion LMS
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-3">
            <Link
              href="/verify/EDU-ORION-2026-0001"
              className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 sm:inline-flex"
            >
              <ShieldCheck className="h-4 w-4 text-teal-600" /> Verify Certificate
            </Link>
            {user ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                Open Workspace <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  Get Started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-16">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3.5 py-1 text-xs font-semibold text-indigo-200">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Server-Authoritative Learning &amp; Grounded AI Tutoring
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
              Master modern engineering with{' '}
              <span className="bg-gradient-to-r from-indigo-300 to-teal-300 bg-clip-text text-transparent">
                verifiable rigor
              </span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              EduSphere pairs structured technical curricula, sequential mastery gates, deterministic
              assessments, rubric-evaluated projects, and an approval-gated AI study companion.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:bg-indigo-400"
              >
                Explore 20+ Courses <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-5 py-3 text-sm font-semibold text-slate-100 hover:bg-slate-800"
              >
                Try 5 Role Demos
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 lg:col-span-5">
            {[
              { icon: BookOpen, label: 'Curated Courses', value: '20+', sub: '8 Engineering Tracks' },
              { icon: Users, label: 'Role Workspaces', value: '5 Roles', sub: 'Learner to Admin' },
              { icon: Award, label: 'Certificates', value: 'SHA-256', sub: 'Publicly Verifiable' },
              { icon: Sparkles, label: 'AI Assistant', value: 'RAG + MCP', sub: 'Human-Approved Tools' },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur"
                >
                  <Icon className="h-5 w-5 text-teal-300" />
                  <p className="mt-3 text-2xl font-bold text-white">{stat.value}</p>
                  <p className="text-xs font-semibold text-slate-200">{stat.label}</p>
                  <p className="text-[11px] text-slate-400">{stat.sub}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Searchable Catalog */}
      <section id="catalog" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Course Catalog</h2>
            <p className="text-sm text-slate-600">
              Explore self-paced tracks across Web, JavaScript, React, Python, Java, Databases, Cloud, and AI.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search courses"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search courses..."
                className="w-64 rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="ALL">All Levels</option>
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </select>
          </div>
        </div>

        {/* Category Pills */}
        <div className="mt-5 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Course Grid */}
        {coursesQuery.isLoading ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : coursesQuery.isError ? (
          <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            Unable to load catalog. Ensure the EduSphere API server is running.
          </div>
        ) : (coursesQuery.data ?? []).length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
            No courses match your current search or filter criteria.
          </div>
        ) : (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {(coursesQuery.data ?? []).map((course) => {
              const coverSrc = `${apiOrigin}/api/v1/assets/course-cover/${course.slug}.svg`;
              return (
                <article
                  key={course.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                    <Image
                      src={coverSrc}
                      alt={course.title}
                      fill
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      className="object-cover transition duration-300 group-hover:scale-[1.02]"
                    />
                    <span className="absolute right-3 top-3 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                      {course.priceCents === 0 ? 'Free' : `$${(course.priceCents / 100).toFixed(0)} Sandbox`}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-700">
                        {course.category}
                      </span>
                      <span className="text-slate-500">{course.difficulty}</span>
                    </div>
                    <h3 className="mt-2.5 line-clamp-2 text-base font-bold text-slate-900">
                      {course.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 flex-1 text-sm text-slate-600">
                      {course.subtitle}
                    </p>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {Math.round(course.estimatedMinutes / 60)}h {course.estimatedMinutes % 60}m
                      </span>
                      <span>By {course.author.fullName}</span>
                    </div>

                    <Link
                      href={`/courses/${course.slug}`}
                      className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-600"
                    >
                      View Curriculum <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
