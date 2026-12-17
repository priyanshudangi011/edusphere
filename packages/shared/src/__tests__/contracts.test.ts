import { describe, expect, it } from 'vitest';
import {
  CreateCourseSchema,
  RegisterSchema,
  SubmitAttemptAnswersSchema,
  GradeRubricSchema,
} from '../index.js';

describe('Shared Zod Contracts', () => {
  it('validates strong registration passwords', () => {
    const ok = RegisterSchema.safeParse({
      email: 'student@edusphere.dev',
      password: 'Password123',
      fullName: 'Test Learner',
    });
    expect(ok.success).toBe(true);

    const weak = RegisterSchema.safeParse({
      email: 'student@edusphere.dev',
      password: 'weak',
      fullName: 'Test Learner',
    });
    expect(weak.success).toBe(false);
  });

  it('validates course creation slug format', () => {
    const valid = CreateCourseSchema.safeParse({
      title: 'Distributed Systems',
      slug: 'distributed-systems-101',
      subtitle: 'Consensus and replication fundamentals',
      description: 'Comprehensive course covering Raft, Paxos, and transactional outboxes.',
      category: 'Databases',
    });
    expect(valid.success).toBe(true);

    const badSlug = CreateCourseSchema.safeParse({
      title: 'Distributed Systems',
      slug: 'Bad Slug!',
      subtitle: 'Consensus and replication fundamentals',
      description: 'Comprehensive course covering Raft, Paxos, and transactional outboxes.',
      category: 'Databases',
    });
    expect(badSlug.success).toBe(false);
  });

  it('validates rubric grading and attempt answer schemas', () => {
    const ans = SubmitAttemptAnswersSchema.safeParse({
      answers: [
        {
          questionId: '11111111-1111-4111-8111-111111111111',
          selectedOptionIds: ['22222222-2222-4222-8222-222222222222'],
        },
      ],
      idempotencyKey: 'attempt-key-1',
    });
    expect(ans.success).toBe(true);

    const rubric = GradeRubricSchema.safeParse({
      criteriaScores: [
        {
          criterionId: '33333333-3333-4333-8333-333333333333',
          pointsAwarded: 35,
          comment: 'Solid architecture notes.',
        },
      ],
      overallFeedback: 'Strong technical depth across all criteria.',
    });
    expect(rubric.success).toBe(true);
  });
});
