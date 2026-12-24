import { test, expect, Page } from '@playwright/test';

const register = async (page: Page, prefix: string) => {
  const email = `${prefix}_${Date.now()}@kaizen.com`;
  await page.goto('http://localhost:5173/register');
  await page.fill('input[placeholder="John"]', 'Ravi');
  await page.fill('input[placeholder="Doe"]', 'Tester');
  await page.fill('input[placeholder="Enter your email"]', email);
  await page.fill('input[placeholder="Create a password"]', 'Password123!');
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/.*\/onboarding/, { timeout: 15000 });
  return email;
};
const skip = async (page: Page) => {
  await page.locator('button:has-text("Skip for now")').first().click();
  await expect(page).toHaveURL(/.*\/dashboard/, { timeout: 15000 });
};

test.describe('Beginner safety and unsaved work', () => {
  test('onboarding explains impossible values and does not offer weight loss to an underweight person', async ({ page }) => {
    await register(page, 'safety');
    await page.fill('input[type="date"]', '2000-01-10');
    await page.getByRole('button', { name: 'male', exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();

    await page.fill('input[placeholder="e.g. 175"]', '17');
    await page.fill('input[placeholder="e.g. 75.5"]', '47');
    await expect(page.getByText('Height must be between 90 and 250 cm')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
    await page.fill('input[placeholder="e.g. 175"]', '172');
    await page.getByRole('button', { name: 'Next' }).click();

    await page.getByText('Lose Weight', { exact: true }).click();
    await expect(page.getByText(/already in the underweight range/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
    await page.getByText('Gain Weight', { exact: true }).click();
    await page.getByLabel('Target Weight (kg, optional)').fill('55');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('Moderately Active', { exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Complete Setup' }).click();
    await expect(page).toHaveURL(/.*\/dashboard/, { timeout: 15000 });
    await expect(page.getByText('Target Goal: 55 kg')).toBeVisible({ timeout: 10000 });
  });

  test('ticked sets survive leaving the page and a reload, and repetitions show up in the charts', async ({ page }) => {
    await register(page, 'draft');
    await skip(page);
    await page.goto('http://localhost:5173/dashboard/workouts');
    await page.getByLabel('Only what I can do with my equipment').check();
    await page.locator('button:has-text("Bodyweight Air Squat"), div:has-text("Bodyweight Air Squat") > button').first().click();
    const done = page.getByRole('button', { name: 'Set 1 of Bodyweight Air Squat done' });
    await expect(done).toHaveAttribute('aria-pressed', 'false');
    await done.click();
    await expect(page.getByText(/Not saved yet/)).toBeVisible();

    await page.goto('http://localhost:5173/dashboard');
    await page.goto('http://localhost:5173/dashboard/workouts');
    await expect(done).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Delete set 3 of Bodyweight Air Squat' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: 'Delete set 3 of Bodyweight Air Squat' })).toBeVisible();

    await page.getByRole('button', { name: 'Save Session' }).click();
    await expect(page.getByText('Workout session recorded successfully!')).toBeVisible();
    await expect(page.getByText(/Not saved yet/)).toHaveCount(0);
    await page.goto('http://localhost:5173/dashboard/analytics');
    await expect(page.getByText('Best set:')).toBeVisible({ timeout: 10000 });
  });

  test('a meal can be corrected, and a phone reaches charts and reports', async ({ page }) => {
    await register(page, 'phone');
    await skip(page);
    await page.setViewportSize({ width: 375, height: 760 });
    await page.goto('http://localhost:5173/dashboard/meals');
    await page.getByLabel('Meal name').fill('x'.repeat(150));
    await page.fill('input[placeholder="e.g. 450"]', '300');
    await page.locator('button[type="submit"]:has-text("Log Meal")').first().click();
    await expect(page.getByText(/ added\.$/)).toBeVisible({ timeout: 10000 }); // the notice moves the list down
    await expect(page.getByTitle('Edit meal')).toBeVisible({ timeout: 10000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByTitle('Edit meal').click();
    await page.getByLabel('Name', { exact: true }).fill('Rice and beans');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Rice and beans')).toBeVisible();

    for (const [name, url] of [['Analytics', /analytics/], ['Reports', /reports/]] as const) {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('button', { name }).last().click();
      await expect(page).toHaveURL(url);
    }
  });

  test('the password can be changed while signed in', async ({ page }) => {
    const email = await register(page, 'password');
    await skip(page);
    await page.goto('http://localhost:5173/settings/profile');
    await page.getByLabel('Current password').fill('Password123!');
    await page.getByLabel('New password', { exact: true }).fill('A-new-Passw0rd');
    await page.getByLabel('Repeat new password').fill('A-new-Passw0rd');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.locator('form p[role="status"]')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Password & devices')).toBeVisible({ timeout: 10000 });
    await page.goto('http://localhost:5173/dashboard');
    await page.locator('button[title="Logout"]').first().click();
    await expect(page).toHaveURL(/login/);
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', 'A-new-Passw0rd');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/.*\/dashboard/, { timeout: 15000 });
  });

  test('pain noted in a workout keeps the plan as it is, and a long break gets a kind word', async ({ page }) => {
    const call = page.waitForRequest(/\/api\/v1\//);
    await register(page, 'careful');
    const api = (await call).url().replace(/(\/api\/v1)\/.*/, '$1');
    await skip(page);
    await page.setViewportSize({ width: 375, height: 760 });
    const save = (daysAgo: number, notes?: string) => page.evaluate(async ({ api, daysAgo, notes }) => {
      const d = new Date(); d.setDate(d.getDate() - daysAgo);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('kaizen_access_token')}` };
      const get = async (path: string) => (await (await fetch(`${api}${path}`, { headers })).json()).data;
      const planned = (await get('/planner')).schedule.flatMap((x: any) => x.exercises);
      const exercises = planned.slice(0, 1).map((e: any) => ({ exerciseName: e.exerciseName, targetMuscle: e.targetMuscle, equipment: e.equipment, repUnit: e.repUnit,
        sets: Array.from({ length: e.targetSets }, (_, i) => ({ setNumber: i + 1, weightKg: 0, reps: e.targetReps, completed: true })) }));
      const res = await fetch(`${api}/workouts`, { method: 'POST', headers, body: JSON.stringify({ date, splitName: 'Test', exercises, notes }) });
      return { status: res.status, name: exercises[0].exerciseName };
    }, { api, daysAgo, notes });

    expect((await save(30)).status).toBe(201);
    await page.goto('http://localhost:5173/dashboard/workouts');
    await expect(page.getByText(/Welcome back! Your last workout was 4 weeks ago/)).toBeVisible({ timeout: 10000 });

    const { status, name } = await save(0, 'everything hurts, strong pain');
    expect(status).toBe(201);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'For next time' })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('li', { hasText: `${name}:` }).filter({ hasText: /pain/ }).first()).toBeVisible();
    await expect(page.getByText(/You did every set/)).toHaveCount(0);
  });
});

test.describe('Failed loads', () => {
  test.use({ serviceWorkers: 'block' }); // requests made by a service worker do not pass through page.route

  test('numbers that cannot be loaded are not shown as zeros', async ({ page }) => {
    await register(page, 'noload');
    await skip(page);
    await page.route(/\/api\/v1\/(meals|summary|analytics|weight|water|sleep)/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"Test"}' }));
    for (const tab of ['', '/meals', '/analytics']) {
      await page.goto(`http://localhost:5173/dashboard${tab}`);
      await expect(page.getByText(/could not be loaded/).first()).toBeVisible({ timeout: 30000 });
    }
  });
});
