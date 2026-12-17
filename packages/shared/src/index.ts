import { z } from 'zod';

export const RoleEnum = z.enum([
  'LEARNER',
  'INSTRUCTOR',
  'COURSE_AUTHOR',
  'ASSESSOR',
  'ADMIN',
]);
export type Role = z.infer<typeof RoleEnum>;

export const CourseStatusEnum = z.enum([
  'DRAFT',
  'REVIEW',
  'PUBLISHED',
  'ARCHIVED',
]);
export type CourseStatus = z.infer<typeof CourseStatusEnum>;

export const DifficultyEnum = z.enum([
  'BEGINNER',
  'INTERMEDIATE',
  'ADVANCED',
]);
export type Difficulty = z.infer<typeof DifficultyEnum>;

export const LessonTypeEnum = z.enum([
  'VIDEO',
  'READING',
  'RESOURCE',
  'QUIZ',
  'ASSIGNMENT',
]);
export type LessonType = z.infer<typeof LessonTypeEnum>;

export const EnrollmentStatusEnum = z.enum([
  'PENDING_PAYMENT',
  'ACTIVE',
  'COMPLETED',
  'REVOKED',
]);
export type EnrollmentStatus = z.infer<typeof EnrollmentStatusEnum>;

export const QuestionTypeEnum = z.enum([
  'MCQ_SINGLE',
  'MCQ_MULTI',
  'SHORT_TEXT',
]);
export type QuestionType = z.infer<typeof QuestionTypeEnum>;

export const RegisterSchema = z.object({
  email: z.string().email().max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[a-z]/, 'Password must include a lowercase letter')
    .regex(/[0-9]/, 'Password must include a digit'),
  fullName: z.string().min(2).max(120),
  tenantSlug: z.string().min(2).max(64).default('orion-academy'),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  tenantSlug: z.string().optional(),
});

export const CreateCourseSchema = z.object({
  title: z.string().min(3).max(180),
  slug: z
    .string()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9-]+$/),
  subtitle: z.string().min(5).max(280),
  description: z.string().min(20).max(5000),
  category: z.string().min(2).max(80),
  difficulty: DifficultyEnum.default('BEGINNER'),
  estimatedMinutes: z.number().int().min(10).max(20000).default(120),
  priceCents: z.number().int().min(0).max(1000000).default(0),
  currency: z.string().length(3).default('USD'),
  thumbnailUrl: z.string().max(500).optional(),
  prerequisitesText: z.string().max(1000).optional(),
});

export const UpdateCourseSchema = CreateCourseSchema.partial();

export const CreateTopicSchema = z.object({
  title: z.string().min(2).max(180),
  description: z.string().max(1000).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const CreateLessonSchema = z.object({
  title: z.string().min(2).max(180),
  lessonType: LessonTypeEnum.default('READING'),
  summary: z.string().max(500).optional(),
  contentMarkdown: z.string().max(50000).default(''),
  videoUrl: z.string().max(500).optional(),
  durationMinutes: z.number().int().min(1).max(600).default(10),
  isFreePreview: z.boolean().default(false),
  sortOrder: z.number().int().min(0).optional(),
  prerequisiteLessonIds: z.array(z.string().uuid()).optional(),
});

export const ReorderCurriculumSchema = z.object({
  topicIds: z.array(z.string().uuid()).optional(),
  lessonsByTopic: z
    .array(
      z.object({
        topicId: z.string().uuid(),
        lessonIds: z.array(z.string().uuid()),
      })
    )
    .optional(),
});

export const SubmitAttemptAnswersSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      selectedOptionIds: z.array(z.string().uuid()).default([]),
      textAnswer: z.string().max(4000).optional(),
    })
  ),
  idempotencyKey: z.string().min(4).max(128).optional(),
});

export const CreateSubmissionSchema = z.object({
  textContent: z.string().min(10).max(20000),
  attachmentKey: z.string().max(500).optional(),
  idempotencyKey: z.string().min(4).max(128),
});

export const GradeRubricSchema = z.object({
  criteriaScores: z.array(
    z.object({
      criterionId: z.string().uuid(),
      pointsAwarded: z.number().min(0).max(1000),
      comment: z.string().max(1000).optional(),
    })
  ),
  overallFeedback: z.string().min(5).max(4000),
  publishImmediately: z.boolean().default(true),
});

export const ReviseGradeSchema = z.object({
  newNumericScore: z.number().min(0).max(1000),
  reason: z.string().min(5).max(1000),
  overallFeedback: z.string().max(4000).optional(),
});

export const AiChatRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  courseId: z.string().uuid().optional(),
  lessonId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
  mode: z.enum(['assistant', 'summarize', 'study_plan', 'practice']).default('assistant'),
  stream: z.boolean().default(false),
});

export const AgentPlanRequestSchema = z.object({
  goal: z.string().min(5).max(2000),
  courseId: z.string().uuid().optional(),
});

export const ApprovalDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().max(500).optional(),
});

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: {
    requestId?: string;
    page?: number;
    pageSize?: number;
    total?: number;
  };
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}
