import { expect, test, type Page } from '@playwright/test';

const SAVE_KEY = 'neonTankArena3d.save.v3';

async function snapshot(page: Page) {
  return page.evaluate(() => (window as unknown as { __TANK_DEBUG__: { snapshot(): Record<string, unknown> } }).__TANK_DEBUG__.snapshot());
}

interface WebglDiagnostics {
  renderer: string;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
  contextLost: boolean;
  lowPower: boolean;
  mission: number | null;
}

async function webglDiagnostics(page: Page): Promise<WebglDiagnostics> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __TANK_DEBUG__: { webgl(): WebglDiagnostics };
        }
      ).__TANK_DEBUG__.webgl(),
  );
}

async function skipCountdown(page: Page): Promise<void> {
  await page.evaluate(() =>
    (window as unknown as { __TANK_DEBUG__: { skipCountdown(): void } }).__TANK_DEBUG__.skipCountdown(),
  );
}

async function debugCall(page: Page, fn: string, ...args: unknown[]): Promise<void> {
  await page.evaluate(
    ({ name, payload }) => {
      const dbg = (window as unknown as { __TANK_DEBUG__: Record<string, (...a: unknown[]) => void> }).__TANK_DEBUG__;
      dbg[name](...payload);
    },
    { name: fn, payload: args },
  );
}

async function collectErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test.describe('Tank Battle: Neon Arena 3D', () => {
  test('desktop: menu, physical driving, mouse aim, fire, pause, resume', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop input test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#play-label')).toHaveText('Start Campaign');
    await expect(page.locator('#play-sub')).toHaveText('Mission 1 · Ridge Runner');

    await page.locator('#btn-play').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeHidden();
    await expect(page.locator('#hint')).toBeVisible();
    await expect(page.locator('#level-label')).toHaveText('Mission 1 · Ridge Runner');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 1/2');

    let snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.countdown).toBeGreaterThan(0);

    await skipCountdown(page);
    const before = await snapshot(page);
    expect(before.playerZ as number).toBeCloseTo(20, 1);

    // W = throttle forward, hull has inertia and takes time to accelerate.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyW');
    const moved = await snapshot(page);
    expect(moved.playerZ as number).toBeLessThan((before.playerZ as number) - 1.2);
    expect(moved.speed as number).toBeGreaterThan(2);
    await expect(page.locator('#hint')).toBeHidden();

    // A steers left while rolling: the hull turns and curves toward -X.
    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyA');
    await page.waitForTimeout(300);
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyW');
    const steered = await snapshot(page);
    expect(steered.playerYaw as number).toBeGreaterThan(0.15);
    expect(steered.playerX as number).toBeLessThan((moved.playerX as number) - 0.1);

    // Releasing the throttle coasts down instead of stopping instantly.
    await page.waitForTimeout(450);
    const coasted = await snapshot(page);
    expect(coasted.speed as number).toBeLessThan(steered.speed as number);

    // Mouse cursor drives the turret independently of the hull.
    const canvas = (await page.locator('#game-canvas').boundingBox())!;
    await page.mouse.move(canvas.x + canvas.width * 0.32, canvas.y + canvas.height * 0.36);
    await page.waitForTimeout(320);
    const aimed = await snapshot(page);
    expect(aimed.manualAim).toBe(true);
    expect(aimed.aimZ as number).toBeLessThan((aimed.playerZ as number) - 1.5);
    expect(Math.abs((aimed.turretYaw as number) - (steered.turretYaw as number))).toBeGreaterThan(0.05);

    // Clicking the canvas fires a 3D shell.
    await page.mouse.down();
    await page.waitForTimeout(240);
    const fired = await snapshot(page);
    await page.mouse.up();
    expect(fired.shells as number).toBeGreaterThan(0);

    // Pause / resume via keyboard and buttons.
    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    expect((await snapshot(page)).state).toBe('paused');
    const frozen = await snapshot(page);
    await page.waitForTimeout(220);
    const stillFrozen = await snapshot(page);
    expect(stillFrozen.playerZ).toBe(frozen.playerZ);
    expect(stillFrozen.shells).toBe(frozen.shells);

    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeHidden();
    expect((await snapshot(page)).state).toBe('playing');

    await page.keyboard.press('KeyP');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await page.locator('#btn-resume').click();
    await expect(page.locator('.screen[data-screen="pause"]')).toBeHidden();
    expect((await snapshot(page)).state).toBe('playing');

    expect(errors).toEqual([]);
  });

  test('desktop: win flow unlocks the next mission and saves v3 stars', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await debugCall(page, 'winLevel');

    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-kicker')).toHaveText('Mission 1 Complete');
    await expect(page.locator('#result-title')).toHaveText('Mission Cleared!');
    await expect(page.locator('#result-stars .star.is-earned')).toHaveCount(3);
    await expect(page.locator('#btn-result-primary')).toHaveText('Next: Mission 2');

    const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), SAVE_KEY);
    expect(saved.version).toBe(3);
    expect(saved.stars['1']).toBe(3);
    expect(saved.unlockedLevel).toBe(1);
    expect(saved.highScore).toBeGreaterThan(0);

    await page.locator('#btn-result-primary').click();
    await expect(page.locator('#level-label')).toHaveText('Mission 2 · Skybridge');
    let snap = await snapshot(page);
    expect(snap.level).toBe(1);
    expect(snap.totalWaves).toBe(3);
    expect(snap.hp).toBe(3);
    expect(snap.countdown).toBeGreaterThan(0);

    await skipCountdown(page);
    await debugCall(page, 'winLevel');
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-stars .star.is-earned')).toHaveCount(3);

    await page.locator('#btn-result-tertiary').click();
    await expect(page.locator('.screen[data-screen="levels"]')).toBeVisible();
    await expect(page.locator('#level-grid .level-card')).toHaveCount(9);
    await expect(page.locator('#level-grid .level-card:not(:disabled)')).toHaveCount(3);
    await expect(page.locator('#level-grid .level-card').nth(2)).toContainText('Sentinel Prime');
    await expect(page.locator('#level-grid .level-card').nth(2).locator('.level-boss')).toBeVisible();
    await expect(page.locator('#level-grid .level-card').nth(3)).toBeDisabled();
    await expect(page.locator('#levels-total')).toHaveText('6 / 27');

    await page.locator('#btn-levels-back').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#play-label')).toHaveText('Continue Campaign');
    await expect(page.locator('#play-sub')).toHaveText('Mission 3 · Sentinel Prime');
    await expect(page.locator('#menu-stars')).toHaveText('6 / 27 stars');

    expect(errors).toEqual([]);
  });

  test('desktop: loss flow offers a friendly retry', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await debugCall(page, 'hurtPlayer', 3);

    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-title')).toHaveText('Tank Needs a Tune-Up');
    await expect(page.locator('#result-kicker')).toHaveText('Out of Hearts');
    await expect(page.locator('#btn-result-primary')).toHaveText('Try Again');
    await expect(page.locator('.result-card.is-lost')).toBeVisible();
    await expect(page.locator('#result-stars')).toBeHidden();

    await page.locator('#btn-result-primary').click();
    await expect(page.locator('.screen[data-screen="result"]')).toBeHidden();
    await expect(page.locator('#level-label')).toHaveText('Mission 1 · Ridge Runner');
    const snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.hp).toBe(3);
    expect(snap.level).toBe(0);
    expect(snap.wave).toBe(1);
    expect(snap.phase).toBe('playing');

    expect(errors).toEqual([]);
  });

  test('desktop: boss mission shows wave progress and boss health bar', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await debugCall(page, 'startLevel', 2);
    await skipCountdown(page);
    await expect(page.locator('#level-label')).toHaveText('Mission 3 · Sentinel Prime');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 1/3');

    await debugCall(page, 'clearWave');
    await page.waitForTimeout(180);
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 1/3');
    await debugCall(page, 'skipIntermission');
    await page.waitForTimeout(180);
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 2/3');

    await debugCall(page, 'clearWave');
    await page.waitForTimeout(180);
    await debugCall(page, 'skipIntermission');
    await page.waitForTimeout(180);
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 3/3');

    await expect(page.locator('#boss-bar')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#boss-name')).toHaveText('SENTINEL PRIME');
    await expect(page.locator('#boss-track')).toHaveAttribute('aria-valuenow', '100');
    const snap = await snapshot(page);
    expect(snap.level).toBe(2);
    expect(snap.wave).toBe(3);
    expect(snap.totalWaves).toBe(3);
    expect(snap.enemies as number).toBeGreaterThanOrEqual(1);
    expect(snap.phase).toBe('playing');

    expect(errors).toEqual([]);
  });

  test('desktop: how-to, mission select, settings persistence, mute, and reset', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');

    // How to play.
    await page.locator('#btn-howto').click();
    await expect(page.locator('.screen[data-screen="howto"]')).toBeVisible();
    await expect(page.locator('#howto-title')).toHaveText('How to Play');
    await expect(page.locator('.screen[data-screen="howto"]')).toContainText('Drive, Aim & Fire');
    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();

    // Mission select.
    await page.locator('#btn-levels').click();
    await expect(page.locator('.screen[data-screen="levels"]')).toBeVisible();
    await expect(page.locator('#level-grid .level-card:not(:disabled)')).toHaveCount(1);
    await expect(page.locator('#level-grid .level-card:disabled')).toHaveCount(8);
    await page.locator('#btn-levels-back').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();

    // Settings persistence.
    await page.locator('#btn-settings-menu').click();
    await expect(page.locator('.screen[data-screen="settings"]')).toBeVisible();
    await expect(page.locator('#settings-back-label')).toHaveText('Back to Menu');
    await page.locator('#set-music').uncheck({ force: true });
    await page.locator('#set-shake').uncheck({ force: true });
    await page.locator('#set-music-vol').fill('35');
    await page.reload();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await page.locator('#btn-settings-menu').click();
    await expect(page.locator('#set-music')).not.toBeChecked();
    await expect(page.locator('#set-shake')).not.toBeChecked();
    await expect(page.locator('#set-music-vol')).toHaveValue('35');
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), SAVE_KEY);
    expect(stored.settings.music).toBe(false);
    expect(stored.settings.screenShake).toBe(false);
    expect(stored.settings.musicVolume).toBeCloseTo(0.35, 5);
    await page.locator('#btn-settings-back').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();

    // HUD mute toggles both buses and persists.
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await page.locator('#mute-btn').click();
    await expect(page.locator('#mute-btn')).toHaveClass(/is-muted/);
    let settingsNow = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? '{}').settings,
      SAVE_KEY,
    );
    expect(settingsNow.music).toBe(false);
    expect(settingsNow.sfx).toBe(false);
    await page.locator('#mute-btn').click();
    await expect(page.locator('#mute-btn')).not.toHaveClass(/is-muted/);
    settingsNow = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? '{}').settings,
      SAVE_KEY,
    );
    expect(settingsNow.music).toBe(true);
    expect(settingsNow.sfx).toBe(true);

    // Finish a mission, then reset progress from pause settings.
    await debugCall(page, 'winLevel');
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await page.locator('#btn-result-tertiary').click(); // Mission Select
    await page.locator('#btn-levels-back').click();
    await page.locator('#btn-play').click();
    await expect(page.locator('#level-label')).toHaveText('Mission 2 · Skybridge');
    await skipCountdown(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await page.locator('#btn-pause-settings').click();
    await expect(page.locator('.screen[data-screen="settings"]')).toBeVisible();
    await expect(page.locator('#settings-back-label')).toHaveText('Back to Pause');
    await page.locator('#btn-reset-progress').click();
    await expect(page.locator('#reset-label')).toHaveText('Tap again to erase');
    await page.locator('#btn-reset-progress').click();
    await expect(page.locator('#settings-note')).toContainText('Progress cleared');
    await page.locator('#btn-settings-back').click();
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await page.locator('#btn-quit').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#play-label')).toHaveText('Start Campaign');
    await expect(page.locator('#menu-stars')).toHaveText('0 / 27 stars');
    const afterReset = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), SAVE_KEY);
    expect(afterReset.stars).toEqual({});
    expect(afterReset.unlockedLevel).toBe(0);
    expect(afterReset.settings.sfx).toBe(true);

    expect(errors).toEqual([]);
  });

  test('desktop: PWA service worker controls the page and the 3D game boots offline', async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, 'Desktop PWA test');
    await page.goto('/');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
      await page.reload();
    }
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#btn-play')).toBeVisible();
    await page.locator('#btn-play').click();
    await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeHidden();
    await context.setOffline(false);
  });

  test('desktop 3D: chase renderer draws the arena and recovers from WebGL context loss', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Desktop 3D test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await page.waitForTimeout(400);

    const diag = await webglDiagnostics(page);
    expect(diag.renderer).toBe('three-chase');
    expect(diag.contextLost).toBe(false);
    expect(diag.mission).toBe(0);
    expect(diag.calls).toBeGreaterThan(20);
    expect(diag.triangles).toBeGreaterThan(800);
    expect(diag.dpr).toBeLessThanOrEqual(2);
    await expect(page.locator('.webgl-overlay')).toBeHidden();
    await expect(page.locator('#game-canvas')).toBeVisible();
    await expect(page.locator('.fx-layer')).toBeAttached();
    await expect(page.locator('.three-banner')).toBeAttached();

    // Real context loss/restore through the browser extension.
    await page.evaluate(() => {
      const canvas = document.querySelector('#game-canvas') as HTMLCanvasElement;
      const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGL2RenderingContext | null;
      const ext = gl?.getExtension('WEBGL_lose_context');
      (window as unknown as { __loseCtxExt?: { restoreContext(): void } }).__loseCtxExt = ext ?? undefined;
      ext?.loseContext();
    });
    await expect(page.locator('.webgl-overlay')).toBeVisible();
    expect((await webglDiagnostics(page)).contextLost).toBe(true);
    await page.waitForTimeout(300);

    await page.evaluate(() => {
      (window as unknown as { __loseCtxExt?: { restoreContext(): void } }).__loseCtxExt?.restoreContext();
    });
    await expect(page.locator('.webgl-overlay')).toBeHidden({ timeout: 6000 });
    await page.waitForTimeout(400);
    const recovered = await webglDiagnostics(page);
    expect(recovered.contextLost).toBe(false);
    expect(recovered.calls).toBeGreaterThan(15);

    // Driving still responds after the rebuild.
    const before = await snapshot(page);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(380);
    await page.keyboard.up('KeyW');
    const after = await snapshot(page);
    expect(after.playerZ as number).toBeLessThan((before.playerZ as number) - 0.8);

    const relevantErrors = errors.filter((line) => !/WebGL context/i.test(line));
    expect(relevantErrors).toEqual([]);
  });

  test('3d mobile: touch joystick drives and FIRE auto-aims with a lightweight WebGL profile', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Mobile 3D test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await page.waitForTimeout(450);

    const diag = await webglDiagnostics(page);
    expect(diag.renderer).toBe('three-chase');
    expect(diag.contextLost).toBe(false);
    expect(diag.calls).toBeGreaterThan(15);
    expect(diag.triangles).toBeGreaterThan(400);
    expect(diag.lowPower).toBe(true);
    expect(diag.dpr).toBeLessThanOrEqual(1.5);

    const joy = (await page.locator('#joystick').boundingBox())!;
    const fire = (await page.locator('#fire-btn').boundingBox())!;
    const before = await snapshot(page);
    const jx = joy.x + joy.width / 2;
    const jy = joy.y + joy.height / 2;
    // Push the joystick up: throttle forward.
    await page.locator('#joystick').dispatchEvent('pointerdown', {
      pointerId: 31,
      pointerType: 'touch',
      isPrimary: true,
      clientX: jx,
      clientY: jy - joy.height * 0.36,
      button: 0,
      buttons: 1,
    });
    await page.waitForTimeout(450);
    await page.locator('#joystick').dispatchEvent('pointerup', {
      pointerId: 31,
      pointerType: 'touch',
      isPrimary: true,
      clientX: jx,
      clientY: jy,
      button: 0,
      buttons: 0,
    });
    const moved = await snapshot(page);
    expect(moved.playerZ as number).toBeLessThan((before.playerZ as number) - 0.7);
    expect(moved.speed as number).toBeGreaterThan(1.5);
    expect(moved.manualAim).toBe(false);

    const fx = fire.x + fire.width / 2;
    const fy = fire.y + fire.height / 2;
    await page.locator('#fire-btn').dispatchEvent('pointerdown', {
      pointerId: 32,
      pointerType: 'touch',
      isPrimary: true,
      clientX: fx,
      clientY: fy,
      button: 0,
      buttons: 1,
    });
    await page.waitForTimeout(220);
    const shooting = await snapshot(page);
    await page.locator('#fire-btn').dispatchEvent('pointerup', {
      pointerId: 32,
      pointerType: 'touch',
      isPrimary: true,
      clientX: fx,
      clientY: fy,
      button: 0,
      buttons: 0,
    });
    expect(shooting.shells as number).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('mobile portrait: controls sit below the stage and drive the tank', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Mobile-only test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await expect(page.locator('body')).toHaveClass(/is-touch/);
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#btn-play')).toBeInViewport();

    const menuOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(menuOverflow.scrollWidth).toBeLessThanOrEqual(menuOverflow.innerWidth + 1);

    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await expect(page.locator('#touch-deck')).toBeVisible();

    const stage = (await page.locator('#stage').boundingBox())!;
    const joy = (await page.locator('#joystick').boundingBox())!;
    const fire = (await page.locator('#fire-btn').boundingBox())!;
    expect(joy.width).toBeGreaterThanOrEqual(110);
    expect(fire.width).toBeGreaterThanOrEqual(84);
    expect(joy.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
    expect(fire.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
    expect(fire.y + fire.height).toBeLessThanOrEqual(844 + 1);
    expect(fire.x + fire.width).toBeLessThanOrEqual(390 + 1);

    const before = await snapshot(page);
    const jx = joy.x + joy.width / 2;
    const jy = joy.y + joy.height / 2;
    await page.locator('#joystick').dispatchEvent('pointerdown', {
      pointerId: 21,
      pointerType: 'touch',
      isPrimary: true,
      clientX: jx,
      clientY: jy - joy.height * 0.36,
      button: 0,
      buttons: 1,
    });
    await page.waitForTimeout(450);
    await page.locator('#joystick').dispatchEvent('pointerup', {
      pointerId: 21,
      pointerType: 'touch',
      isPrimary: true,
      clientX: jx,
      clientY: jy,
      button: 0,
      buttons: 0,
    });
    const moved = await snapshot(page);
    expect(moved.playerZ as number).toBeLessThan((before.playerZ as number) - 0.7);
    expect(moved.speed as number).toBeGreaterThan(1.5);

    const fx = fire.x + fire.width / 2;
    const fy = fire.y + fire.height / 2;
    await page.locator('#fire-btn').dispatchEvent('pointerdown', {
      pointerId: 22,
      pointerType: 'touch',
      isPrimary: true,
      clientX: fx,
      clientY: fy,
      button: 0,
      buttons: 1,
    });
    await page.waitForTimeout(220);
    const shooting = await snapshot(page);
    await page.locator('#fire-btn').dispatchEvent('pointerup', {
      pointerId: 22,
      pointerType: 'touch',
      isPrimary: true,
      clientX: fx,
      clientY: fy,
      button: 0,
      buttons: 0,
    });
    expect(shooting.shells as number).toBeGreaterThan(0);

    // Pause + resume through real touch taps.
    await page.locator('#pause-btn').tap();
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await page.locator('#btn-resume').tap();
    await expect(page.locator('.screen[data-screen="pause"]')).toBeHidden();
    expect((await snapshot(page)).state).toBe('playing');

    const playOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(playOverflow.scrollWidth).toBeLessThanOrEqual(playOverflow.innerWidth + 1);

    expect(errors).toEqual([]);
  });

  test('mobile landscape: stage fits the viewport and controls overlay the corners', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Mobile-only test');
    const errors = await collectErrors(page);

    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await page.waitForTimeout(300);

    const hud = (await page.locator('#hud').boundingBox())!;
    const stage = (await page.locator('#stage').boundingBox())!;
    const joy = (await page.locator('#joystick').boundingBox())!;
    const fire = (await page.locator('#fire-btn').boundingBox())!;

    expect(hud.height).toBeLessThanOrEqual(50);
    expect(stage.y + stage.height).toBeLessThanOrEqual(390 + 1);
    expect(stage.x).toBeGreaterThanOrEqual(0);
    expect(stage.x + stage.width).toBeLessThanOrEqual(844 + 1);
    expect(joy.y).toBeGreaterThan(stage.y + stage.height * 0.5);
    expect(fire.x + fire.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    expect(fire.y + fire.height).toBeLessThanOrEqual(stage.y + stage.height + 1);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    expect(errors).toEqual([]);
  });
});