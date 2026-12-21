import { test, expect } from '@playwright/test';

// Rangliste kommt aus team_production (nur Kennzahlen), nicht aus den Verträgen selbst
test('Rangliste zeigt Berater mit Provision', async ({ page }) => {
  await page.goto('/production?tab=leaderboard');
  await expect(page.getByRole('heading', { name: 'Produktion', exact: true })).toBeVisible();
  await expect(page.getByText(/€/).first()).toBeVisible();
  await expect(page.getByText('Unbekannt')).toHaveCount(0);
});
