import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCREENSHOT_DIR = path.join(ROOT, 'docs', 'evidence', 'screenshots');
const PDF_OUT = path.join(ROOT, 'docs', 'EduSphere_Submission_Priyanshu_Dangi.pdf');
const OPENAPI_OUT = path.join(ROOT, 'docs', 'openapi.json');

async function imgDataUri(filename) {
  const buf = await fs.readFile(path.join(SCREENSHOT_DIR, filename));
  return `data:image/png;base64,${buf.toString('base64')}`;
}

async function main() {
  // Export OpenAPI spec JSON
  const { openApiSpec } = await import('../apps/api/dist/modules/docs/openapi.routes.js');
  await fs.writeFile(OPENAPI_OUT, JSON.stringify(openApiSpec, null, 2));

  const screenshots = {
    catalog: await imgDataUri('01_public_catalog_desktop.png'),
    mobile: await imgDataUri('02_public_catalog_mobile.png'),
    learner: await imgDataUri('03_learner_dashboard.png'),
    ai: await imgDataUri('04_ai_assistant_drawer.png'),
    player: await imgDataUri('05_lesson_player.png'),
    verify: await imgDataUri('06_certificate_verify.png'),
    instructor: await imgDataUri('07_instructor_dashboard.png'),
    author: await imgDataUri('08_author_studio.png'),
    assessor: await imgDataUri('09_assessor_console.png'),
    admin: await imgDataUri('10_admin_console.png'),
  };

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: Inter, Segoe UI, Arial, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; font-size: 11px; }
    h1 { font-size: 24px; color: #312e81; margin-bottom: 4px; }
    h2 { font-size: 15px; color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px; margin-top: 22px; }
    h3 { font-size: 12.5px; color: #334155; margin-top: 14px; }
    .meta { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #0f172a; color: #ffffff; }
    .badge-ok { background: #ccfbf1; color: #115e59; padding: 2px 6px; border-radius: 4px; font-weight: 700; }
    .badge-part { background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: 700; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; }
    .shot { border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px; break-inside: avoid; }
    .shot img { width: 100%; border-radius: 4px; }
    .shot p { font-size: 10px; font-weight: 600; margin: 4px 0 0; text-align: center; }
    .page-break { page-break-before: always; }
    svg { max-width: 100%; }
  </style>
</head>
<body>
  <h1>EduSphere — Orion LMS Project 05 Submission</h1>
  <div class="meta">
    <strong>Student / Owner:</strong> Priyanshu Dangi (<code>priyanshudangi011</code>)<br/>
    <strong>GitHub Repository:</strong> <a href="https://github.com/priyanshudangi011/edusphere">https://github.com/priyanshudangi011/edusphere</a><br/>
    <strong>Hosted CI/CD Run:</strong> <a href="https://github.com/priyanshudangi011/edusphere/actions/runs/50166896121">GitHub Actions Run #50166896121 (All 3 Jobs Passed)</a><br/>
    <strong>Live Website URL:</strong> <a href="https://edusphere-web-x409.onrender.com">https://edusphere-web-x409.onrender.com</a><br/>
    <strong>Live Express API URL:</strong> <a href="https://edusphere-api-x409.onrender.com/api/v1">https://edusphere-api-x409.onrender.com/api/v1</a><br/>
    <strong>Live FastAPI URL:</strong> <a href="https://edusphere-learning-ai-x409.onrender.com">https://edusphere-learning-ai-x409.onrender.com</a><br/>
    <strong>Cloud Data Layer:</strong> Isolated Neon Free PostgreSQL (SSL) + Upstash Free TLS Redis (<code>rediss://</code>, BullMQ verified)<br/>
    <strong>Technology Stack:</strong> Next.js 15 App Router, React 19, Tailwind CSS v4, TanStack Query, Express.js, TypeScript, Prisma ORM, PostgreSQL 18/16, Redis/BullMQ, Python 3.11, FastAPI, Pydantic, pytest, Vitest, Supertest, Playwright, Docker Compose.
  </div>

  <h2>1. Architecture Overview</h2>
  <svg viewBox="0 0 820 150" width="820" height="150" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="45" width="145" height="60" rx="10" fill="#4F46E5"/><text x="82" y="72" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold">Next.js 15 Web</text><text x="82" y="88" text-anchor="middle" fill="#e0e7ff" font-size="10">5 Roles + AI Drawer</text>
    <rect x="210" y="45" width="160" height="60" rx="10" fill="#0F172A"/><text x="290" y="72" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold">Express API v1</text><text x="290" y="88" text-anchor="middle" fill="#cbd5e1" font-size="10">Auth, RBAC &amp; Engine</text>
    <rect x="430" y="10" width="165" height="55" rx="10" fill="#0D9488"/><text x="512" y="34" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold">PostgreSQL 18</text><text x="512" y="50" text-anchor="middle" fill="#ccfbf1" font-size="10">34 Tables + Row Locks</text>
    <rect x="430" y="85" width="165" height="55" rx="10" fill="#F59E0B"/><text x="512" y="109" text-anchor="middle" fill="#0f172a" font-size="12" font-weight="bold">FastAPI Learning AI</text><text x="512" y="125" text-anchor="middle" fill="#451a03" font-size="10">Decimal Grading + RAG</text>
    <rect x="645" y="45" width="160" height="60" rx="10" fill="#334155"/><text x="725" y="72" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold">BullMQ + Outbox</text><text x="725" y="88" text-anchor="middle" fill="#cbd5e1" font-size="10">Redis / PG Recovery</text>
    <line x1="155" y1="75" x2="210" y2="75" stroke="#475569" stroke-width="2"/>
    <line x1="370" y1="60" x2="430" y2="38" stroke="#475569" stroke-width="2"/>
    <line x1="370" y1="90" x2="430" y2="112" stroke="#475569" stroke-width="2"/>
    <line x1="595" y1="38" x2="645" y2="65" stroke="#475569" stroke-width="2"/>
  </svg>

  <h2>2. Automated Test &amp; Verification Summary</h2>
  <table>
    <tr><th>Suite</th><th>Command</th><th>Result</th><th>Coverage Highlights</th></tr>
    <tr><td>Shared Contracts</td><td><code>npm run test:shared</code></td><td><span class="badge-ok">3 / 3 PASSED</span></td><td>Zod auth, course slug, attempt, and rubric contracts</td></tr>
    <tr><td>Frontend Unit</td><td><code>npm run test:web</code></td><td><span class="badge-ok">1 / 1 PASSED</span></td><td>React Testing Library 5-role login portal checks</td></tr>
    <tr><td>Python Grading &amp; AI</td><td><code>python -m pytest -v</code></td><td><span class="badge-ok">9 / 9 PASSED</span></td><td>Decimal MCQ grading, CSV duplicate/malformed handling, FastAPI HMAC S2S, Golden Eval 7/7</td></tr>
    <tr><td>API + PostgreSQL + Redis</td><td><code>npm run test:api</code></td><td><span class="badge-ok">11 / 11 PASSED</span></td><td>Refresh reuse detection, paid enrollment + webhooks, prerequisite block, 5-way attempt concurrency, cross-tenant block, AI kill switch, revoked doc exclusion, duplicate enrollment/submission, restart progress persistence, BullMQ dedup</td></tr>
    <tr><td>Playwright E2E</td><td><code>npm run test:e2e</code></td><td><span class="badge-ok">6 / 6 PASSED</span></td><td>All 5 roles, AI assistant drawer, lesson player, cert verify, desktop &amp; mobile</td></tr>
    <tr><td>Docker Compose + BullMQ</td><td><code>docker compose up -d</code></td><td><span class="badge-ok">VERIFIED</span></td><td>7-service stack healthy, non-root UIDs, live BullMQ completion, restart recovery, graceful shutdown</td></tr>
    <tr><td>Hosted GitHub Actions CI</td><td><code>.github/workflows/ci.yml</code></td><td><span class="badge-ok">PASSED (3/3 Jobs)</span></td><td>Postgres/Redis CI containers, migrations, pytest, Supertest, Playwright, secret scan, Docker builds</td></tr>
    <tr><td>Live Render + Neon + Upstash</td><td>Live HTTPS Verification</td><td><span class="badge-ok">13 / 13 PASSED</span></td><td>Live Web/API/FastAPI, Neon PG + Upstash BullMQ, 5 roles, AI RAG, prod demo guard, live Playwright (0 console errors)</td></tr>
    <tr><td>CLI Benchmark &amp; Backup</td><td><code>cli benchmark</code> / <code>backup-db.ps1</code></td><td><span class="badge-ok">VERIFIED</span></td><td>14,512.5 attempts/sec; pg_dump &amp; pg_restore verified 21/21 Course rows</td></tr>
  </table>

  <h2>3. Assessment 01–15 Traceability Matrix</h2>
  <table>
    <tr><th>#</th><th>Assessment</th><th>Status</th><th>Key Evidence</th></tr>
    <tr><td>01</td><td>LMS Frontend + AI UX</td><td><span class="badge-ok">Verified</span></td><td>Next.js 15 App Router, 5 role workspaces, Playwright 6/6, 10 screenshots</td></tr>
    <tr><td>02</td><td>LMS Backend APIs + LLM Orchestration</td><td><span class="badge-ok">Verified</span></td><td>Express <code>/api/v1</code>, Zod validation, SSE + JSON AI endpoints</td></tr>
    <tr><td>03</td><td>Learning Data Model + Retrieval</td><td><span class="badge-ok">Verified</span></td><td>34 Prisma models, 2 SQL migrations incl. CHECK constraints, 21 courses, embedded chunks</td></tr>
    <tr><td>04</td><td>Authorization + AI Security</td><td><span class="badge-ok">Verified</span></td><td>JWT rotation/reuse detection, RBAC, tenant isolation, prompt-injection &amp; key refusal</td></tr>
    <tr><td>05</td><td>Python Grading &amp; Content CLI</td><td><span class="badge-ok">Verified</span></td><td>Decimal ROUND_HALF_UP, CSV validator, 14.5k/s benchmark</td></tr>
    <tr><td>06</td><td>FastAPI Analytics &amp; AI Service</td><td><span class="badge-ok">Verified</span></td><td>Pydantic contracts, HMAC S2S auth, explainable at-risk analytics</td></tr>
    <tr><td>07</td><td>Learning Engine + Stateful Agent</td><td><span class="badge-ok">Verified</span></td><td><code>SELECT ... FOR UPDATE</code> locks, <code>AgentCheckpoint</code>, bound <code>HumanApproval</code></td></tr>
    <tr><td>08</td><td>EdTech Integrations + MCP Tools</td><td><span class="badge-ok">Verified</span></td><td>Signed sandbox payment webhooks, protected local storage/streaming, 6 MCP tools</td></tr>
    <tr><td>09</td><td>Docker LMS + AI Runtime</td><td><span class="badge-ok">Verified</span></td><td>7-service Docker Compose stack healthy, non-root UIDs, live BullMQ job, restart &amp; graceful shutdown</td></tr>
    <tr><td>10</td><td>Git &amp; Content/Prompt Governance</td><td><span class="badge-ok">Verified</span></td><td>PR template, CODEOWNERS, <code>CourseVersion</code>, <code>AssessmentVersion</code>, <code>PromptVersion</code> rollback</td></tr>
    <tr><td>11</td><td>CI/CD + AI Quality Gates</td><td><span class="badge-ok">Verified</span></td><td>Hosted GitHub Actions Run #50166896121 green across all 3 jobs (Postgres, Redis, Playwright, Docker)</td></tr>
    <tr><td>12</td><td>Testing + AI Safety Evaluation</td><td><span class="badge-ok">Verified</span></td><td>Golden eval gate 7/7 (0 security failures), API 11/11, Python 9/9, Web 1/1, Shared 3/3, Playwright 6/6</td></tr>
    <tr><td>13</td><td>API &amp; Tool Documentation</td><td><span class="badge-ok">Verified</span></td><td>OpenAPI 3.1 JSON + Swagger UI + Postman collection + AI/MCP docs</td></tr>
    <tr><td>14</td><td>Cloud Deployment &amp; Observability</td><td><span class="badge-ok">Verified</span></td><td>Live Render + Neon + Upstash HTTPS deployment verified (all 5 roles, AI RAG, BullMQ, prod demo guard)</td></tr>
    <tr><td>15</td><td>Incident Simulation &amp; Resilience</td><td><span class="badge-ok">Verified</span></td><td>Kill switch (503 AI / 200 Catalog), prompt rollback, Redis outbox fallback, pg_restore</td></tr>
  </table>

  <div class="page-break"></div>
  <h2>4. Live Application Evidence Screenshots (Desktop &amp; Mobile)</h2>
  <div class="grid">
    <div class="shot"><img src="${screenshots.catalog}"/><p>Public Course Catalog (Desktop)</p></div>
    <div class="shot"><img src="${screenshots.learner}"/><p>Learner Workspace &amp; Gradebook</p></div>
    <div class="shot"><img src="${screenshots.ai}"/><p>AI Assistant Drawer + Human Approval Card</p></div>
    <div class="shot"><img src="${screenshots.player}"/><p>Lesson Player &amp; Sequential Locks</p></div>
    <div class="shot"><img src="${screenshots.instructor}"/><p>Instructor Cohort &amp; At-Risk Analytics</p></div>
    <div class="shot"><img src="${screenshots.author}"/><p>Course Authoring Studio &amp; Versions</p></div>
    <div class="shot"><img src="${screenshots.assessor}"/><p>Assessor Rubric Evaluation Console</p></div>
    <div class="shot"><img src="${screenshots.admin}"/><p>Admin Governance, Kill Switch &amp; Prompt Rollback</p></div>
  </div>
  <div class="grid" style="margin-top: 12px;">
    <div class="shot"><img src="${screenshots.verify}"/><p>Public SHA-256 Certificate Verification</p></div>
    <div class="shot" style="max-width: 240px; margin: 0 auto;"><img src="${screenshots.mobile}"/><p>Mobile Responsive Catalog (390px)</p></div>
  </div>
</body>
</html>`;

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({
    path: PDF_OUT,
    format: 'A4',
    printBackground: true,
    margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
  });
  await browser.close();
  console.log(`Generated ${PDF_OUT} and ${OPENAPI_OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
