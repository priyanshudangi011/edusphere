// Executes controlled incident simulations against an isolated local EduSphere API + PostgreSQL stack
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000/api/v1';

async function login(email) {
  const r = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'EduSphere!2026' }),
  });
  const body = await r.json();
  return body.data.accessToken;
}

async function main() {
  const adminToken = await login('admin@edusphere.dev');
  const learnerToken = await login('learner@edusphere.dev');

  // 1. AI Kill Switch incident drill
  await fetch(`${API_URL}/admin/incidents/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'ai_kill_switch' }),
  });
  const aiKilled = await fetch(`${API_URL}/ai/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${learnerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Explain HTML landmarks' }),
  });
  const catalogDuringOutage = await fetch(`${API_URL}/courses`);
  console.log(`[INCIDENT-1 AI Kill Switch] AI HTTP=${aiKilled.status}, Core Catalog HTTP=${catalogDuringOutage.status}`);

  // 2. Prompt Regression & Rollback drill
  await fetch(`${API_URL}/admin/incidents/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'prompt_rollback' }),
  });
  const overviewAfterRollback = await fetch(`${API_URL}/admin/overview`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  }).then((r) => r.json());
  const activePrompt = overviewAfterRollback.data.prompts.find((p) => p.isActive);
  console.log(`[INCIDENT-2 Prompt Rollback] Active prompt rolled back to: ${activePrompt?.version}`);

  // 3. Restore Nominal State
  await fetch(`${API_URL}/admin/incidents/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'restore_nominal' }),
  });
  const aiRestored = await fetch(`${API_URL}/ai/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${learnerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Explain HTML landmarks' }),
  });
  console.log(`[RECOVERY] AI Restored HTTP=${aiRestored.status}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
