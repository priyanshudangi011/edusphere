'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/Providers';
import { LearnerDashboard } from '@/components/roles/LearnerDashboard';
import { InstructorDashboard } from '@/components/roles/InstructorDashboard';
import { AuthorStudio } from '@/components/roles/AuthorStudio';
import { AssessorConsole } from '@/components/roles/AssessorConsole';
import { AdminConsole } from '@/components/roles/AdminConsole';

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading EduSphere workspace...
      </div>
    );
  }

  return (
    <AppShell>
      {user.role === 'LEARNER' && <LearnerDashboard fullName={user.fullName} />}
      {user.role === 'INSTRUCTOR' && <InstructorDashboard />}
      {user.role === 'COURSE_AUTHOR' && <AuthorStudio />}
      {user.role === 'ASSESSOR' && <AssessorConsole />}
      {user.role === 'ADMIN' && <AdminConsole />}
    </AppShell>
  );
}
