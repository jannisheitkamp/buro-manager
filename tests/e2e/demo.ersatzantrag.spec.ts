import { test, expect } from '@playwright/test';

// Läuft gegen die Demo (VITE_DEMO=true): erfundene Daten, alles bleibt im Browser
test('Ersatzantrag: Lebenswerte nur auf den Mehrbeitrag, Courtage auf alles', async ({ page }) => {
  await page.goto('/production');
  await expect(page.getByRole('heading', { name: 'Produktion', exact: true })).toBeVisible();

  // Beispiel aus der Demo: Hausrat 12 € → 18 € netto monatlich
  const row = page.getByRole('row').filter({ has: page.getByText('Ersatz', { exact: true }) }).first();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /Albers/ }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Ersatzantrag')).toBeChecked();
  await expect(dialog.getByLabel('Vorheriger Beitrag netto')).toHaveValue('12');
  await expect(dialog.getByText('Vorvertrag im Antragsbuch gefunden')).toBeVisible();
  await expect(dialog.getByText('Ersatzantrag: Mehrbeitrag pro Jahr')).toBeVisible();
  await expect(dialog.getByText(/72,00\s€ netto/)).toBeVisible();

  const lv = dialog.locator('dt', { hasText: /^Lebenswerte$/ }).locator('xpath=following-sibling::dd');
  await expect(lv).toHaveText('1.440'); // 6 € × 12 × Faktor 20
  const shots = process.env.REVIEW_SHOTS;
  if (shots) await page.screenshot({ path: `${shots}/ersatz-1.png` });

  // Courtage bleibt gleich, wenn der Haken raus ist; Lebenswerte auf den vollen Beitrag
  const commission = dialog.locator('p', { hasText: /^Provision$/ }).locator('xpath=following-sibling::p[1]');
  const courtageWith = await commission.textContent();
  await dialog.getByLabel('Ersatzantrag').uncheck();
  await expect(lv).toHaveText('4.320'); // 18 € × 12 × 20
  await expect(commission).toHaveText(courtageWith!);

  // Kein Mehrbeitrag: 0 Lebenswerte
  await dialog.getByLabel('Ersatzantrag').check();
  await dialog.getByLabel('Vorheriger Beitrag netto').fill('25');
  await expect(lv).toHaveText('0');
  await expect(dialog.getByText('Kein Mehrbeitrag')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/ersatz-2.png` });
});
