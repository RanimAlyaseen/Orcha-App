import { test, expect } from '@playwright/test';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.locator('.kpi').first()).toBeVisible();
  });

  test('topbar greets the user by name, skipping titles like "Dr."', async ({ page }) => {
    const title = page.locator('.topbar-title');
    await expect(title).toContainText(/good (morning|afternoon|evening)/i);
    await expect(title).not.toContainText(/Dr\.?$/);
  });

  test('shows four headline numbers', async ({ page }) => {
    await expect(page.locator('.kpi')).toHaveCount(4);
    for (const label of ['Conversations', 'Handled automatically', 'Median review time', 'Waiting for review']) {
      await expect(page.locator('.kpi-label', { hasText: label })).toBeVisible();
    }
  });

  test('Waiting for review tile links to the Review Queue', async ({ page }) => {
    await page.locator('.kpi').filter({ hasText: 'Waiting for review' }).click();
    await expect(page).toHaveURL(/\/review-queue/);
  });

  test('Conversations tile links to the inbox', async ({ page }) => {
    await page.locator('.kpi').filter({ hasText: 'Conversations' }).click();
    await expect(page).toHaveURL(/\/conversations/);
  });

  test('replies chart renders with a legend and can switch to a table', async ({ page }) => {
    const card = page.locator('.card').filter({ hasText: 'How agent replies were handled' });
    await expect(card.locator('.viz-legend li')).toHaveCount(4);
    await expect(card.locator('.recharts-surface').first()).toBeVisible();
    await card.getByRole('button', { name: 'Show as table' }).click();
    await expect(card.locator('table.viz-table tbody tr').first()).toBeVisible();
  });

  test('date range changes the period', async ({ page }) => {
    await page.getByRole('button', { name: '7 days' }).click();
    await expect(page.getByRole('button', { name: '7 days' })).toHaveClass(/active/);
    const card = page.locator('.card').filter({ hasText: 'How agent replies were handled' });
    await card.getByRole('button', { name: 'Show as table' }).click();
    await expect(card.locator('table.viz-table tbody tr')).toHaveCount(7);
  });

  test('review outcomes and hold reasons are shown', async ({ page }) => {
    await expect(page.locator('.card-title', { hasText: 'Review outcomes' })).toBeVisible();
    await expect(page.locator('.card-title', { hasText: 'Why replies were held' })).toBeVisible();
  });

  test('agents table lists all four seeded agents', async ({ page }) => {
    const table = page.locator('.data-table');
    for (const name of ['Appointment Assistant', 'Patient Support Bot', 'Follow-Up Call Agent', 'Prescription Reminder Bot']) {
      await expect(table.getByText(name)).toBeVisible();
    }
  });

  test('Recent activity links to the activity log', async ({ page }) => {
    const card = page.locator('.card').filter({ hasText: 'Recent activity' });
    await expect(card.locator('.timeline-item').first()).toBeVisible();
    await card.getByRole('link', { name: /view all/i }).click();
    await expect(page).toHaveURL(/\/activity-logs/);
  });
});
