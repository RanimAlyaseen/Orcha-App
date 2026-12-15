// End-to-end: a visitor chats with an agent on the public page, a risky reply
// is held, a reviewer edits it in Orcha, and the visitor receives the edit.
import { test, expect } from '@playwright/test';

const AGENT = '/chat/agent-patient-support';

test.describe('Live agent chat', () => {
  test('visitor chat → held reply → reviewer edits → visitor sees it', async ({ page, browser }) => {
    const visitorName = `E2E Visitor ${Date.now()}`;

    // Visitor side runs in a fresh context: no login, own storage.
    const visitorContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const visitor = await visitorContext.newPage();
    await visitor.goto(AGENT);
    await expect(visitor.getByText("Hi! I'm Patient Support Bot.")).toBeVisible();
    await visitor.getByLabel('Your name (optional)').fill(visitorName);
    await visitor.getByRole('button', { name: /start chat/i }).click();

    // A safe question is answered immediately.
    await visitor.getByRole('button', { name: 'What are your opening hours?' }).click();
    await expect(visitor.locator('.chat-bubble--agent').first()).toBeVisible({ timeout: 25_000 });

    // A price question is held for review.
    await visitor.getByLabel('Message').fill('How much is a consultation?');
    await visitor.getByRole('button', { name: 'Send' }).click();
    await expect(visitor.locator('.chat-bubble--pending')).toBeVisible({ timeout: 25_000 });

    // Reviewer (manager session) finds it in the inbox and edits it.
    await page.goto('/conversations');
    await page.locator('.inbox-item', { hasText: visitorName }).click();
    const held = page.locator('.thread-bubble--held');
    await expect(held).toBeVisible();
    await expect(held.locator('.flag-chip').first()).toContainText(/price/i);
    await held.getByRole('button', { name: 'Edit' }).click();
    const finalText = 'A general consultation is 250 AED. Shall I book one for you?';
    await held.getByLabel('Edited reply').fill(finalText);
    await held.getByRole('button', { name: /send edited reply/i }).click();
    await expect(page.locator('.thread-bubble--held')).toHaveCount(0);

    // Visitor's page picks up the edited reply by polling.
    await expect(visitor.getByText(finalText)).toBeVisible({ timeout: 15_000 });
    await expect(visitor.locator('.chat-bubble--pending')).toHaveCount(0);

    // A person replying takes the conversation over from the agent.
    await page.getByLabel('Reply').fill('Hello from the clinic team.');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.locator('.pill', { hasText: 'Team handling' })).toBeVisible();
    await expect(visitor.getByText('Hello from the clinic team.')).toBeVisible({ timeout: 15_000 });

    await visitorContext.close();
  });

  test('a wrong visitor token cannot read a conversation', async ({ request }) => {
    const start = await request.post('/api/v1/public/agents/agent-patient-support/conversations', { data: {} });
    expect(start.status()).toBe(201);
    const { data } = await start.json();
    const res = await request.get(`/api/v1/public/conversations/${data.conversationId}/messages`, {
      headers: { 'X-Visitor-Token': 'not-the-token' },
    });
    expect(res.status()).toBe(404);
  });

  test('the team inbox requires login', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    const res = await anon.get('/api/v1/conversations');
    expect(res.status()).toBe(401);
    await anon.dispose();
  });
});
