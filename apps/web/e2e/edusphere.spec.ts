import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(__dirname, '../../../docs/evidence/screenshots');

test.describe('EduSphere 5-Role End-to-End Journeys', () => {
  test('Public homepage catalog + mobile responsive screenshots', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByText('Master modern engineering')).toBeVisible();
    await expect(page.getByText('Modern Web Architecture: Semantic HTML & Responsive CSS')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_public_catalog_desktop.png'), fullPage: false });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText('Course Catalog')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_public_catalog_mobile.png'), fullPage: false });
    expect(consoleErrors).toEqual([]);
  });

  test('Learner journey: login, dashboard, lesson player, AI assistant, certificate verification', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Learner/i }).click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByText('Welcome back, Aarav Mehta')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03_learner_dashboard.png') });

    // Open AI Assistant Drawer
    await page.getByRole('button', { name: /Ask AI/i }).click();
    await expect(page.getByText('EduSphere AI Assistant')).toBeVisible();
    await page.getByRole('button', { name: 'Summarize Lesson' }).click();
    await expect(page.getByText('Authorized Sources:').first()).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04_ai_assistant_drawer.png') });
    await page.getByRole('button', { name: 'Close AI assistant' }).click();

    // Navigate to Lesson Player
    await page.getByRole('link', { name: /Continue Lesson|Review & Certificate/i }).first().click();
    await page.waitForURL('**/learn/**');
    await expect(page.getByText('Curriculum Outline')).toBeVisible();
    await expect(page.getByRole('button', { name: /Mark Complete/i })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05_lesson_player.png') });

    // Public Certificate Verification
    await page.goto('/verify/EDU-ORION-2026-0001');
    await expect(page.getByText('Authentic & Active Certificate')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_certificate_verify.png') });
  });

  test('Instructor journey: cohort monitoring & at-risk rules', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Instructor/i }).click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByText('Instructor Cohort & Analytics')).toBeVisible();
    await expect(page.getByText('Learner Cohort Monitoring')).toBeVisible();
    await expect(page.getByText('Aarav Mehta').first()).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07_instructor_dashboard.png') });
  });

  test('Course Author journey: studio & lifecycle', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Course Author/i }).click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByText('Course Authoring Studio')).toBeVisible();
    await expect(page.getByText(/Managed Courses \([1-9]\d*\)/)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Version History', { exact: true })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08_author_studio.png') });
  });

  test('Assessor journey: rubric queue & grading', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Assessor/i }).click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByText('Assessor Evaluation Queue')).toBeVisible();
    await expect(page.getByText('Rubric Scoring Matrix')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09_assessor_console.png') });
  });

  test('Administrator journey: governance, AI kill switch & prompt rollback', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Administrator/i }).click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByText('Platform Governance & AI Operations')).toBeVisible();
    await expect(page.getByText('ai_assistant_enabled')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10_admin_console.png') });
  });
});
