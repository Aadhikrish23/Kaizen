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
});
