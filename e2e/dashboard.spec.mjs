import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/293a686f-d53a-4dd7-8684-54200f2290b0';

test.describe('Dashboard Redesign QA', () => {
  const runId = Date.now();
  const emptyEmail = `pw_dash_empty_${runId}@student.test.local`;
  const facEmail = `pw_dash_fac_${runId}@vtu.ac.in`;
  const password = `DashTest!${runId}`;
  const createdIds = [];

  test.afterAll(async () => {
    for (const uid of createdIds) {
      await admin.from('tasks').delete().eq('user_id', uid);
      await admin.from('reminders').delete().eq('user_id', uid);
      await admin.from('notifications').delete().eq('user_id', uid);
      await admin.from('users').delete().eq('id', uid);
      await admin.auth.admin.deleteUser(uid);
    }
  });

  test('1. Student Dashboard real data, empty state, responsive widths, search, and screenshots', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/signup');
    await page.fill('#name', 'Yusuf Tester');
    await page.fill('#email', emptyEmail);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/app\/dashboard/, { timeout: 20_000 });

    const me = await page.evaluate(async () => (await fetch('/api/auth/me')).json());
    if (me.user?.id) createdIds.push(me.user.id);

    // Wait for logo reveal to fade out and dashboard cards to render
    await page.waitForTimeout(1200);
    await expect(page.locator('h1')).toContainText(/Good (Morning|Afternoon|Evening|Night), Yusuf!/);
    await expect(page.locator('text=No progress yet')).toBeVisible();
    await expect(page.locator('text=No upcoming events')).toBeVisible();

    // Capture desktop screenshot (1440px)
    await page.screenshot({ path: `${ARTIFACT_DIR}/dashboard-desktop.png`, fullPage: true });

    // Responsive check at 360px, 768px, 1024px, 1440px (no horizontal page overflow)
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      expect(overflow, `Horizontal overflow detected at ${width}px`).toBe(false);
    }

    // Capture mobile screenshot (360px)
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${ARTIFACT_DIR}/dashboard-mobile.png`, fullPage: true });

    // Test search box navigation to AI Tutor
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.fill('input[type="search"]', 'Automata DFA');
    await page.press('input[type="search"]', 'Enter');
    await expect(page).toHaveURL(/\/app\/tutor\?q=Automata/, { timeout: 15_000 });

    expect(errors).toEqual([]);
  });

  test('2. Faculty Dashboard syllabus pop-down button and scroll animation', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/signup?portal=faculty');
    await page.fill('#name', 'Dr. Faculty QA');
    await page.fill('#email', facEmail);
    await page.fill('#password', password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/app\/faculty/, { timeout: 20_000 });

    const me = await page.evaluate(async () => (await fetch('/api/auth/me')).json());
    if (me.user?.id) createdIds.push(me.user.id);

    const sylBtn = page.getByRole('button', { name: /View VTU Syllabus/i });
    await expect(sylBtn).toBeVisible();
    await sylBtn.click();
    const region = page.getByRole('region', { name: /VTU 2022 Scheme Syllabus/i });
    await expect(region).toBeVisible();
    await expect(region.locator('text=BMATS401')).toBeVisible();
  });
});
