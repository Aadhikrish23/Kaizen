import { test, expect } from '@playwright/test';

// A browser set to a 12-hour clock ("10:46 AM") used to make every water log fail silently: the API wants "HH:MM".
test.use({ locale: 'en-US', timezoneId: 'America/New_York' });

test('water can be logged with a 12-hour browser clock, and the user sees it worked', async ({ page }) => {
  test.setTimeout(90000);
  const email = `water12h_${Date.now()}@kaizen.com`;

  await page.goto('http://localhost:5173/register');
  await page.fill('input[placeholder="John"]', 'Asha');
  await page.fill('input[placeholder="Doe"]', 'Rao');
  await page.fill('input[placeholder="Enter your email"]', email);
  await page.fill('input[placeholder="Create a password"]', 'Password123!');
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/.*\/onboarding/, { timeout: 15000 });
  await page.locator('button:has-text("Skip for now")').first().click();
  await expect(page).toHaveURL(/.*\/dashboard/, { timeout: 15000 });

  // The time the app would send in this locale is what used to break the request
  const sent = await page.evaluate(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  expect(sent).toMatch(/AM|PM/i);

  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/water') && r.method() === 'POST') requests.push(r.postData() || '');
  });

  await page.locator('aside').getByRole('button', { name: 'Hydration' }).click();
  await page.locator('button:has-text("+500 ml")').click();

  await expect(page.getByRole('status')).toContainText('Added 500 ml', { timeout: 10000 });
  await expect(page.locator('text=500').first()).toBeVisible();
  expect(requests.length).toBe(1);
  expect(JSON.parse(requests[0]).time).toMatch(/^\d{2}:\d{2}$/);
});
