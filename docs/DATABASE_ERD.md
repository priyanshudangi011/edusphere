# EduSphere PostgreSQL Entity-Relationship Diagram

Generated from `packages/database/prisma/schema.prisma` (34 relational models + 2 SQL migrations including CHECK constraints).

```mermaid
erDiagram
  Organization ||--o{ Membership : has
  User ||--o{ Membership : holds
  User ||--o{ RefreshSession : owns
  Organization ||--o{ Course : scopes
  User ||--o{ Course : authors
  Course ||--o{ CourseVersion : snapshots
  Course ||--o{ CourseAssignment : assigns
  Course ||--o{ Topic : contains
  Topic ||--o{ Lesson : contains
  Lesson ||--o{ LessonPrerequisite : requires
  Lesson ||--o{ LearningResource : attaches
  User ||--o{ Enrollment : enrolls
  Course ||--o{ Enrollment : tracks
  PaymentTransaction ||--o| Enrollment : activates
  Enrollment ||--o{ LessonProgress : records
  Course ||--o{ Assessment : defines
  Assessment ||--o{ AssessmentVersion : versions
  AssessmentVersion ||--o{ Question : contains
  Question ||--o{ AnswerOption : offers
  AssessmentVersion ||--o{ AssessmentAttempt : attempts
  AssessmentAttempt ||--o{ SubmittedAnswer : stores
  Course ||--o{ Assignment : defines
  Assignment ||--o| Rubric : uses
  Rubric ||--o{ RubricCriterion : has
  Assignment ||--o{ AssignmentSubmission : receives
  AssignmentSubmission ||--o{ RubricScore : scored_by
  AssessmentAttempt ||--o| Grade : produces
  AssignmentSubmission ||--o| Grade : produces
  Grade ||--o{ GradeRevision : audited_by
  User ||--o{ Certificate : earns
  Course ||--o{ Certificate : certifies
  Organization ||--o{ AiDocument : indexes
  AiDocument ||--o{ AiChunk : splits_into
  User ||--o{ AiConversation : opens
  AiConversation ||--o{ AiMessage : logs
  User ||--o{ AgentCheckpoint : checkpoints
  AgentCheckpoint ||--o{ HumanApproval : awaits
  HumanApproval ||--o| LearningReminder : executes
```

## Key Relational Constraints & Invariants

- `Membership`: `@@unique([userId, organizationId])`
- `Course`: `@@unique([organizationId, slug])`, `CHECK ("priceCents" >= 0)`, `CHECK ("estimatedMinutes" > 0)`
- `LessonPrerequisite`: `@@unique([lessonId, prerequisiteLessonId])`, `CHECK ("lessonId" <> "prerequisiteLessonId")`
- `Enrollment`: `@@unique([userId, courseId])`, `CHECK ("progressPercent" >= 0 AND "progressPercent" <= 100)`
- `LessonProgress`: `@@unique([enrollmentId, lessonId])`
- `AssessmentAttempt`: `@@unique([userId, assessmentVersionId, attemptNumber])`, `@@unique([userId, assessmentVersionId, idempotencyKey])`
- `AssignmentSubmission`: `@@unique([assignmentId, userId, idempotencyKey])`
- `Certificate`: `@@unique([userId, courseId])`, `certificateCode @unique`
- `WebhookEvent`: `@@unique([provider, externalEventId])`
- `HumanApproval`: `idempotencyKey @unique`, bound to `userId`, `actionHash`, and `expiresAt`
