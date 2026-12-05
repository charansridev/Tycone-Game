import { expect, test, type Page } from '@playwright/test';

async function playOneTurn(pages: [Page, Page]): Promise<void> {
  // Determine which player currently has the Roll Dice button
  let activePage: Page | null = null;
  for (let i = 0; i < 20; i++) {
    for (const p of pages) {
      if (await p.getByRole('button', { name: 'Roll Dice' }).isVisible()) {
        activePage = p;
        break;
      }
    }
    if (activePage) break;
    await pages[0].waitForTimeout(250);
  }
  expect(activePage).not.toBeNull();
  if (!activePage) return;

  // Roll and handle optional doubles or Buy decision until End Turn is clicked
  for (let step = 0; step < 10; step++) {
    const rollBtn = activePage.getByRole('button', { name: 'Roll Dice' });
    const buyBtn = activePage.getByRole('button', { name: /^Buy \(/ });
    const endBtn = activePage.getByRole('button', { name: 'End Turn' });

    if (await endBtn.isVisible()) {
      await endBtn.click();
      break;
    }
    if (await buyBtn.isVisible()) {
      await buyBtn.click();
      await activePage.waitForTimeout(300);
      continue;
    }
    if (await rollBtn.isVisible()) {
      await rollBtn.click();
      await activePage.waitForTimeout(600);
      continue;
    }
    await activePage.waitForTimeout(300);
  }

  // Verify the other player now gets Roll Dice
  const otherPage = activePage === pages[0] ? pages[1] : pages[0];
  await expect(otherPage.getByRole('button', { name: 'Roll Dice' })).toBeVisible({
    timeout: 10_000,
  });
}

test('two browser contexts create, join, start, and play one full turn', async ({ browser }) => {
  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  const page1 = await ctx1.newPage();
  const page2 = await ctx2.newPage();

  try {
    await page1.goto('/');
    await page1.getByLabel('Your Traveler Name').fill('HostAsha');
    await page1.getByRole('button', { name: 'Create' }).click();

    await page1.waitForURL(/\/room\/[A-Z0-9]{5}$/, { timeout: 15_000 });
    const roomUrl = page1.url();
    const roomCode = roomUrl.split('/').pop() ?? '';
    expect(roomCode).toHaveLength(5);

    await page2.goto(`/room/${roomCode}`);
    await page2.getByLabel('Your Traveler Name').fill('GuestVikram');
    await page2.getByRole('button', { name: 'Join Room' }).click();

    await expect(page1.getByText('GuestVikram')).toBeVisible({ timeout: 10_000 });
    await page2.getByRole('button', { name: 'I’m Ready!' }).click();

    await expect(page1.getByRole('button', { name: 'Start World Tour' })).toBeEnabled({
      timeout: 10_000,
    });
    await page1.getByRole('button', { name: 'Start World Tour' }).click();

    await expect(page1.getByText('World Tour · Round 1')).toBeVisible({ timeout: 10_000 });
    await expect(page2.getByText('World Tour · Round 1')).toBeVisible({ timeout: 10_000 });

    await playOneTurn([page1, page2]);
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});
