import { test, expect } from '@playwright/test';

// Läuft gegen die Demo (VITE_DEMO=true): erfundene Daten, alles bleibt im Browser
test('Jahresrückblick: blättern, alle Seiten und Zusammenfassung', async ({ page }) => {
  await page.goto('/production');
  await expect(page.getByRole('heading', { name: 'Produktion', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Rückblick \d{4}/ }).click();
  const story = page.getByRole('dialog', { name: /Jahresrückblick/ });
  await expect(story.getByText('Jahresrückblick')).toBeVisible();

  const counter = story.getByText(/^\d+ \/ \d+$/);
  const total = Number((await counter.textContent())!.split('/')[1]);
  expect(total).toBeGreaterThan(2);

  const shots = process.env.REVIEW_SHOTS;
  for (let i = 1; i <= total; i++) {
    await expect(counter).toHaveText(`${i} / ${total}`);
    if (shots) {
      await page.waitForTimeout(1300);
      await page.screenshot({ path: `${shots}/slide-${String(i).padStart(2, '0')}.png` });
    }
    if (i < total) await page.keyboard.press('ArrowRight');
  }
  await expect(story.getByText('Auf ein starkes')).toBeVisible();

  // Zurück geht, weiter auf der letzten Seite schließt
  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText(`${total - 1} / ${total}`);
  await page.keyboard.press('ArrowRight');
  await story.getByRole('button', { name: 'Schließen' }).last().click();
  await expect(story).toBeHidden();
});
