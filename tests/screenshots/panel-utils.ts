import type { Page } from '@playwright/test';

/** Opens a collapsed lab panel when its edge tab is present (stage 22 disclosure). */
export async function openPanel(page: Page, lab: string, panel: string): Promise<void> {
  const tab = page.locator(`[data-testid="lab-tab-${lab}-${panel}"]`);
  if ((await tab.count()) > 0) {
    await tab.first().click();
    await page.waitForTimeout(120);
  }
}
