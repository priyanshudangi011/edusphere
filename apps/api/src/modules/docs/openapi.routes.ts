import { Router, type Request, type Response } from 'express';

export const docsRouter = Router();

export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'EduSphere LMS & AI Engineering API',
    version: '1.0.0',
    description:
      'Versioned REST API for EduSphere LMS covering authentication, course authoring, server-authoritative learning engine, rubric assessment, sandbox payments, AI RAG assistant, stateful human-approved agent workflows, and platform governance.',
  },
  servers: [{ url: '/api/v1', description: 'API v1 Base' }],
  components: {
    securitySchemes: {
      BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/health': { get: { summary: 'Liveness & readiness check', responses: { '200': { description: 'Healthy' } } } },
    '/auth/register': { post: { summary: 'Register learner account', responses: { '201': { description: 'Registered' } } } },
    '/auth/login': { post: { summary: 'Authenticate & issue rotated tokens', responses: { '200': { description: 'Authenticated' } } } },
    '/auth/refresh': { post: { summary: 'Rotate refresh token with reuse detection', responses: { '200': { description: 'Rotated' } } } },
    '/auth/logout': { post: { summary: 'Revoke refresh session & clear cookies', responses: { '200': { description: 'Logged out' } } } },
    '/auth/me': { get: { summary: 'Current user & organization role', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Profile' } } } },
    '/courses': {
      get: { summary: 'Search & filter published courses', responses: { '200': { description: 'Course list' } } },
      post: { summary: 'Create draft course (Author/Admin)', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/courses/{idOrSlug}': { get: { summary: 'Course detail with curriculum & prerequisites', responses: { '200': { description: 'Course detail' } } } },
    '/courses/{courseId}/transition': { post: { summary: 'Transition course lifecycle & snapshot version', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Transitioned' } } } },
    '/learning/dashboard': { get: { summary: 'Learner dashboard summary', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Dashboard' } } } },
    '/learning/courses/{courseId}/enroll': { post: { summary: 'Enroll in free or sandbox-paid course', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Enrolled' } } } },
    '/learning/lessons/{lessonId}': { get: { summary: 'Access lesson (enforces sequential prerequisites)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Lesson' }, '403': { description: 'Prerequisite not met' } } } },
    '/learning/lessons/{lessonId}/complete': { post: { summary: 'Complete lesson & update server progress', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Completed' } } } },
    '/learning/assessments/{assessmentId}/attempts': { post: { summary: 'Start timed assessment attempt (row-locked)', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Started' }, '409': { description: 'Attempt limit exceeded' } } } },
    '/learning/attempts/{attemptId}/submit': { post: { summary: 'Submit answers within server deadline & grade MCQ', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Graded' } } } },
    '/learning/assignments/{assignmentId}/submit': { post: { summary: 'Idempotent assignment submission', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Submitted' } } } },
    '/learning/courses/{courseId}/certificate': { post: { summary: 'Transactional & idempotent certificate issuance', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Issued' }, '403': { description: 'Ineligible' } } } },
    '/learning/certificates/verify/{code}': { get: { summary: 'Public certificate verification', responses: { '200': { description: 'Verified' } } } },
    '/assessor/queue': { get: { summary: 'Assignment evaluation queue', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Queue' } } } },
    '/assessor/submissions/{submissionId}/grade': { post: { summary: 'Rubric-based grading & publication', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Graded' } } } },
    '/assessor/grades/{gradeId}/revise': { post: { summary: 'Audited grade revision', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Revised' } } } },
    '/instructor/overview': { get: { summary: 'Cohort analytics & explainable at-risk rules', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Overview' } } } },
    '/payments/sandbox/checkout': { post: { summary: 'Create sandbox payment intent', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Created' } } } },
    '/payments/webhooks/sandbox': { post: { summary: 'Signed HMAC payment webhook with deduplication', responses: { '200': { description: 'Processed' } } } },
    '/ai/chat': { post: { summary: 'Authorized RAG AI assistant (JSON or SSE)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Assistant reply' } } } },
    '/ai/agent/study-plan': { post: { summary: 'Create checkpointed study plan awaiting approval', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Awaiting approval' } } } },
    '/ai/agent/approvals/{approvalId}/decide': { post: { summary: 'Approve or reject agent tool execution', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Executed or rejected' } } } },
    '/admin/overview': { get: { summary: 'Admin governance, queues & AI observability', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Overview' } } } },
  },
};

docsRouter.get('/openapi.json', (_req: Request, res: Response) => {
  res.json(openApiSpec);
});

docsRouter.get('/docs', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!doctype html>
<html>
  <head>
    <title>EduSphere API v1 Documentation</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => {
        SwaggerUIBundle({ url: '/api/v1/openapi.json', dom_id: '#swagger-ui' });
      };
    </script>
  </body>
</html>`);
});
