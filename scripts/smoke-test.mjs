// Smoke test verifying live API, FastAPI, and Web endpoints
const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000/api/v1';
const aiUrl = process.env.LEARNING_AI_URL ?? 'http://127.0.0.1:8000';
const webUrl = process.env.WEB_URL ?? 'http://127.0.0.1:3000';

async function check(name, url) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`${name} failed: HTTP ${resp.status} at ${url}`);
  }
  console.log(`[PASS] ${name}: ${url} -> ${resp.status}`);
}

async function main() {
  await check('API Health', `${apiUrl}/health`);
  await check('Catalog Endpoint', `${apiUrl}/courses`);
  await check('Certificate Verification', `${apiUrl}/learning/certificates/verify/EDU-ORION-2026-0001`);
  await check('OpenAPI Spec', `${apiUrl}/openapi.json`);
  await check('FastAPI Health', `${aiUrl}/health`);
  await check('Web Homepage', `${webUrl}/`);
  console.log('All smoke checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
