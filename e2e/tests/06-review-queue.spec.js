import { test, expect } from '@playwright/test';

test.describe('Review Queue', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/review-queue');
    await expect(page.locator('.topbar-title')).toHaveText('Review Queue');
  });

  test('filter tabs are visible', async ({ page }) => {
    for (const name of ['Waiting', 'Sent', 'Rejected', 'All']) {
      await expect(page.locator('.seg-btn', { hasText: name })).toBeVisible();
    }
  });

  test('waiting items are listed and the first one is open', async ({ page }) => {
    await expect(page.locator('.inbox-item').first()).toBeVisible();
    await expect(page.locator('.inbox-item.active')).toHaveCount(1);
    await expect(page.locator('.review-draft')).not.toBeEmpty();
  });

  test('every item under Waiting is waiting', async ({ page }) => {
    const items = page.locator('.inbox-item');
    await expect(items.first()).toBeVisible();
    const count = await items.count();
    for (let i = 0; i < count; i++) await expect(items.nth(i)).toContainText('Waiting');
  });

  test('Approve, Edit and Reject are offered for a waiting item', async ({ page }) => {
    const card = page.locator('.review-card');
    await expect(card.getByRole('button', { name: /approve/i })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Reject' })).toBeVisible();
  });
});
