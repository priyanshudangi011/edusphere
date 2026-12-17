-- Relational CHECK constraints for EduSphere learning invariants
ALTER TABLE "Course"
  ADD CONSTRAINT "Course_priceCents_nonnegative" CHECK ("priceCents" >= 0),
  ADD CONSTRAINT "Course_estimatedMinutes_positive" CHECK ("estimatedMinutes" > 0);

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_progressPercent_range" CHECK ("progressPercent" >= 0 AND "progressPercent" <= 100);

ALTER TABLE "LessonPrerequisite"
  ADD CONSTRAINT "LessonPrerequisite_no_self_loop" CHECK ("lessonId" <> "prerequisiteLessonId");

ALTER TABLE "AssessmentVersion"
  ADD CONSTRAINT "AssessmentVersion_passingScorePct_range" CHECK ("passingScorePct" >= 0 AND "passingScorePct" <= 100),
  ADD CONSTRAINT "AssessmentVersion_maxAttempts_positive" CHECK ("maxAttempts" > 0);

ALTER TABLE "RubricCriterion"
  ADD CONSTRAINT "RubricCriterion_maxPoints_positive" CHECK ("maxPoints" > 0);

ALTER TABLE "Grade"
  ADD CONSTRAINT "Grade_percentage_range" CHECK ("percentage" >= 0 AND "percentage" <= 100);
