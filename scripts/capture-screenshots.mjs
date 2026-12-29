import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.CAPTURE_URL ?? 'http://127.0.0.1:4173';
const OUT_DIR = process.env.CAPTURE_DIR ?? 'docs/screenshots';

await mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });

async function skipCountdown(page) {
  await page.evaluate(() => window.__TANK_DEBUG__?.skipCountdown());
}

async function waitForFonts(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

const shot = (page, name) => page.screenshot({ path: `${OUT_DIR}/${name}.png` });

// ---------- Desktop ----------
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();

  await page.goto(`${BASE_URL}/?debug=1`);
  await waitForFonts(page);
  await shot(page, 'desktop-menu');

  await page.locator('#btn-levels').click();
  await page.waitForTimeout(200);
  await shot(page, 'desktop-levels');

  await page.locator('#btn-levels-back').click();
  await page.locator('#btn-howto').click();
  await page.waitForTimeout(200);
  await shot(page, 'desktop-howto');

  await page.locator('#btn-howto-back').click();
  await page.locator('#btn-settings-menu').click();
  await page.waitForTimeout(200);
  await shot(page, 'desktop-settings');
  await page.locator('#btn-settings-back').click();

  await page.locator('#btn-play').click();
  await skipCountdown(page);
  await page.waitForTimeout(450);
  await shot(page, 'desktop-gameplay');

  // Move and shoot for a livelier action frame.
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(260);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('Space');
  await page.waitForTimeout(420);
  await page.keyboard.up('Space');
  await page.waitForTimeout(90);
  await shot(page, 'desktop-action');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await shot(page, 'desktop-pause');
  await page.locator('#btn-resume').click();

  await page.evaluate(() => window.__TANK_DEBUG__.startLevel(2));
  await skipCountdown(page);
  await page.waitForTimeout(700);
  await shot(page, 'desktop-boss');

  await page.evaluate(() => window.__TANK_DEBUG__.winLevel());
  await page.locator('.screen[data-screen="result"]').waitFor({ state: 'visible' });
  await page.waitForTimeout(400);
  await shot(page, 'desktop-result-win');

  // Extra world tour frames.
  for (const [index, name] of [
    [3, 'desktop-world-magenta'],
    [6, 'desktop-world-emerald'],
    [10, 'desktop-world-nova'],
  ]) {
    await page.evaluate((i) => window.__TANK_DEBUG__.startLevel(i), index);
    await skipCountdown(page);
    await page.waitForTimeout(600);
    await shot(page, name);
  }

  await context.close();
}

// ---------- Mobile portrait ----------
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  await page.goto(`${BASE_URL}/?debug=1`);
  await waitForFonts(page);
  await shot(page, 'mobile-menu');

  await page.locator('#btn-levels').tap();
  await page.waitForTimeout(200);
  await shot(page, 'mobile-levels');
  await page.locator('#btn-levels-back').tap();

  await page.locator('#btn-play').tap();
  await skipCountdown(page);
  await page.waitForTimeout(450);
  await shot(page, 'mobile-gameplay');

  await page.locator('#pause-btn').tap();
  await page.waitForTimeout(250);
  await shot(page, 'mobile-pause');

  await context.close();
}

// ---------- Mobile landscape ----------
{
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/?debug=1`);
  await waitForFonts(page);
  await page.locator('#btn-play').tap();
  await skipCountdown(page);
  await page.waitForTimeout(450);
  await shot(page, 'mobile-landscape-gameplay');
  await context.close();
}

await browser.close();
console.log(`Screenshots written to ${OUT_DIR}`);