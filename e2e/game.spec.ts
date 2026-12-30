import { expect, test, type Page } from '@playwright/test';

async function snapshot(page: Page) {
  return page.evaluate(() => (window as unknown as { __TANK_DEBUG__: { snapshot(): Record<string, unknown> } }).__TANK_DEBUG__.snapshot());
}

async function skipCountdown(page: Page): Promise<void> {
  await page.evaluate(() =>
    (window as unknown as { __TANK_DEBUG__: { skipCountdown(): void } }).__TANK_DEBUG__.skipCountdown(),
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

test.describe('Tank Battle: Blueberry Blast', () => {
  test('desktop: menu, play, move, fire, pause, resume', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop input test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#play-label')).toHaveText('Start Adventure');

    await page.locator('#btn-play').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeHidden();
    await expect(page.locator('#hint')).toBeVisible();

    let snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.countdown).toBeGreaterThan(0);

    await skipCountdown(page);
    const before = await snapshot(page);

    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(650);
    await page.keyboard.up('ArrowLeft');
    const moved = await snapshot(page);
    expect(moved.playerX as number).toBeLessThan((before.playerX as number) - 25);
    expect(moved.playerDir).toBe(3);
    await expect(page.locator('#hint')).toBeHidden();

    await page.keyboard.down('Space');
    await page.waitForTimeout(180);
    await page.keyboard.up('Space');
    const fired = await snapshot(page);
    expect(fired.bullets as number).toBeGreaterThan(0);

    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    expect((await snapshot(page)).state).toBe('paused');
    const frozen = await snapshot(page);
    await page.waitForTimeout(200);
    expect((await snapshot(page)).playerX).toBe(frozen.playerX);
    expect((await snapshot(page)).bullets).toBe(frozen.bullets);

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

  test('desktop: win flow unlocks the next level and saves stars', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { winLevel(): void } }).__TANK_DEBUG__.winLevel(),
    );

    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-title')).toHaveText('Arena Cleared!');
    await expect(page.locator('#result-stars .star.is-earned')).toHaveCount(3);
    await expect(page.locator('#btn-result-primary')).toHaveText('Next: Level 2');

    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}'),
    );
    expect(saved.stars['1']).toBe(3);
    expect(saved.unlockedLevel).toBe(1);
    expect(saved.highScore).toBeGreaterThan(0);

    await page.locator('#btn-result-primary').click();
    await expect(page.locator('#level-label')).toHaveText('Level 2 · Twin Swirls');
    let snap = await snapshot(page);
    expect(snap.level).toBe(1);
    expect(snap.wave).toBe(1);
    expect(snap.totalWaves).toBe(3);
    expect(snap.enemies).toBe(0);
    expect(snap.waveEnemies).toBe(3);
    expect(snap.hp).toBe(3);
    expect(snap.countdown).toBeGreaterThan(0);

    await skipCountdown(page);
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { winLevel(): void } }).__TANK_DEBUG__.winLevel(),
    );
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-stars .star.is-earned')).toHaveCount(3);

    await page.locator('#btn-result-tertiary').click();
    await expect(page.locator('.screen[data-screen="levels"]')).toBeVisible();
    await expect(page.locator('#level-grid .level-card')).toHaveCount(12);
    await expect(page.locator('#level-grid .level-card:not(:disabled)')).toHaveCount(3);
    await expect(page.locator('#level-grid .level-card').nth(2)).toContainText('Blueberry Bandit');
    await expect(page.locator('#level-grid .level-card').nth(2).locator('.level-boss')).toBeVisible();
    await expect(page.locator('#level-grid .level-card').nth(3)).toBeDisabled();
    await expect(page.locator('#levels-total')).toHaveText('6 / 36');

    await page.locator('#btn-levels-back').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#play-label')).toHaveText('Continue Adventure');
    await expect(page.locator('#play-sub')).toHaveText('Level 3 · Blueberry Bandit');
    await expect(page.locator('#menu-stars')).toHaveText('6 / 36 stars');

    expect(errors).toEqual([]);
  });

  test('desktop: loss flow offers a friendly retry', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await skipCountdown(page);
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { hurtPlayer(n: number): void } }).__TANK_DEBUG__.hurtPlayer(3),
    );

    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-title')).toHaveText('Tank Needs a Tune-Up');
    await expect(page.locator('#result-kicker')).toHaveText('Out of Hearts');
    await expect(page.locator('#btn-result-primary')).toHaveText('Try Again');
    await expect(page.locator('.result-card.is-lost')).toBeVisible();
    await expect(page.locator('#result-stars')).toBeHidden();

    await page.locator('#btn-result-primary').click();
    await expect(page.locator('.screen[data-screen="result"]')).toBeHidden();
    await expect(page.locator('#level-label')).toHaveText('Level 1 · Sugar Spark');
    const snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.hp).toBe(3);
    expect(snap.level).toBe(0);
    expect(snap.phase).toBe('playing');

    expect(errors).toEqual([]);
  });

  test('desktop: boss health bar appears when the boss wave arrives', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-play').click();
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { startLevel(i: number): void } }).__TANK_DEBUG__.startLevel(2),
    );
    await skipCountdown(page);
    await expect(page.locator('#level-label')).toHaveText('Level 3 · Blueberry Bandit');
    await expect(page.locator('#boss-bar')).toBeHidden();
    let snap = await snapshot(page);
    expect(snap.level).toBe(2);
    expect(snap.wave).toBe(1);
    expect(snap.totalWaves).toBe(4);
    expect(snap.waveEnemies).toBe(2);

    const dbg = (action: string) =>
      page.evaluate(
        (name) =>
          (
            window as unknown as { __TANK_DEBUG__: Record<string, () => void> }
          ).__TANK_DEBUG__[name](),
        action,
      );

    // Clear the three regular waves, then let the boss portal open on wave 4.
    for (let w = 1; w <= 3; w++) {
      await dbg('clearWave');
      await dbg('skipIntermission');
    }
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 4/4');
    await expect(page.locator('#boss-bar')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('#boss-name')).toHaveText('BLUEBERRY BANDIT');
    await expect(page.locator('#boss-track')).toHaveAttribute('aria-valuenow', '100');
    snap = await snapshot(page);
    expect(snap.wave).toBe(4);
    expect(snap.enemies).toBeGreaterThanOrEqual(1);
    expect(snap.waveEnemies).toBe(3);

    expect(errors).toEqual([]);
  });

  test('mobile: hides 2 player co-op entry and how-to rows on touch devices', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Mobile touch-device test');

    await page.goto('/');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#btn-play')).toBeVisible();
    await expect(page.locator('#btn-coop')).toBeHidden();

    await page.locator('#btn-howto').click();
    await expect(page.locator('.screen[data-screen="howto"]')).toBeVisible();
    await expect(page.locator('.howto-coop-row')).toHaveCount(2);
    await expect(page.locator('.howto-coop-row').first()).toBeHidden();
    await expect(page.locator('.howto-coop-tip')).toBeHidden();
  });

  test('desktop: 2 player co-op drives two heroes at once with shared hearts', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop keyboard co-op test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await expect(page.locator('#btn-coop')).toBeVisible();
    await expect(page.locator('#coop-sub')).toContainText('WASD');
    await page.locator('#btn-coop').click();
    await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
    await skipCountdown(page);

    let snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.players).toBe(2);
    const p1 = { x: snap.playerX as number, y: snap.playerY as number };
    const p2 = { x: snap.player2X as number, y: snap.player2Y as number };
    expect(p2.x).not.toBe(p1.x);
    await expect(page.locator('#coop-chip')).toBeVisible();
    await expect(page.locator('#hint')).toContainText('2 Player Co-op');

    // P1 (WASD) drives up while P2 (arrows) drives right at the same time.
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(450);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ArrowRight');
    snap = await snapshot(page);
    expect(snap.playerY as number).toBeLessThan(p1.y - 20);
    expect(snap.player2X as number).toBeGreaterThan(p2.x + 20);
    expect(snap.playerDir).toBe(0);
    expect(snap.player2Dir).toBe(1);

    // Both heroes fire independently: P1 Space, P2 Enter.
    await page.keyboard.down('Space');
    await page.keyboard.down('Enter');
    await page.waitForTimeout(140);
    await page.keyboard.up('Space');
    await page.keyboard.up('Enter');
    snap = await snapshot(page);
    expect(snap.bullets as number).toBeGreaterThan(0);

    // Shared heart pool: one hit drops both heroes to 2 hearts.
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { hurtPlayer(n: number): void } }).__TANK_DEBUG__.hurtPlayer(1),
    );
    await page.waitForTimeout(80);
    snap = await snapshot(page);
    expect(snap.hp).toBe(2);

    // Losing the shared hearts ends the co-op run and labels the result.
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { hurtPlayer(n: number): void } }).__TANK_DEBUG__.hurtPlayer(3),
    );
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-kicker')).toHaveText('Co-op · Out of Hearts');

    // Retry keeps co-op active.
    await page.locator('#btn-result-primary').click();
    await expect(page.locator('.screen[data-screen="result"]')).toBeHidden();
    await skipCountdown(page);
    snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.players).toBe(2);
    expect(snap.hp).toBe(3);

    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await page.locator('#btn-quit').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#btn-coop')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('desktop: endless survival tracks waves, ends on death, and saves the best run', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await page.locator('#btn-endless').click();
    await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
    await expect(page.locator('#level-label')).toHaveText('Blueberry Bay');
    await skipCountdown(page);

    let snap = await snapshot(page);
    expect(snap.mode).toBe('endless');
    expect(snap.wave).toBe(1);
    expect(snap.totalWaves).toBe(0);
    expect(snap.waveEnemies).toBe(2);
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 1');

    const dbg = (action: string) =>
      page.evaluate(
        (name) =>
          (
            window as unknown as { __TANK_DEBUG__: Record<string, () => void> }
          ).__TANK_DEBUG__[name](),
        action,
      );

    await dbg('clearWave');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 1');
    await dbg('skipIntermission');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 2');
    await dbg('clearWave');
    await dbg('skipIntermission');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 3');

    snap = await snapshot(page);
    expect(snap.wavesCleared).toBe(2);
    expect(snap.score as number).toBeGreaterThan(0);

    await page.evaluate(() =>
      (
        window as unknown as { __TANK_DEBUG__: { hurtPlayer(n: number): void } }
      ).__TANK_DEBUG__.hurtPlayer(3),
    );
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-kicker')).toHaveText('Endless Survival');
    await expect(page.locator('#result-title')).toHaveText(/New Best Run!|Run Over!/);
    await expect(page.locator('#btn-result-primary')).toHaveText('Try Again');
    await expect(page.locator('#result-stars')).toBeHidden();

    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}'),
    );
    expect(saved.endlessBest).toBeGreaterThan(0);
    expect(saved.stars).toEqual({});

    await page.locator('#btn-result-primary').click();
    await expect(page.locator('.screen[data-screen="result"]')).toBeHidden();
    snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.mode).toBe('endless');
    expect(snap.wave).toBe(1);

    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await page.locator('#btn-quit').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#endless-best')).toContainText('Best');

    expect(errors).toEqual([]);
  });

  test('desktop: daily challenge runs a seeded arena, saves best and streak, and updates the menu', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');
    await expect(page.locator('#btn-daily')).toBeVisible();
    await expect(page.locator('#daily-info')).toHaveText('A fresh seeded arena every day');

    await page.locator('#btn-daily').click();
    await expect(page.locator('#app')).toHaveAttribute('data-state', 'playing');
    await skipCountdown(page);

    let snap = await snapshot(page);
    expect(snap.mode).toBe('daily');
    expect(snap.dailyKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(snap.level as number).toBeGreaterThanOrEqual(0);
    expect(snap.level as number).toBeLessThan(12);
    expect(snap.wave).toBe(1);
    expect(snap.totalWaves).toBe(0);
    expect(snap.waveEnemies).toBe(2);
    await expect(page.locator('#level-label')).not.toContainText('Level');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 1');

    const dbg = (action: string) =>
      page.evaluate(
        (name) =>
          (
            window as unknown as { __TANK_DEBUG__: Record<string, () => void> }
          ).__TANK_DEBUG__[name](),
        action,
      );

    await dbg('clearWave');
    await dbg('skipIntermission');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 2');
    await dbg('clearWave');
    await dbg('skipIntermission');
    await expect(page.locator('#wave-chip')).toHaveText('WAVE 3');
    snap = await snapshot(page);
    expect(snap.wavesCleared).toBe(2);
    expect(snap.score as number).toBeGreaterThan(0);
    const runLevel = snap.level;
    const runDay = snap.dailyKey;

    await page.evaluate(() =>
      (
        window as unknown as { __TANK_DEBUG__: { hurtPlayer(n: number): void } }
      ).__TANK_DEBUG__.hurtPlayer(3),
    );
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#result-kicker')).toHaveText(/^Daily Challenge · \d{4}-\d{2}-\d{2}$/);
    await expect(page.locator('#result-title')).toHaveText('New Daily Best!');
    await expect(page.locator('#result-stars')).toBeHidden();
    await expect(page.locator('.result-card.is-daily')).toBeVisible();
    await expect(page.locator('.result-card.is-lost')).toHaveCount(0);
    await expect(page.locator('#result-stats')).toContainText('Streak');
    await expect(page.locator('#result-stats')).toContainText('1 day');
    await expect(page.locator('#btn-result-primary')).toHaveText('Try Again');
    await expect(page.locator('#btn-result-secondary')).toHaveText('Level Select');
    await expect(page.locator('#btn-result-tertiary')).toHaveText('Quit to Menu');
    await expect(page.locator('#btn-result-share')).toBeVisible();
    await expect(page.locator('#share-label')).toHaveText('Share result');
    await page.locator('#btn-result-share').click();
    await expect(page.locator('#share-label')).toHaveText(/Copied!|Copy failed/);

    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}'),
    );
    expect(saved.dailyBest).toBeGreaterThan(0);
    expect(saved.dailyStreak).toBe(1);
    expect(saved.dailyDate).toBe(runDay);
    expect(saved.stars).toEqual({});
    expect(saved.endlessBest).toBe(0);
    expect(saved.highScore).toBe(saved.dailyBest);

    await page.locator('#btn-result-primary').click();
    await expect(page.locator('.screen[data-screen="result"]')).toBeHidden();
    snap = await snapshot(page);
    expect(snap.state).toBe('playing');
    expect(snap.mode).toBe('daily');
    expect(snap.wave).toBe(1);
    expect(snap.level).toBe(runLevel);
    await skipCountdown(page);

    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="pause"]')).toBeVisible();
    await expect(page.locator('#pause-sub')).toContainText('Daily Challenge');
    await page.locator('#btn-quit').click();
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();
    await expect(page.locator('#daily-info')).toContainText("Today's best");
    await expect(page.locator('#daily-info')).toContainText('1-day streak');

    expect(errors).toEqual([]);
  });

  test('desktop: how-to, level select, settings persistence, mute, and reset', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop flow test');
    const errors = await collectErrors(page);

    await page.goto('/?debug=1');

    // How to play.
    await page.locator('#btn-howto').click();
    await expect(page.locator('.screen[data-screen="howto"]')).toBeVisible();
    await expect(page.locator('#howto-title')).toHaveText('How to Play');
    await page.keyboard.press('Escape');
    await expect(page.locator('.screen[data-screen="menu"]')).toBeVisible();

    // Level select.
    await page.locator('#btn-levels').click();
    await expect(page.locator('.screen[data-screen="levels"]')).toBeVisible();
    await expect(page.locator('#level-grid .level-card:not(:disabled)')).toHaveCount(1);
    await expect(page.locator('#level-grid .level-card:disabled')).toHaveCount(11);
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
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}'),
    );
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
      () => JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}').settings,
    );
    expect(settingsNow.music).toBe(false);
    expect(settingsNow.sfx).toBe(false);
    await page.locator('#mute-btn').click();
    await expect(page.locator('#mute-btn')).not.toHaveClass(/is-muted/);
    settingsNow = await page.evaluate(
      () => JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}').settings,
    );
    expect(settingsNow.music).toBe(true);
    expect(settingsNow.sfx).toBe(true);

    // Finish a level, then reset progress from pause settings.
    await page.evaluate(() =>
      (window as unknown as { __TANK_DEBUG__: { winLevel(): void } }).__TANK_DEBUG__.winLevel(),
    );
    await expect(page.locator('.screen[data-screen="result"]')).toBeVisible({ timeout: 6000 });
    await page.locator('#btn-result-tertiary').click(); // Level Select
    await page.locator('#btn-levels-back').click();
    await page.locator('#btn-play').click();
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
    await expect(page.locator('#play-label')).toHaveText('Start Adventure');
    await expect(page.locator('#menu-stars')).toHaveText('0 / 36 stars');
    const afterReset = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('neonTankArena.save.v2') ?? '{}'),
    );
    expect(afterReset.stars).toEqual({});
    expect(afterReset.unlockedLevel).toBe(0);
    expect(afterReset.dailyBest).toBe(0);
    expect(afterReset.dailyStreak).toBe(0);
    expect(afterReset.settings.sfx).toBe(true);
    await expect(page.locator('#daily-info')).toHaveText('A fresh seeded arena every day');

    expect(errors).toEqual([]);
  });

  test('desktop: PWA service worker controls the page and the game boots offline', async ({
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
      clientX: jx + joy.width * 0.36,
      clientY: jy,
      button: 0,
      buttons: 1,
    });
    await page.waitForTimeout(650);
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
    expect(moved.playerX as number).toBeGreaterThan((before.playerX as number) + 25);
    expect(moved.playerDir).toBe(1);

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
    await page.waitForTimeout(150);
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
    expect(shooting.bullets as number).toBeGreaterThan(0);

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