import { _electron as electron, expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import path from 'node:path';

const mainEntry = path.resolve(process.cwd(), '.vite/build/main.cjs');

test.describe('Suigen Electron desktop app', () => {
  test('launches built main/preload with narrow IPC bridge and renders presets cleanly', async () => {
    test.skip(!existsSync(mainEntry), 'Run `npm run package` first to build .vite/build/main.cjs');

    const app = await electron.launch({
      args: [process.cwd()],
      env: { ...process.env, SUIGEN_NO_DEVTOOLS: '1' },
    });
    try {
      const page = await app.firstWindow();
      const errors: string[] = [];
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('pageerror', err => errors.push(err.message));

      await page.waitForSelector('#info-panel .scenario-card[data-scenario]');
      await expect(page.locator('#info-panel .scenario-card[data-scenario]')).toHaveCount(12);

      // Security check: preload exposes only saveScenario and openScenario, with no Node globals.
      const bridge = await page.evaluate(() => ({
        keys: Object.keys((window as unknown as { suigenFiles?: Record<string, unknown> }).suigenFiles ?? {}).sort(),
        hasRequire: typeof (window as unknown as { require?: unknown }).require !== 'undefined',
        hasProcess: typeof (window as unknown as { process?: unknown }).process !== 'undefined',
      }));
      expect(bridge).toEqual({
        keys: ['openScenario', 'saveScenario'],
        hasRequire: false,
        hasProcess: false,
      });

      // Smoke test loading a preset and jumping to its event marker inside Electron.
      await page.locator('[data-scenario="photon-absorption"]').click();
      await page.locator('.scrubber-marker.marker-absorb').click();
      await expect(page.locator('#energy-diagram')).toContainText('2p');

      expect(errors).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
