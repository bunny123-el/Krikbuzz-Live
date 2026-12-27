import { test, expect } from '@playwright/test';

for (const viewport of [
  { name: '360px', width: 360, height: 800 },
  { name: '390px', width: 390, height: 844 },
  { name: '768px', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 }
]) {
  test(`responsive home and live match at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/');
    await expect(page.getByText('Cricket, in')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
    await page.goto('/match/demo');
    await expect(page.getByRole('heading', { name: /India vs Australia/i })).toBeVisible();
    const liveOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(liveOverflow).toBe(false);
  });
}

test('live scoreboard shows countdown and real WebSocket delivery indicators', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/match/demo');
  await expect(page.locator('.main-score')).toBeVisible();
  await expect(page.locator('.next-ball')).toContainText(/sec to next ball/i);
  await expect(page.locator('.over-list')).toBeVisible();
  await expect(page.locator('.metric-row')).toContainText('Current RR');
  await expect(page.locator('.metric-row')).toContainText('Required RR');
  await expect(page.locator('.metric-row')).toContainText('Target');
});
