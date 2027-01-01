import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 900 } });

test('a habit can be added and ticked, and the bottle counts what was drunk', async ({ page }) => {
  await page.goto('http://localhost:5173/register');
  await page.fill('#first-name', 'Ravi');
  await page.fill('#last-name', 'Tester');
  await page.fill('#email', `habits_${Date.now()}@kaizen.com`);
  await page.fill('#password', 'Password123!');
  await page.click('button[type="submit"]');
  await page.locator('button:has-text("Skip for now")').first().click();
  await expect(page).toHaveURL(/dashboard/);

  await page.goto('http://localhost:5173/dashboard/habits');
  await page.getByLabel('Habit', { exact: true }).fill('Head bath');
  await page.getByLabel('Remind at (optional)').fill('00:00');
  await page.getByRole('button', { name: 'Add habit' }).click();
  await expect(page.getByText('0 of 3 this week, reminder 00:00')).toBeVisible();
  await page.screenshot({ path: 'test-results/look/habits.png', fullPage: true });

  await page.goto('http://localhost:5173/dashboard');
  await expect(page.getByText('Today: Head bath.')).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: 'test-results/look/home.png', fullPage: true });
  const tick = page.getByRole('button', { name: 'Head bath done' });
  await tick.click();
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('1 of 3 this week, reminder 00:00')).toBeVisible();

  await page.goto('http://localhost:5173/dashboard/water');
  await page.getByRole('button', { name: '1 L' }).click();
  await expect(page.getByText('1000 ml left')).toBeVisible();
  await page.getByLabel('Water left in the bottle, ml').fill('600');
  await page.getByRole('button', { name: 'I drank 400 ml' }).click();
  await expect(page.getByRole('button', { name: 'I drank 400 ml' })).toBeHidden();
  await page.reload();
  await expect(page.getByText('600 ml left')).toBeVisible();
  await page.screenshot({ path: 'test-results/look/water.png', fullPage: true });
  await page.getByRole('button', { name: 'Refill' }).click();
  await expect(page.getByText('1000 ml left')).toBeVisible();

  await page.goto('http://localhost:5173/dashboard/workouts');
  await expect(page.getByRole('heading', { name: "Today's workout" })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/look/workout-empty.png', fullPage: true });
    await page.getByLabel('Only what I can do with my equipment').check();
  await page.locator('button:has-text("Bodyweight Air Squat"), div:has-text("Bodyweight Air Squat") > button').first().click();
  await expect(page.getByRole('button', { name: 'Set 1 of Bodyweight Air Squat done' })).toBeVisible();
  await page.screenshot({ path: 'test-results/look/workout.png', fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['workouts', 'water', 'habits', 'workouts/planner']) {
    await page.goto(`http://localhost:5173/dashboard/${name}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `test-results/look/phone-${name.replace('/', '-')}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});
