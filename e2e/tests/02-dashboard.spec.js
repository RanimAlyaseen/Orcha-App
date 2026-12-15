import { test, expect } from '@playwright/test';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.locator('.stat-tile').first()).toBeVisible();
  });

  test('topbar greets the user by name, skipping titles like "Dr."', async ({ page }) => {
    const title = page.locator('.topbar-title');
    await expect(title).toContainText(/good (morning|afternoon|evening)/i);
    await expect(title).not.toContainText(/Dr\.?$/);
  });

  test('shows four stat tiles', async ({ page }) => {
    await expect(page.locator('.stat-tile')).toHaveCount(4);
  });

  test('Active agents tile shows 4', async ({ page }) => {
    const tile = page.locator('.stat-tile').filter({ hasText: 'Active agents' });
    await expect(tile.locator('.stat-tile-value')).toHaveText('4');
  });

  test('Waiting for review tile links to the Review Queue', async ({ page }) => {
    await page.locator('.stat-tile').filter({ hasText: 'Waiting for review' }).click();
    await expect(page).toHaveURL(/\/review-queue/);
  });

  test('Open conversations tile links to the inbox', async ({ page }) => {
    await page.locator('.stat-tile').filter({ hasText: 'Open conversations' }).click();
    await expect(page).toHaveURL(/\/conversations/);
  });

  test('Events by Type chart renders bars', async ({ page }) => {
    await expect(page.locator('.card-title').filter({ hasText: 'Events by Type' })).toBeVisible();
    await expect(page.locator('.dashboard-charts .recharts-rectangle').first()).toBeVisible();
  });

  test('Tasks by Status chart is rendered', async ({ page }) => {
    await expect(page.locator('.card-title').filter({ hasText: 'Tasks by Status' })).toBeVisible();
  });

  test('Recent Activity feed has log entries', async ({ page }) => {
    await expect(page.locator('.card-title').filter({ hasText: 'Recent Activity' })).toBeVisible();
    await expect(page.locator('.log-list > *').first()).toBeVisible();
  });

  test('View all link on Recent Activity navigates to /activity-logs', async ({ page }) => {
    await page.getByRole('button', { name: 'View all →' }).click();
    await expect(page).toHaveURL(/\/activity-logs/);
  });
});
