import { expect, Page, test } from '@playwright/test';
import { readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

function trackErrors(page: Page): { errors: string[] } {
  const errors: string[] = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`); });
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  return { errors };
}

test.describe('Suigen web UI', () => {
  test('gallery loads all presets, science panel, timeline markers, and energy-level diagram', async ({ page }) => {
    const { errors } = trackErrors(page);
    await page.goto('/');

    // 10 presets + Scale Explorer + Sandbox cards
    await expect(page.locator('#info-panel .scenario-card[data-scenario]')).toHaveCount(12);

    // Helium Ion (He+): Z=2 energy levels, absorption marker jumps 1s -> 2p
    await page.locator('[data-scenario="helium-ion"]').click();
    await expect(page.locator('#energy-diagram')).toBeVisible();
    await expect(page.locator('#energy-diagram')).toContainText('-54.4 eV');
    await expect(page.locator('#energy-diagram')).toContainText('1s');
    await page.locator('#toggle-science').click();
    await expect(page.locator('#science-content')).toBeVisible();
    await page.locator('.scrubber-marker.marker-absorb').click();
    await expect(page.locator('#energy-diagram')).toContainText('2p');

    // Balmer-Alpha: 3d active + fast-forward lifetime span + emit marker + expanding dipole wavefront
    await page.locator('#back-to-gallery').click();
    await page.locator('[data-scenario="balmer-alpha"]').click();
    await expect(page.locator('#energy-diagram')).toContainText('3d');
    await expect(page.locator('#scrubber-markers .scrubber-compression')).toHaveCount(1);
    await expect(page.locator('#scrubber-markers .scrubber-marker.marker-emit')).toHaveCount(1);
    await page.locator('#scrubber').evaluate((el: HTMLInputElement) => {
      el.value = '180';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#viewport')).toContainText('photon (1.889 eV, dipole wave)');

    // Compton Scattering: scatter marker jumps to tick 120
    await page.locator('#back-to-gallery').click();
    await page.locator('[data-scenario="compton-scattering"]').click();
    await expect(page.locator('#scrubber-markers .scrubber-marker.marker-scatter')).toHaveCount(1);
    await page.locator('#scrubber-markers .scrubber-marker.marker-scatter').click();
    await expect(page.locator('#scrubber')).toHaveValue('120');

    expect(errors).toEqual([]);
  });

  test('viewport controls, scale bar, timeline speed/loop, and keyboard shortcuts', async ({ page }) => {
    const { errors } = trackErrors(page);
    await page.goto('/');
    await page.locator('[data-scenario="hydrogen-ionization"]').click();

    await expect(page.locator('#scale-bar .scale-bar-label')).toHaveText(/\d+(\.\d+)? (fm|pm|nm)/);

    // Shortcuts popover opens on click and closes on Escape
    await page.locator('#btn-shortcuts').click();
    await expect(page.locator('#shortcuts-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#shortcuts-popover')).toBeHidden();

    // Label toggle button and L shortcut stay in sync
    const firstLabel = page.locator('#viewport .particle-label').first();
    await expect(firstLabel).toBeVisible();
    await page.locator('#btn-labels').click();
    await expect(page.locator('#btn-labels')).toHaveAttribute('aria-pressed', 'false');
    await expect(firstLabel).toBeHidden();
    await page.keyboard.press('l');
    await expect(page.locator('#btn-labels')).toHaveAttribute('aria-pressed', 'true');
    await expect(firstLabel).toBeVisible();

    // Bloom FX toggle button works cleanly
    await expect(page.locator('#btn-fx')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#btn-fx').click();
    await expect(page.locator('#btn-fx')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#btn-fx').click();
    await expect(page.locator('#btn-fx')).toHaveAttribute('aria-pressed', 'true');

    // ArrowRight steps by 10 ticks; Space toggles playback; speed readout resets to 0.25x
    await page.locator('#info-panel h3, #info-panel .desc-title').first().click();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#scrubber')).toHaveValue('10');

    await page.keyboard.press('Space');
    await expect(page.locator('#btn-play')).toHaveAttribute('aria-label', 'Pause');
    await page.keyboard.press('Space');
    await expect(page.locator('#btn-play')).toHaveAttribute('aria-label', 'Play');

    await page.locator('#speed-stops button', { hasText: /^1x$/ }).click();
    await expect(page.locator('#speed-value')).toHaveText('1x');
    await page.locator('#speed-value').click();
    await expect(page.locator('#speed-value')).toHaveText('0.25x');

    // Loop toggle
    await expect(page.locator('#btn-loop')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#btn-loop').click();
    await expect(page.locator('#btn-loop')).toHaveAttribute('aria-pressed', 'false');

    expect(errors).toEqual([]);
  });

  test('live particle inspector, paused orbital/spin editing, delete, and rewind restore', async ({ page }) => {
    const { errors } = trackErrors(page);
    await page.goto('/');
    await page.locator('[data-scenario="hydrogen-ionization"]').click();

    const box = (await page.locator('#viewport').boundingBox())!;
    // Click slightly above center to pick the 1s electron cloud rather than the proton marker.
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 40);
    await expect(page.locator('#info-panel')).toContainText('orbital: n=1, l=0, m=0');

    // Scrub into the freed-electron departure: inspector live-updates without re-clicking.
    await page.locator('#scrubber').evaluate((el: HTMLInputElement) => {
      el.value = '180';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#info-panel')).toContainText('y: 250000.0 fm');
    await expect(page.locator('#info-panel')).toContainText('energy: 7.616 eV');
    await expect(page.locator('#info-panel')).toContainText('speed: 1637 km/s');

    // Edit orbital (1s -> 3d) and spin while paused at t = 0
    await page.locator('#back-to-desc').click();
    await page.locator('#back-to-gallery').click();
    await page.locator('[data-scenario="hydrogen-ground-state"]').click();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 40);
    await page.locator('#edit-orbital-n').selectOption('3');
    await page.locator('#edit-orbital-l').selectOption('2');
    await page.locator('#edit-spin').selectOption('0.5');
    await expect(page.locator('#info-panel')).toContainText('orbital: n=3, l=2, m=0');
    await expect(page.locator('#info-panel')).toContainText('spin: 1/2, m_s = +1/2');

    // Delete at tick 20, then Reset brings the electron back (in 3d from the t=0 edit)
    await page.locator('#btn-step-fwd').click();
    await page.locator('#btn-step-fwd').click();
    await page.locator('#delete-particle').click();
    await expect(page.locator('#energy-diagram')).toBeHidden();
    await page.locator('#btn-reset').click();
    await expect(page.locator('#energy-diagram')).toBeVisible();
    await expect(page.locator('#energy-diagram')).toContainText('3d');

    expect(errors).toEqual([]);
  });

  test('sandbox tutorial, L key in save form, and user scenario save/open/invalid rejection', async ({ page }) => {
    const { errors } = trackErrors(page);
    await page.goto('/');
    await page.locator('[data-scenario="sandbox"]').click();

    // Tutorial step 1: place proton
    await expect(page.locator('#tutorial')).toContainText('step 1 of 3');
    const box = (await page.locator('#viewport').boundingBox())!;
    await page.locator('[data-type="proton"]').click();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#tutorial')).toContainText('step 2 of 3');

    // Tutorial step 2: place neutron away from proton -> heads toward proton
    await page.locator('[data-type="neutron"]').click();
    await page.mouse.click(box.x + box.width / 2 + 120, box.y + box.height / 2);
    await expect(page.locator('#tutorial')).toContainText('step 3 of 3');

    // Tutorial step 3: play until capture completes
    await page.locator('#speed-stops button', { hasText: /^2x$/ }).click();
    await page.locator('#btn-play').click();
    await expect(page.locator('#tutorial')).toContainText('Tutorial: done', { timeout: 10_000 });
    await expect(page.locator('#tutorial')).toContainText('2.223 MeV');
    await page.locator('#tutorial-done').click();

    // Save form: typing 'l'/'L' in #save-name must NOT hide 3D labels
    const visibleLabel = page.locator('#viewport .particle-label').first();
    await expect(visibleLabel).toBeVisible();
    await page.locator('#save-scenario').click();
    await page.locator('#save-name').fill('Hello Labels');
    await expect(visibleLabel).toBeVisible();
    await page.locator('#save-description').fill('Deuteron capture made in E2E test');

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#save-submit').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Hello Labels.json');
    const savedPath = path.join(os.tmpdir(), `suigen-e2e-${Date.now()}.json`);
    const invalidPath = path.join(os.tmpdir(), `suigen-e2e-bad-${Date.now()}.json`);
    try {
      await download.saveAs(savedPath);
      const savedText = await readFile(savedPath, 'utf8');
      expect(JSON.parse(savedText).name).toBe('Hello Labels');

      // Back to gallery: My scenarios lists it, and reopening the file works
      await page.locator('#back-to-gallery').click();
      await expect(page.locator('#my-scenarios')).toContainText('Hello Labels');

      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.locator('#open-scenario-file').click(),
      ]);
      await chooser.setFiles(savedPath);
      await expect(page.locator('#edit-in-sandbox')).toBeVisible();

      // Reopening an invalid JSON file displays problems and loads nothing
      await page.locator('#back-to-gallery').click();
      await writeFile(invalidPath, '{"name": "Bad", "description": "Broken", "particles": [], "events": [{"time": 1, "action": "remove", "targetId": "nobody"}]}', 'utf8');
      const [badChooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.locator('#open-scenario-file').click(),
      ]);
      await badChooser.setFiles(invalidPath);
      await expect(page.locator('#open-problems')).toContainText('no particle nobody');
    } finally {
      await rm(savedPath, { force: true });
      await rm(invalidPath, { force: true });
    }

    expect(errors).toEqual([]);
  });

  test('Scale Explorer zooms smoothly across hand to fermion bands and restores scenario UI on exit', async ({ page }) => {
    const { errors } = trackErrors(page);
    await page.goto('/');

    await page.locator('[data-scenario="scale-explorer"]').click();
    await expect(page.locator('#scale-explorer-bar')).toBeVisible();
    await expect(page.locator('#scale-hud')).toBeVisible();
    await expect(page.locator('#toolbar')).toBeHidden();
    await expect(page.locator('#timeline')).toBeHidden();
    await expect(page.locator('#scale-band-title')).toHaveText('Human Hand');
    await expect(page.locator('#scale-hud-length')).toContainText('10\u207b\u00b9 m');
    await expect(page.locator('#viewport')).toContainText('human hand (~10 cm)');

    // Labels toggle button works inside Scale Explorer too
    await page.locator('#btn-labels').click();
    await expect(page.locator('#viewport .scale-label').first()).toBeHidden();
    await page.locator('#btn-labels').click();
    await expect(page.locator('#viewport .scale-label').first()).toBeVisible();

    // Click band stops and confirm HUD + panel update accurately
    await page.locator('#scale-band-stops button[data-band="atom"]').click();
    await expect(page.locator('#scale-band-title')).toHaveText('Single Atom', { timeout: 5_000 });
    await expect(page.locator('#scale-hud-probe')).toContainText('keV');

    await page.locator('#scale-band-stops button[data-band="fermion"]').click();
    await expect(page.locator('#scale-band-title')).toHaveText('Fundamental Fermions & Fields', { timeout: 5_000 });
    await expect(page.locator('#scale-hud-probe')).toContainText('TeV');
    await page.locator('#toggle-science').click();
    await expect(page.locator('#science-content')).toContainText('1.24 TeV');

    // Direct slider control jumps straight back to Nucleus band
    await page.locator('#scale-slider').evaluate((el: HTMLInputElement) => {
      el.value = String((-1 - -14.5) / 17);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#scale-band-title')).toHaveText('Atomic Nucleus');

    // Cross-scale reaction chains: 40K beta decay (hand -> quark/fermion) and UV on skin (hand -> atom/dipole)
    await page.locator('#scale-chain-tabs button[data-chain="k40-beta-decay"]').click();
    await expect(page.locator('#chain-stepper')).toBeVisible();
    await expect(page.locator('#chain-counter')).toHaveText('Step 1 of 6');
    await page.locator('#chain-dots button[data-step="5"]').click();
    await expect(page.locator('#chain-counter')).toHaveText('Step 6 of 6');
    await expect(page.locator('#chain-stepper')).toContainText('2.45 am');
    await expect(page.locator('#scale-band-title')).toHaveText('Fundamental Fermions & Fields', { timeout: 5_000 });

    await page.locator('#scale-chain-tabs button[data-chain="uv-skin-dna"]').click();
    await expect(page.locator('#chain-counter')).toHaveText('Step 1 of 4');
    await page.locator('#chain-dots button[data-step="3"]').click();
    await expect(page.locator('#chain-stepper')).toContainText('sin\u00b2\u03b8');
    await expect(page.locator('#scale-band-title')).toHaveText('Single Atom', { timeout: 5_000 });

    // Interactive energy-probe sandbox: fire preset & custom probe energies
    await page.locator('#scale-chain-tabs button[data-chain="energy-probe"]').click();
    await expect(page.locator('#probe-panel')).toBeVisible();
    await page.locator('#probe-presets button[data-probe-preset="dis"]').click();
    await expect(page.locator('#probe-target-line')).toContainText('Inside a Nucleon');
    await expect(page.locator('#scale-band-title')).toHaveText('Inside a Nucleon (Quarks & Gluons)', { timeout: 5_000 });

    // Switch to Photon and fire custom 15 MeV nuclear gamma probe
    await page.locator('#probe-type-photon').click();
    await page.locator('#probe-energy-input').fill('15');
    await page.locator('#probe-energy-unit').selectOption('1000000');
    await page.locator('#probe-fire-btn').click();
    await expect(page.locator('#probe-target-line')).toContainText('Atomic Nucleus');
    await expect(page.locator('#scale-band-title')).toHaveText('Atomic Nucleus', { timeout: 5_000 });

    await page.locator('#scale-chain-tabs button[data-chain="free"]').click();
    await expect(page.locator('#chain-stepper')).toBeHidden();
    await expect(page.locator('#probe-panel')).toBeHidden();

    // Back to gallery restores normal toolbar and timeline
    await page.locator('#back-to-gallery').click();
    await expect(page.locator('#scale-explorer-bar')).toBeHidden();
    await expect(page.locator('#scale-hud')).toBeHidden();
    await expect(page.locator('#toolbar')).toBeVisible();
    await expect(page.locator('#timeline')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
